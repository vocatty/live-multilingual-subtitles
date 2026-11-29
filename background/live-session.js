import { AUDIO_CONFIG, ENDPOINTS, MODELS } from '../shared/constants.js';
import { isQuotaOrAuthError } from '../shared/budget-guard.js';
import { createRingBuffer } from '../shared/pcm-vad.js';

export function createLiveTranscribeSession({
  apiKey,
  sessionMode = 'transcribe', // 'transcribe' | 'live_translate'
  targetLanguageCode = 'zh-Hant',
  WebSocketImpl = globalThis.WebSocket,
  reconnectIntervalMs = 540_000, // 9 分鐘（低於 10 分鐘連線上限）
  retryDelaysMs = [1000, 3000],
  onInterim,
  onFinal,
  onLiveTranslation,
  onQuotaError,
  onFatalError,
  onStatusChange,
}) {
  let ws = null;
  let state = 'IDLE'; // IDLE | CONNECTING | READY | ROTATING | RECONNECTING | CLOSED
  let rotateTimer = null;
  let retryTimer = null;
  let retryCount = 0;
  let manualClosed = false;
  let liveTurnSource = '';
  let liveTurnTarget = '';
  let liveTurnLang = null;

  const ringBuffer = createRingBuffer(
    Math.floor(AUDIO_CONFIG.RING_BUFFER_MS / AUDIO_CONFIG.CHUNK_MS),
  );

  function clearTimers() {
    if (rotateTimer) {
      clearTimeout(rotateTimer);
      rotateTimer = null;
    }
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  }

  function setState(next) {
    state = next;
    onStatusChange?.(next);
  }

  function sendJson(socket, obj) {
    if (socket && socket.readyState === WebSocketImpl.OPEN) {
      socket.send(JSON.stringify(obj));
      return true;
    }
    return false;
  }

  function sendAudioPayload(socket, base64Pcm) {
    return sendJson(socket, {
      realtimeInput: {
        audio: {
          data: base64Pcm,
          mimeType: `audio/pcm;rate=${AUDIO_CONFIG.TARGET_SAMPLE_RATE}`,
        },
      },
    });
  }

  function flushRingBuffer() {
    const queued = ringBuffer.drain();
    for (const chunk of queued) {
      sendAudioPayload(ws, chunk);
    }
  }

  function startRotate() {
    if (manualClosed || state === 'ROTATING' || state === 'CLOSED') return;
    clearTimers();
    setState('ROTATING');
    const prev = ws;
    ws = null;
    if (prev) {
      sendJson(prev, { realtimeInput: { audioStreamEnd: true } });
      prev.onopen = null;
      prev.onmessage = null;
      prev.onerror = null;
      prev.onclose = null;
      try {
        prev.close(1000, 'scheduled-rotate');
      } catch {
        // ignore close errors on already-closed socket
      }
    }
    openSocket();
  }

  async function handleMessage(event) {
    let raw = event?.data;
    if (raw && typeof raw !== 'string' && typeof raw.text === 'function') {
      raw = await raw.text();
    }
    if (typeof raw !== 'string') return;

    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    if (msg.setupComplete !== undefined) {
      retryCount = 0;
      setState('READY');
      flushRingBuffer();
      clearTimers();
      if (reconnectIntervalMs > 0) {
        rotateTimer = setTimeout(() => startRotate(), reconnectIntervalMs);
      }
      return;
    }

    if (msg.goAway) {
      startRotate();
      return;
    }

    const content = msg.serverContent;
    if (!content) return;

    if (sessionMode === 'live_translate') {
      let changed = false;
      if (content.inputTranscription?.text) {
        liveTurnSource += content.inputTranscription.text;
        if (content.inputTranscription.languageCode) {
          liveTurnLang = content.inputTranscription.languageCode;
        }
        changed = true;
      }
      if (content.outputTranscription?.text) {
        liveTurnTarget += content.outputTranscription.text;
        changed = true;
      }
      const turnComplete = Boolean(content.turnComplete);
      if (changed || (turnComplete && (liveTurnSource || liveTurnTarget))) {
        const snapshot = {
          sourceText: liveTurnSource.trim(),
          targetText: liveTurnTarget.trim(),
          languageCode: liveTurnLang,
          turnComplete,
        };
        if (turnComplete) {
          liveTurnSource = '';
          liveTurnTarget = '';
          liveTurnLang = null;
        }
        onLiveTranslation?.(snapshot);
      }
      return;
    }

    if (content.interimInputTranscription?.text) {
      onInterim?.({
        text: content.interimInputTranscription.text,
        languageCode: content.interimInputTranscription.languageCode || null,
      });
    }

    if (content.inputTranscription?.text) {
      onFinal?.({
        text: content.inputTranscription.text,
        languageCode: content.inputTranscription.languageCode || null,
      });
    }
  }

  function buildSetupPayload() {
    if (sessionMode === 'live_translate') {
      return {
        setup: {
          model: `models/${MODELS.LIVE_TRANSLATE}`,
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          generationConfig: {
            responseModalities: ['AUDIO'],
            translationConfig: {
              targetLanguageCode: targetLanguageCode || 'zh-Hant',
              echoTargetLanguage: true,
            },
          },
        },
      };
    }
    return {
      setup: {
        model: `models/${MODELS.TRANSCRIBE_LIVE}`,
        generationConfig: {
          responseModalities: ['TEXT'],
        },
        inputAudioTranscription: {
          languageCodes: [],
          mode: 'VERBATIM',
        },
      },
    };
  }

  function openSocket() {
    if (manualClosed) return;
    if (!WebSocketImpl) {
      setState('CLOSED');
      onFatalError?.(new Error('環境不支援 WebSocket'));
      return;
    }

    const url = `${ENDPOINTS.LIVE_WS_BASE}?key=${encodeURIComponent(apiKey)}`;
    const socket = new WebSocketImpl(url);
    ws = socket;
    if (state !== 'ROTATING' && state !== 'RECONNECTING') {
      setState('CONNECTING');
    }

    socket.onopen = () => {
      if (ws !== socket || manualClosed) return;
      sendJson(socket, buildSetupPayload());
    };

    socket.onmessage = (event) => {
      if (ws !== socket || manualClosed) return;
      handleMessage(event);
    };

    socket.onerror = () => {
      // Wait for onclose with close code and reason to classify accurately
    };

    socket.onclose = (ev = {}) => {
      if (ws !== socket) return;
      ws = null;
      clearTimers();
      if (manualClosed) {
        setState('CLOSED');
        return;
      }

      const check = isQuotaOrAuthError({ code: ev.code, reason: ev.reason });
      if (check.isHardStop) {
        manualClosed = true;
        ringBuffer.clear();
        setState('CLOSED');
        onQuotaError?.({ code: ev.code, reason: check.reason });
        return;
      }

      if (retryCount < retryDelaysMs.length) {
        const delay = retryDelaysMs[retryCount];
        retryCount += 1;
        setState('RECONNECTING');
        retryTimer = setTimeout(() => {
          retryTimer = null;
          openSocket();
        }, delay);
        return;
      }

      manualClosed = true;
      ringBuffer.clear();
      setState('CLOSED');
      onFatalError?.({
        code: ev.code,
        reason: ev.reason || '語音連線中斷且重試失敗，請手動重新啟動',
      });
    };
  }

  return {
    connect() {
      manualClosed = false;
      retryCount = 0;
      openSocket();
    },

    sendAudioChunk(base64Pcm) {
      if (manualClosed) return false;
      if (state === 'READY' && ws && ws.readyState === WebSocketImpl.OPEN) {
        return sendAudioPayload(ws, base64Pcm);
      }
      if (state === 'CONNECTING' || state === 'ROTATING' || state === 'RECONNECTING') {
        ringBuffer.push(base64Pcm);
      }
      return false;
    },

    sendAudioStreamEnd() {
      if (state === 'READY' && ws) {
        sendJson(ws, { realtimeInput: { audioStreamEnd: true } });
      }
    },

    close() {
      manualClosed = true;
      clearTimers();
      ringBuffer.clear();
      const prev = ws;
      ws = null;
      setState('CLOSED');
      if (prev) {
        prev.onopen = null;
        prev.onmessage = null;
        prev.onerror = null;
        prev.onclose = null;
        try {
          prev.close(1000, 'client-stop');
        } catch {
          // ignore
        }
      }
    },

    isOpen() {
      return state === 'READY' && Boolean(ws && ws.readyState === WebSocketImpl.OPEN);
    },
  };
}
