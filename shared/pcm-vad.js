import { AUDIO_CONFIG } from './constants.js';

function floatToInt16Sample(sample) {
  const clamped = Math.max(-1, Math.min(1, sample));
  return clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
}

export function downsampleToInt16(
  float32Samples,
  sourceSampleRate,
  targetSampleRate = AUDIO_CONFIG.TARGET_SAMPLE_RATE,
) {
  if (!float32Samples || float32Samples.length === 0) {
    return new Int16Array(0);
  }
  if (sourceSampleRate === targetSampleRate) {
    const out = new Int16Array(float32Samples.length);
    for (let i = 0; i < float32Samples.length; i++) {
      out[i] = floatToInt16Sample(float32Samples[i]);
    }
    return out;
  }

  const ratio = sourceSampleRate / targetSampleRate;
  const outLength = Math.floor(float32Samples.length / ratio);
  const out = new Int16Array(outLength);

  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(float32Samples.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    const count = Math.max(1, end - start);
    for (let j = start; j < end; j++) {
      sum += float32Samples[j];
    }
    out[i] = floatToInt16Sample(sum / count);
  }
  return out;
}

export function createResampler(
  sourceSampleRate,
  targetSampleRate = AUDIO_CONFIG.TARGET_SAMPLE_RATE,
) {
  const ratio = sourceSampleRate / targetSampleRate;
  let phase = 0; // 相對於目前輸入區塊起點的下一個取樣浮點位置
  let prevSample = 0;
  let hasPrev = false;

  return {
    push(float32Samples) {
      if (!float32Samples || float32Samples.length === 0) {
        return new Int16Array(0);
      }
      if (sourceSampleRate === targetSampleRate) {
        const out = new Int16Array(float32Samples.length);
        for (let i = 0; i < float32Samples.length; i++) {
          out[i] = floatToInt16Sample(float32Samples[i]);
        }
        return out;
      }

      const len = float32Samples.length;
      const estimated = Math.ceil((len - phase) / ratio) + 1;
      const out = new Int16Array(Math.max(0, estimated));
      let outIdx = 0;

      while (phase < len) {
        const idx0 = Math.floor(phase);
        const frac = phase - idx0;
        const s0 = idx0 < 0 ? (hasPrev ? prevSample : float32Samples[0]) : float32Samples[idx0];
        const s1 = idx0 + 1 < len ? float32Samples[idx0 + 1] : float32Samples[len - 1];
        const sample = s0 + (s1 - s0) * frac;
        out[outIdx++] = floatToInt16Sample(sample);
        phase += ratio;
      }

      phase -= len;
      prevSample = float32Samples[len - 1];
      hasPrev = true;
      return out.subarray(0, outIdx);
    },

    reset() {
      phase = 0;
      prevSample = 0;
      hasPrev = false;
    },
  };
}

export function int16ToBase64(int16Array) {
  const bytes = new Uint8Array(int16Array.buffer, int16Array.byteOffset, int16Array.byteLength);
  if (typeof globalThis.btoa === 'function') {
    const CHUNK = 0x8000;
    let binary = '';
    for (let i = 0; i < bytes.length; i += CHUNK) {
      binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
    }
    return globalThis.btoa(binary);
  }
  return Buffer.from(bytes).toString('base64');
}

