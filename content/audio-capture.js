import { AUDIO_CONFIG } from '../shared/constants.js';
import {
  clampRmsThreshold,
  computeRms,
  createChunker,
  createHybridVad,
  createResampler,
  extractCenterVoice,
  int16ToBase64,
} from '../shared/pcm-vad.js';

const mediaElementBindings = new WeakMap();

function toFloat32View(payload) {
  if (!payload || !ArrayBuffer.isView(payload) || payload.BYTES_PER_ELEMENT !== 4) {
    return null;
  }
  return new Float32Array(
    payload.buffer,
    payload.byteOffset,
    Math.floor(payload.byteLength / 4),
  );
}

export function createVideoAudioCapture({
  AudioContextImpl = globalThis.AudioContext || globalThis.webkitAudioContext,
  AudioWorkletNodeImpl = globalThis.AudioWorkletNode,
  workletUrl = '',
  onChunk,
  onStreamEnd,
  onVadPauseChange,
}) {
  let active = false;
  let paused = false;
  let startSeq = 0;
  let currentBinding = null;
  let highpassNode = null;
  let processorNode = null;
  let muteSinkGain = null;
  let resampler = null;
  let lastVadPaused = false;
  let voiceFocusMode = false;
  let vadRmsThreshold = AUDIO_CONFIG.RMS_THRESHOLD;

  const chunker = createChunker(AUDIO_CONFIG.SAMPLES_PER_CHUNK);
  let vad = createHybridVad({ rmsThreshold: vadRmsThreshold });

  function syncHighpassFrequency() {
    if (highpassNode?.frequency) {
      highpassNode.frequency.value = voiceFocusMode ? AUDIO_CONFIG.HIGHPASS_HZ : 10;
    }
  }

  function handleFloatChannels(leftSamples, rightSamples, sourceSampleRate) {
    if (!active || paused || !leftSamples || leftSamples.length === 0) return;
    if (!resampler) {
      resampler = createResampler(sourceSampleRate, AUDIO_CONFIG.TARGET_SAMPLE_RATE);
    }
    const monoSamples = extractCenterVoice(leftSamples, rightSamples, {
      enabled: voiceFocusMode,
      strength: AUDIO_CONFIG.CENTER_VOICE_STRENGTH,
    });
    const pcm16 = resampler.push(monoSamples);
    const chunks = chunker.push(pcm16);

    for (const chunk of chunks) {
      // 將 Int16 正規化計算 RMS 以精準對應每個 100ms 視窗
      const floatChunk = new Float32Array(chunk.length);
      for (let i = 0; i < chunk.length; i++) {
        floatChunk[i] = chunk[i] / 32768;
      }
      const rms = computeRms(floatChunk);
      const vadRes = vad.process(rms);

      if (vadRes.paused !== lastVadPaused) {
        lastVadPaused = vadRes.paused;
        onVadPauseChange?.(vadRes.paused);
      }

      if (vadRes.sendAudio) {
        onChunk?.(int16ToBase64(chunk), AUDIO_CONFIG.CHUNK_MS / 1000);
      }
      if (vadRes.sendStreamEnd) {
        onStreamEnd?.();
      }
    }
  }

  function disconnectProcessor() {
    const captureUpstream = highpassNode || processorNode;
    if (captureUpstream && currentBinding?.sourceNode) {
      try {
        currentBinding.sourceNode.disconnect(captureUpstream);
      } catch {
        // ignore if already disconnected
      }
    }
    if (highpassNode) {
      try {
        highpassNode.disconnect();
      } catch {
        // ignore
      }
      highpassNode = null;
    }
    if (processorNode) {
      if (processorNode.port) {
        processorNode.port.onmessage = null;
      }
      if ('onaudioprocess' in processorNode) {
        processorNode.onaudioprocess = null;
      }
      try {
        processorNode.disconnect();
      } catch {
        // ignore
      }
      processorNode = null;
    }
    if (muteSinkGain) {
      try {
        muteSinkGain.disconnect();
      } catch {
        // ignore
      }
      muteSinkGain = null;
    }
  }

  function connectCaptureChain(audioCtx, sourceNode, node) {
    // 僅在送往 STT 的擷取支路串接可切換高通濾波器，絕不影響接回喇叭的原音
    if (typeof audioCtx.createBiquadFilter === 'function') {
      highpassNode = audioCtx.createBiquadFilter();
      highpassNode.type = 'highpass';
      syncHighpassFrequency();
      sourceNode.connect(highpassNode);
      highpassNode.connect(node);
    } else {
      sourceNode.connect(node);
    }
    // 透過靜音 GainNode 接至 destination 確保處理節點持續被音訊圖拉取且不重疊原音
    muteSinkGain = audioCtx.createGain();
    muteSinkGain.gain.value = 0;
    node.connect(muteSinkGain);
    muteSinkGain.connect(audioCtx.destination);
  }

  return {
    async start(videoElement, startOptions = {}) {
      if (!videoElement) throw new Error('找不到影片元素');
      if (!AudioContextImpl) throw new Error('瀏覽器不支援 Web Audio API');

      const seq = ++startSeq;
      disconnectProcessor();
      chunker.reset();

      if (typeof startOptions.voiceFocusMode === 'boolean') {
        voiceFocusMode = startOptions.voiceFocusMode;
      }
      if (startOptions.vadRmsThreshold !== undefined) {
        vadRmsThreshold = clampRmsThreshold(startOptions.vadRmsThreshold);
      }

      vad = createHybridVad({
        rmsThreshold: vadRmsThreshold,
        ...(Number.isFinite(startOptions.silenceEndMs)
          ? { silenceEndMs: startOptions.silenceEndMs }
          : {}),
      });
      resampler = null;
      lastVadPaused = false;
      paused = false;

      let binding = mediaElementBindings.get(videoElement);
      if (!binding) {
        const audioCtx = new AudioContextImpl();
        const sourceNode = audioCtx.createMediaElementSource(videoElement);
        // 強制接回喇叭輸出，避免 Firefox / Chrome 掛載 Web Audio 後影片變靜音
        sourceNode.connect(audioCtx.destination);
        binding = { audioCtx, sourceNode, workletLoaded: false };
        mediaElementBindings.set(videoElement, binding);
      }
      currentBinding = binding;

      const { audioCtx, sourceNode } = binding;
      resampler = createResampler(audioCtx.sampleRate, AUDIO_CONFIG.TARGET_SAMPLE_RATE);
      if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
        await audioCtx.resume();
        if (seq !== startSeq) {
          disconnectProcessor();
          return;
        }
      }

      let useWorklet = false;
      if (workletUrl && audioCtx.audioWorklet && typeof AudioWorkletNodeImpl === 'function') {
        try {
          if (!binding.workletLoaded) {
            await audioCtx.audioWorklet.addModule(workletUrl);
            binding.workletLoaded = true;
          }
          if (seq !== startSeq) {
            disconnectProcessor();
            return;
          }
          const workletNode = new AudioWorkletNodeImpl(audioCtx, 'lbs-pcm-processor', {
            numberOfInputs: 1,
            numberOfOutputs: 1,
            channelCount: 2,
          });
          workletNode.port.onmessage = (ev) => {
            const payload = ev?.data;
            if (!payload) return;
            const monoView = toFloat32View(payload);
            if (monoView) {
              handleFloatChannels(monoView, null, audioCtx.sampleRate);
              return;
            }
            const leftView = toFloat32View(payload.left);
            if (leftView) {
              const rightView = toFloat32View(payload.right);
              handleFloatChannels(leftView, rightView, audioCtx.sampleRate);
            }
          };
          connectCaptureChain(audioCtx, sourceNode, workletNode);
          processorNode = workletNode;
          useWorklet = true;
        } catch {
          disconnectProcessor();
          if (seq !== startSeq) return;
          useWorklet = false;
        }
      }

      if (seq !== startSeq) {
        disconnectProcessor();
        return;
      }

      if (!useWorklet) {
        const scriptNode = audioCtx.createScriptProcessor(4096, 2, 1);
        scriptNode.onaudioprocess = (ev) => {
          const buf = ev.inputBuffer;
          const leftData = buf.getChannelData(0);
          const rightData = Number(buf.numberOfChannels) >= 2 ? buf.getChannelData(1) : null;
          handleFloatChannels(leftData, rightData, audioCtx.sampleRate);
        };
        connectCaptureChain(audioCtx, sourceNode, scriptNode);
        processorNode = scriptNode;
      }

      active = true;
    },

    updateAudioFilter(nextFilter = {}) {
      if (typeof nextFilter.voiceFocusMode === 'boolean') {
        voiceFocusMode = nextFilter.voiceFocusMode;
        syncHighpassFrequency();
      }
      if (nextFilter.vadRmsThreshold !== undefined) {
        vadRmsThreshold = clampRmsThreshold(nextFilter.vadRmsThreshold);
        vad.setRmsThreshold(vadRmsThreshold);
      }
    },

    pause() {
      paused = true;
      chunker.reset();
      resampler?.reset();
    },

    resume() {
      if (!active) return;
      paused = false;
      vad.reset();
      resampler?.reset();
      lastVadPaused = false;
    },

    stop() {
      startSeq += 1;
      active = false;
      paused = false;
      chunker.reset();
      vad.reset();
      resampler?.reset();
      disconnectProcessor();
    },
  };
}
