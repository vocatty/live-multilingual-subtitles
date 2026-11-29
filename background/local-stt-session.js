import { AUDIO_CONFIG } from '../shared/constants.js';
import { isQuotaOrAuthError } from '../shared/budget-guard.js';
import { base64ToBytes, encodePcm16ToWav } from '../shared/pcm-vad.js';

const WHISPER_NOISE_PATTERN = /^(\[blank_audio\]|\(music\)|\[music\]|♪+|\.+|,+|\s+)$/i;

export function resolveSttTranscriptionsUrl(baseUrl) {
  const cleaned = String(baseUrl || '').trim().replace(/\/+$/, '');
  if (!cleaned) return '';
  if (/\/audio\/transcriptions$/i.test(cleaned)) return cleaned;
  return `${cleaned}/audio/transcriptions`;
}

export function createLocalSttSession({
  baseUrl,
  apiKey = '',
  model = 'whisper-1',
  fetchImpl = globalThis.fetch?.bind(globalThis),
  minSegmentMs = 400,
  maxSegmentMs = 4500,
  onFinal,
  onQuotaError,
  onFatalError,
  onStatusChange,
}) {
  const endpoint = resolveSttTranscriptionsUrl(baseUrl);
  const resolvedModel = String(model || '').trim() || 'whisper-1';
  const bytesPerMs = (AUDIO_CONFIG.TARGET_SAMPLE_RATE * 2) / 1000; // 32 bytes/ms
  const minBytes = Math.round(minSegmentMs * bytesPerMs);
  const maxBytes = Math.round(maxSegmentMs * bytesPerMs);

  let active = false;
  let chunks = [];
  let totalBytes = 0;
  let inFlight = 0;
  let consecutiveErrors = 0;

  function drainBytes() {
    if (totalBytes === 0) return null;
    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }
    chunks = [];
    totalBytes = 0;
    return merged;
  }

  async function flushSegment(force = false) {
    if (!active) return;
    if (totalBytes < minBytes && !force) return;
    if (totalBytes === 0) return;

    // 避免本機推理過慢造成無限積壓
    if (inFlight >= 2) {
      chunks = [];
      totalBytes = 0;
      return;
    }

    const pcmBytes = drainBytes();
    if (!pcmBytes || pcmBytes.byteLength < minBytes) return;

    const wavBytes = encodePcm16ToWav(pcmBytes, AUDIO_CONFIG.TARGET_SAMPLE_RATE);
    const form = new FormData();
    form.append('file', new Blob([wavBytes], { type: 'audio/wav' }), 'segment.wav');
    form.append('model', resolvedModel);
    form.append('response_format', 'verbose_json');

    const headers = {};
    if (String(apiKey || '').trim()) {
      headers.Authorization = `Bearer ${String(apiKey).trim()}`;
    }

    inFlight += 1;
    try {
      const res = await fetchImpl(endpoint, {
        method: 'POST',
        headers,
        body: form,
      });

      if (!res.ok) {
        const errText = typeof res.text === 'function' ? await res.text() : '';
        const info = isQuotaOrAuthError({ status: res.status, message: errText });
        if (info.isHardStop) {
          active = false;
          onStatusChange?.('CLOSED');
          onQuotaError?.({ code: res.status, reason: info.reason });
          return;
        }
        throw new Error(errText || `HTTP ${res.status}`);
      }

      consecutiveErrors = 0;
      const contentType = String(res.headers?.get?.('content-type') || '').toLowerCase();
      let text = '';
      let languageCode = null;
      if (!contentType || contentType.includes('json')) {
        const json = await res.json();
        text = String(json?.text || '').trim();
        languageCode = json?.language || null;
      } else {
        text = String(await res.text()).trim();
      }

      if (active && text && !WHISPER_NOISE_PATTERN.test(text)) {
        onFinal?.({ text, languageCode });
      }
    } catch (err) {
      consecutiveErrors += 1;
      if (active && consecutiveErrors >= 3) {
        active = false;
        onStatusChange?.('CLOSED');
        onFatalError?.({ reason: `本機／自建語音伺服器連線失敗：${err?.message || '未知錯誤'}` });
      }
    } finally {
      inFlight -= 1;
    }
  }

  return {
    connect() {
      if (!endpoint) {
        onFatalError?.({ reason: '未設定自建語音辨識 Base URL' });
        return;
      }
      active = true;
      chunks = [];
      totalBytes = 0;
      consecutiveErrors = 0;
      onStatusChange?.('READY');
    },

    sendAudioChunk(base64Pcm) {
      if (!active || !base64Pcm) return false;
      const bytes = base64ToBytes(base64Pcm);
      if (bytes.byteLength === 0) return false;
      chunks.push(bytes);
      totalBytes += bytes.byteLength;
      if (totalBytes >= maxBytes) {
        flushSegment(true);
      }
      return true;
    },

    sendAudioStreamEnd() {
      if (!active) return;
      flushSegment(false);
    },

    close() {
      active = false;
      chunks = [];
      totalBytes = 0;
      onStatusChange?.('CLOSED');
    },

    isOpen() {
      return active;
    },
  };
}
