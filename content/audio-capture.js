import { AUDIO_CONFIG } from '../shared/constants.js';
import {
  computeRms,
  createChunker,
  createHybridVad,
  downsampleToInt16,
  int16ToBase64,
} from '../shared/pcm-vad.js';

const mediaElementBindings = new WeakMap();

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
  let currentBinding = null;
  let processorNode = null;
  let muteSinkGain = null;
  let lastVadPaused = false;

  const chunker = createChunker(AUDIO_CONFIG.SAMPLES_PER_CHUNK);
  const vad = createHybridVad();

  function handleFloatSamples(samples, sourceSampleRate) {
    if (!active || paused) return;
    const pcm16 = downsampleToInt16(samples, sourceSampleRate, AUDIO_CONFIG.TARGET_SAMPLE_RATE);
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
    if (processorNode && currentBinding?.sourceNode) {
      try {
        currentBinding.sourceNode.disconnect(processorNode);
      } catch {
        // ignore if already disconnected
      }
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

  return {
    async start(videoElement) {
      if (!videoElement) throw new Error('找不到 YouTube 影片元素');
      if (!AudioContextImpl) throw new Error('瀏覽器不支援 Web Audio API');

      disconnectProcessor();
      chunker.reset();
      vad.reset();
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
      if (audioCtx.state === 'suspended' && typeof audioCtx.resume === 'function') {
        await audioCtx.resume();
      }

      let useWorklet = false;
      if (workletUrl && audioCtx.audioWorklet && typeof AudioWorkletNodeImpl === 'function') {
        try {
          if (!binding.workletLoaded) {
            await audioCtx.audioWorklet.addModule(workletUrl);
            binding.workletLoaded = true;
          }
          const workletNode = new AudioWorkletNodeImpl(audioCtx, 'lbs-pcm-processor');
          workletNode.port.onmessage = (ev) => {
            if (ev.data instanceof Float32Array) {
              handleFloatSamples(ev.data, audioCtx.sampleRate);
            }
          };
          sourceNode.connect(workletNode);
          processorNode = workletNode;
          useWorklet = true;
        } catch {
          useWorklet = false;
        }
      }

      if (!useWorklet) {
        const scriptNode = audioCtx.createScriptProcessor(4096, 1, 1);
        scriptNode.onaudioprocess = (ev) => {
          const inputData = ev.inputBuffer.getChannelData(0);
          handleFloatSamples(inputData, audioCtx.sampleRate);
        };
        // 透過靜音 GainNode 接至 destination 確保 ScriptProcessorNode 持續觸發且不重疊原音
        muteSinkGain = audioCtx.createGain();
        muteSinkGain.gain.value = 0;
        sourceNode.connect(scriptNode);
        scriptNode.connect(muteSinkGain);
        muteSinkGain.connect(audioCtx.destination);
        processorNode = scriptNode;
      }

      active = true;
    },

    pause() {
      paused = true;
      chunker.reset();
    },

    resume() {
      if (!active) return;
      paused = false;
      vad.reset();
      lastVadPaused = false;
    },

    stop() {
      active = false;
      paused = false;
      chunker.reset();
      vad.reset();
      disconnectProcessor();
    },
  };
}