export function base64ToBytes(base64) {
  if (!base64) return new Uint8Array(0);
  if (typeof globalThis.atob === 'function') {
    const binary = globalThis.atob(base64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  }
  const buf = Buffer.from(base64, 'base64');
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

export function encodePcm16ToWav(pcmBytes, sampleRate = AUDIO_CONFIG.TARGET_SAMPLE_RATE) {
  const dataSize = pcmBytes.byteLength;
  const wav = new Uint8Array(44 + dataSize);
  const view = new DataView(wav.buffer);

  const writeAscii = (offset, str) => {
    for (let i = 0; i < str.length; i++) {
      wav[offset + i] = str.charCodeAt(i);
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM fmt chunk size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, 1, true); // NumChannels = 1 (mono)
  view.setUint32(24, sampleRate, true); // SampleRate
  view.setUint32(28, sampleRate * 2, true); // ByteRate = SampleRate * 1 * 16/8
  view.setUint16(32, 2, true); // BlockAlign = 1 * 16/8
  view.setUint16(34, 16, true); // BitsPerSample
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);
  wav.set(pcmBytes, 44);
  return wav;
}

export function computeRms(float32Samples) {
  if (!float32Samples || float32Samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < float32Samples.length; i++) {
    const v = float32Samples[i];
    sumSq += v * v;
  }
  return Math.sqrt(sumSq / float32Samples.length);
}

export function clampRmsThreshold(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return AUDIO_CONFIG.RMS_THRESHOLD;
  return Math.max(AUDIO_CONFIG.MIN_RMS_THRESHOLD, Math.min(AUDIO_CONFIG.MAX_RMS_THRESHOLD, num));
}

export function extractCenterVoice(
  left,
  right,
  { enabled = false, strength = AUDIO_CONFIG.CENTER_VOICE_STRENGTH } = {},
) {
  if (!left || left.length === 0) return left || new Float32Array(0);
  if (!right || right.length !== left.length) return left;

  const len = left.length;
  const out = new Float32Array(len);

  if (!enabled) {
    for (let i = 0; i < len; i++) {
      out[i] = (left[i] + right[i]) * 0.5;
    }
    return out;
  }

  let midSq = 0;
  let sideSq = 0;
  for (let i = 0; i < len; i++) {
    const mid = (left[i] + right[i]) * 0.5;
    const side = (left[i] - right[i]) * 0.5;
    out[i] = mid;
    midSq += mid * mid;
    sideSq += side * side;
  }

  const midRms = Math.sqrt(midSq / len);
  if (midRms === 0) {
    out.fill(0);
    return out;
  }
  const sideRms = Math.sqrt(sideSq / len);
  const gain = midRms / (midRms + sideRms * strength);
  if (gain < 0.9999) {
    for (let i = 0; i < len; i++) {
      out[i] *= gain;
    }
  }
  return out;
}

export function createChunker(samplesPerChunk = AUDIO_CONFIG.SAMPLES_PER_CHUNK) {
  let pending = new Int16Array(0);

  return {
    push(int16) {
      if (!int16 || int16.length === 0) return [];
      const merged = new Int16Array(pending.length + int16.length);
      merged.set(pending, 0);
      merged.set(int16, pending.length);

      const chunks = [];
      let offset = 0;
      while (offset + samplesPerChunk <= merged.length) {
        chunks.push(merged.slice(offset, offset + samplesPerChunk));
        offset += samplesPerChunk;
      }
      pending = merged.slice(offset);
      return chunks;
    },
    flush() {
      if (pending.length === 0) return null;
      const tail = pending;
      pending = new Int16Array(0);
      return tail;
    },
    reset() {
      pending = new Int16Array(0);
    },
  };
}

export function createRingBuffer(maxChunks = Math.floor(AUDIO_CONFIG.RING_BUFFER_MS / AUDIO_CONFIG.CHUNK_MS)) {
  const items = [];
  return {
    push(base64Chunk) {
      if (maxChunks <= 0) return;
      if (items.length >= maxChunks) {
        items.shift();
      }
      items.push(base64Chunk);
    },
    drain() {
      return items.splice(0, items.length);
    },
    clear() {
      items.length = 0;
    },
    size() {
      return items.length;
    },
  };
}

export function createHybridVad(options = {}) {
  let rmsThreshold = clampRmsThreshold(options.rmsThreshold ?? AUDIO_CONFIG.RMS_THRESHOLD);
  const chunkMs = options.chunkMs ?? AUDIO_CONFIG.CHUNK_MS;
  const silenceEndMs = options.silenceEndMs ?? AUDIO_CONFIG.SILENCE_END_MS;
  const silencePauseMs = options.silencePauseMs ?? AUDIO_CONFIG.SILENCE_PAUSE_MS;

  let silenceMs = 0;
  let heardSpeech = false;
  let streamEndSent = false;
  let paused = false;

  return {
    process(rms) {
      if (rms >= rmsThreshold) {
        silenceMs = 0;
        heardSpeech = true;
        streamEndSent = false;
        paused = false;
        return { sendAudio: true, sendStreamEnd: false, paused: false };
      }

      silenceMs += chunkMs;

      if (silenceMs >= silencePauseMs) {
        paused = true;
        const sendStreamEnd = heardSpeech && !streamEndSent;
        if (sendStreamEnd) streamEndSent = true;
        return { sendAudio: false, sendStreamEnd, paused: true };
      }

      if (heardSpeech && !streamEndSent && silenceMs >= silenceEndMs) {
        streamEndSent = true;
        return { sendAudio: true, sendStreamEnd: true, paused: false };
      }

      return { sendAudio: !paused, sendStreamEnd: false, paused };
    },
    setRmsThreshold(next) {
      rmsThreshold = clampRmsThreshold(next);
    },
    getRmsThreshold() {
      return rmsThreshold;
    },
    reset() {
      silenceMs = 0;
      heardSpeech = false;
      streamEndSent = false;
      paused = false;
    },
  };
}
