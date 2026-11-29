import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { getExtensionApi } from '../shared/browser-api.js';
import { MODELS, ENDPOINTS, AUDIO_CONFIG, PRICING, DEFAULT_SETTINGS, MSG } from '../shared/constants.js';
import { createVideoAudioCapture } from '../content/audio-capture.js';

test('manifest.json 符合 Firefox MV3 與 AMO data_collection_permissions 規範', () => {
  const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.browser_specific_settings?.gecko?.id);
  assert.equal(manifest.browser_specific_settings?.gecko?.strict_min_version, '142.0');
  assert.deepEqual(manifest.browser_specific_settings?.gecko?.data_collection_permissions?.required, ['websiteContent']);
  assert.deepEqual(manifest.background?.scripts, ['background/index.js']);
  assert.equal(manifest.background?.type, 'module');
  assert.deepEqual(manifest.permissions, ['storage']);
  assert.ok(manifest.host_permissions.includes('https://generativelanguage.googleapis.com/*'));
  assert.ok(manifest.host_permissions.includes('https://www.youtube.com/*'));
  assert.deepEqual(manifest.content_scripts?.[0]?.js, ['content/content-bundle.js']);
  assert.ok(manifest.web_accessible_resources?.[0]?.resources.includes('content/pcm-worklet.js'));
  for (const size of ['16', '32', '48', '128']) {
    assert.ok(manifest.icons?.[size]?.endsWith('.png'), `缺少 ${size}px PNG 圖示`);
    assert.ok(fs.existsSync(new URL(`../${manifest.icons[size]}`, import.meta.url)));
  }
  assert.ok(fs.existsSync(new URL('../icons/icon.svg', import.meta.url)));
});

test('getExtensionApi 同時相容 Firefox browser 與 Chrome chrome 命名空間', () => {
  const fakeBrowser = { runtime: { id: 'ff' } };
  const fakeChrome = { runtime: { id: 'ch' } };
  assert.equal(getExtensionApi({ browser: fakeBrowser, chrome: fakeChrome }), fakeBrowser);
  assert.equal(getExtensionApi({ chrome: fakeChrome }), fakeChrome);
  assert.equal(getExtensionApi({}), null);
});

test('constants 鎖定規格數值', () => {
  assert.equal(MODELS.TRANSCRIBE_LIVE, 'gemini-3.5-transcribe-live');
  assert.equal(MODELS.TRANSLATE_TEXT, 'gemini-3.5-flash-lite');
  assert.equal(ENDPOINTS.API_REVISION, '2026-05-20');
  assert.equal(AUDIO_CONFIG.TARGET_SAMPLE_RATE, 16000);
  assert.equal(AUDIO_CONFIG.SAMPLES_PER_CHUNK, 1600);
  assert.equal(PRICING.TRANSCRIBE_PER_MIN_USD, 0.009);
  assert.equal(PRICING.TRANSLATE_INPUT_PER_1M_USD, 0.30);
  assert.equal(PRICING.TRANSLATE_OUTPUT_PER_1M_USD, 2.50);
  assert.equal(DEFAULT_SETTINGS.mode, 'free');
  assert.equal(DEFAULT_SETTINGS.dailyMaxMinutes, 60);
  assert.equal(DEFAULT_SETTINGS.dailyMaxRequests, 800);
  assert.equal(DEFAULT_SETTINGS.dailyMaxUsd, 0.20);
  assert.ok(MSG.QUOTA_STOPPED && MSG.PORT_NAME && MSG.KEEPALIVE);
});

test('AudioCapture 同一 <video> 重複啟停僅建立一次 MediaElementSource、CSP 阻擋自動降級且始終連接 destination', async () => {
  let createSourceCalls = 0;
  let destinationConnectCount = 0;
  let scriptProcessorCreated = 0;
  const sentChunks = [];

  const fakeVideo = { id: 'yt-video' };
  const fakeSource = {
    connect(target) {
      if (target === 'DEST') destinationConnectCount += 1;
    },
    disconnect() {},
  };
  let capturedProcessor = null;
  class FakeAudioContext {
    constructor() {
      this.sampleRate = 48000;
      this.state = 'running';
      this.destination = 'DEST';
      this.audioWorklet = {
        addModule: async () => { throw new Error('CSP blocked'); },
      };
    }
    createMediaElementSource() {
      createSourceCalls += 1;
      return fakeSource;
    }
    createScriptProcessor() {
      scriptProcessorCreated += 1;
      capturedProcessor = { connect() {}, disconnect() {}, onaudioprocess: null };
      return capturedProcessor;
    }
    createGain() {
      return { gain: { value: 1 }, connect() {}, disconnect() {} };
    }
    resume() { return Promise.resolve(); }
  }

  const cap = createVideoAudioCapture({
    AudioContextImpl: FakeAudioContext,
    workletUrl: 'moz-extension://x/content/pcm-worklet.js',
    onChunk: (b64) => sentChunks.push(b64),
    onStreamEnd: () => {},
  });

  await cap.start(fakeVideo);
  assert.equal(scriptProcessorCreated, 1);
  // 送入 4800 samples (= 100ms @ 48kHz -> 1600 samples @ 16kHz) 具人聲振幅
  capturedProcessor.onaudioprocess({
    inputBuffer: { getChannelData: () => new Float32Array(4800).fill(0.2) },
  });
  assert.equal(sentChunks.length, 1);

  cap.stop();
  await cap.start(fakeVideo);
  assert.equal(createSourceCalls, 1);
  assert.ok(destinationConnectCount >= 1);
  cap.stop();
});

test('AudioCapture AudioWorklet 支援跨 realm TypedArray (ArrayBuffer.isView)、128-sample 無遺失降採樣且連接靜音輸出圖', async () => {
  const vm = await import('node:vm');
  const sentChunks = [];
  let workletConnectedToSink = false;
  let sinkGainValue = null;
  let workletInstance = null;

  const fakeVideo = { id: 'yt-video-worklet' };
  const fakeSource = { connect() {}, disconnect() {} };
  class FakeAudioWorkletNode {
    constructor() {
      this.port = { onmessage: null };
      workletInstance = this;
    }
    connect(target) {
      if (target && target.gain) workletConnectedToSink = true;
    }
    disconnect() {}
  }
  class FakeAudioContext {
    constructor() {
      this.sampleRate = 48000;
      this.state = 'running';
      this.destination = 'DEST';
      this.audioWorklet = { addModule: async () => {} };
    }
    createMediaElementSource() { return fakeSource; }
    createGain() {
      const g = { gain: { value: 1 }, connect() {}, disconnect() {} };
      Object.defineProperty(g.gain, 'value', {
        set(v) { sinkGainValue = v; },
        get() { return sinkGainValue; },
      });
      return g;
    }
    resume() { return Promise.resolve(); }
  }

  const cap = createVideoAudioCapture({
    AudioContextImpl: FakeAudioContext,
    AudioWorkletNodeImpl: FakeAudioWorkletNode,
    workletUrl: 'moz-extension://x/content/pcm-worklet.js',
    onChunk: (b64) => sentChunks.push(b64),
    onStreamEnd: () => {},
  });

  await cap.start(fakeVideo);
  assert.equal(workletConnectedToSink, true, 'AudioWorkletNode 應連接至靜音 GainNode 確保圖形拉取');
  assert.equal(sinkGainValue, 0);

  // 使用 node:vm 建立跨 realm Float32Array，模擬 Firefox Xray 沙盒（instanceof Float32Array 為 false）
  for (let i = 0; i < 38; i++) {
    const crossRealmFloat32 = vm.runInNewContext('new Float32Array(128).fill(0.25)');
    assert.equal(crossRealmFloat32 instanceof Float32Array, false);
    workletInstance.port.onmessage({ data: crossRealmFloat32 });
  }
  // 38 * 128 = 4864 samples @ 48kHz -> 1621 samples @ 16kHz -> 必得 1 個完整的 1600-sample chunk
  assert.equal(sentChunks.length, 1);
  cap.stop();
});

test('AudioCapture 跨 <video> 切換重綁（模擬 Twitch 廣告切回新影片）僅新影片送音且雙影片皆維持 destination 連線', async () => {
  const sourceByVideo = new Map();
  const processorsByVideo = new Map();
  const destinationConnected = new Set();
  const sentChunks = [];

  const videoA = { id: 'twitch-video-a' };
  const videoB = { id: 'twitch-video-b' };

  class FakeAudioContext {
    constructor() {
      this.sampleRate = 48000;
      this.state = 'running';
      this.destination = 'DEST';
      this.audioWorklet = { addModule: async () => { throw new Error('fallback'); } };
    }
    createMediaElementSource(video) {
      const count = (sourceByVideo.get(video) || 0) + 1;
      sourceByVideo.set(video, count);
      return {
        video,
        connect(target) {
          if (target === 'DEST') destinationConnected.add(video);
        },
        disconnect() {},
      };
    }
    createScriptProcessor() {
      const node = { connect() {}, disconnect() {}, onaudioprocess: null };
      const lastVideo = Array.from(sourceByVideo.keys()).at(-1);
      processorsByVideo.set(lastVideo, node);
      return node;
    }
    createGain() {
      return { gain: { value: 1 }, connect() {}, disconnect() {} };
    }
    resume() { return Promise.resolve(); }
  }

  const cap = createVideoAudioCapture({
    AudioContextImpl: FakeAudioContext,
    workletUrl: 'moz-extension://x/content/pcm-worklet.js',
    onChunk: (b64) => sentChunks.push(b64),
    onStreamEnd: () => {},
  });

  await cap.start(videoA);
  await cap.start(videoB);

  // 舊影片的 scriptProcessor 已被清除 onaudioprocess，只有新影片 videoB 會產生 chunk
  assert.equal(processorsByVideo.get(videoA).onaudioprocess, null);
  processorsByVideo.get(videoB).onaudioprocess({
    inputBuffer: { getChannelData: () => new Float32Array(4800).fill(0.2) },
  });
  assert.equal(sentChunks.length, 1);

  // 切回 videoA 應重用既有 WeakMap binding，不重複 createMediaElementSource
  await cap.start(videoA);
  assert.equal(sourceByVideo.get(videoA), 1);
  assert.equal(sourceByVideo.get(videoB), 1);
  assert.equal(destinationConnected.has(videoA), true);
  assert.equal(destinationConnected.has(videoB), true);
  await assert.rejects(() => cap.start(null), /找不到影片元素/);
  cap.stop();
});

test('AudioCapture 非同步 start() 期間若呼叫 stop()，恢復完成後不得死灰復燃送出音訊', async () => {
  let resolveResume;
  const resumePromise = new Promise((r) => { resolveResume = r; });
  let scriptNode = null;
  const sentChunks = [];

  class SlowAudioContext {
    constructor() {
      this.sampleRate = 48000;
      this.state = 'suspended';
      this.destination = 'DEST';
      this.audioWorklet = null;
    }
    createMediaElementSource() {
      return { connect() {}, disconnect() {} };
    }
    createScriptProcessor() {
      scriptNode = { connect() {}, disconnect() {}, onaudioprocess: null };
      return scriptNode;
    }
    createGain() {
      return { gain: { value: 1 }, connect() {}, disconnect() {} };
    }
    resume() {
      return resumePromise.then(() => { this.state = 'running'; });
    }
  }

  const cap = createVideoAudioCapture({
    AudioContextImpl: SlowAudioContext,
    onChunk: (b64) => sentChunks.push(b64),
    onStreamEnd: () => {},
  });

  const startPromise = cap.start({ id: 'slow-video' });
  cap.stop();
  resolveResume();
  await startPromise;

  assert.equal(scriptNode, null, 'stop() 後中止的 start() 不應建立或掛載 processorNode');
  assert.equal(sentChunks.length, 0);
});

test('AudioCapture 支援雙聲道中置人聲增強、擷取支路 100Hz 高通濾波與 updateAudioFilter 即時生效', async () => {
  let biquadFilter = null;
  let capturedProcessor = null;
  let destinationDirectConnected = false;
  const sentChunks = [];

  class StereoAudioContext {
    constructor() {
      this.sampleRate = 48000;
      this.state = 'running';
      this.destination = 'DEST';
      this.audioWorklet = null;
    }
    createMediaElementSource() {
      return {
        connect(target) {
          if (target === 'DEST') destinationDirectConnected = true;
        },
        disconnect() {},
      };
    }
    createBiquadFilter() {
      biquadFilter = {
        type: '',
        frequency: { value: 0 },
        connect() {},
        disconnect() {},
      };
      return biquadFilter;
    }
    createScriptProcessor(bufSize, inCh, outCh) {
      capturedProcessor = { bufSize, inCh, outCh, connect() {}, disconnect() {}, onaudioprocess: null };
      return capturedProcessor;
    }
    createGain() {
      return { gain: { value: 1 }, connect() {}, disconnect() {} };
    }
    resume() { return Promise.resolve(); }
  }

  const cap = createVideoAudioCapture({
    AudioContextImpl: StereoAudioContext,
    onChunk: (b64) => sentChunks.push(b64),
    onStreamEnd: () => {},
  });

  await cap.start({ id: 'stereo-game' }, { voiceFocusMode: true, vadRmsThreshold: 0.03 });
  assert.equal(destinationDirectConnected, true, '原音必須直連喇叭不受濾波器影響');
  assert.equal(capturedProcessor.inCh, 2, 'ScriptProcessorNode 應開啟雙聲道輸入');
  assert.equal(biquadFilter?.type, 'highpass');
  assert.equal(biquadFilter?.frequency.value, 100);

  // 偏左 3D 遊戲語音 (L=0.06, R=0) 在開啟中置強化時會被衰減至 ~0.01 (< 0.03)，連續 20 塊 (2s) 應被 VAD 暫停
  const pannedEvent = {
    inputBuffer: {
      numberOfChannels: 2,
      getChannelData: (ch) => (ch === 0 ? new Float32Array(4800).fill(0.06) : new Float32Array(4800).fill(0)),
    },
  };
  for (let i = 0; i < 20; i++) {
    capturedProcessor.onaudioprocess(pannedEvent);
  }
  const countAfterPaused = sentChunks.length;
  // 第 21 塊仍低於門檻，不應送出
  capturedProcessor.onaudioprocess(pannedEvent);
  assert.equal(sentChunks.length, countAfterPaused);

  // 直播中即時呼叫 updateAudioFilter 關閉中置強化並調低門檻至 0.01，同訊號立即恢復送音
  cap.updateAudioFilter({ voiceFocusMode: false, vadRmsThreshold: 0.01 });
  capturedProcessor.onaudioprocess(pannedEvent);
  assert.equal(sentChunks.length, countAfterPaused + 1);
  cap.stop();
});

test('Popup 不使用會導致視窗關閉的 window.confirm，字幕覆蓋層交互阻止事件冒泡至播放器', () => {
  const popupSrc = fs.readFileSync(new URL('../popup/popup.js', import.meta.url), 'utf8');
  assert.equal(/\bconfirm\s*\(/.test(popupSrc), false, 'Popup 不可使用原生 window.confirm()');

  const overlaySrc = fs.readFileSync(new URL('../content/subtitle-overlay.js', import.meta.url), 'utf8');
  const stopPropCount = (overlaySrc.match(/stopPropagation\s*\(\s*\)/g) || []).length;
  assert.ok(stopPropCount >= 2, '字幕橫幅與拖曳把手皆須呼叫 e.stopPropagation()');
});

test('manifest.json 宣告 OpenAI/Anthropic host_permissions 與自訂端點 optional_host_permissions', () => {
  const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
  assert.ok(manifest.host_permissions.includes('https://api.openai.com/*'));
  assert.ok(manifest.host_permissions.includes('https://api.anthropic.com/*'));
  assert.ok(manifest.optional_host_permissions?.includes('https://*/*'));
  assert.ok(manifest.optional_host_permissions?.includes('http://*/*'));
});

test('Popup 與字幕覆蓋層支援目標語言選擇、雙語/純翻譯切換與多翻譯供應商設定', () => {
  const popupHtml = fs.readFileSync(new URL('../popup/popup.html', import.meta.url), 'utf8');
  assert.ok(popupHtml.includes('id="targetLanguage"'));
  assert.ok(popupHtml.includes('id="displayMode"'));
  assert.ok(popupHtml.includes('id="translatorProvider"'));
  assert.ok(popupHtml.includes('id="translatorApiKey"'));
  assert.ok(popupHtml.includes('id="translatorModel"'));
  assert.ok(popupHtml.includes('id="translatorBaseUrl"'));
  assert.ok(popupHtml.includes('id="voiceFocusMode"'));
  assert.ok(popupHtml.includes('id="vadRmsThreshold"'));

  const overlaySrc = fs.readFileSync(new URL('../content/subtitle-overlay.js', import.meta.url), 'utf8');
  assert.ok(overlaySrc.includes('translated_only'));
});

test('manifest.json 與 Popup 支援 YouTube 與 Twitch (v1.5.0) 且維持最小權限', () => {
  const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(manifest.version, '1.5.0');
  assert.equal(pkg.version, '1.5.0');
  assert.deepEqual(manifest.permissions, ['storage']);
  assert.ok(manifest.host_permissions.includes('https://www.youtube.com/*'));
  assert.ok(manifest.host_permissions.includes('https://www.twitch.tv/*'));
  assert.ok(manifest.content_scripts?.[0]?.matches.includes('https://www.youtube.com/*'));
  assert.ok(manifest.content_scripts?.[0]?.matches.includes('https://www.twitch.tv/*'));
  assert.ok(manifest.web_accessible_resources?.[0]?.matches.includes('https://www.youtube.com/*'));
  assert.ok(manifest.web_accessible_resources?.[0]?.matches.includes('https://www.twitch.tv/*'));

  const popupSrc = fs.readFileSync(new URL('../popup/popup.js', import.meta.url), 'utf8');
  assert.equal(popupSrc.includes('isSupportedSiteUrl'), true);
  assert.equal(popupSrc.includes("startsWith('https://www.youtube.com/')"), false);

  const popupHtml = fs.readFileSync(new URL('../popup/popup.html', import.meta.url), 'utf8');
  assert.ok(popupHtml.includes('https://p.ecpay.com.tw/DAD8CD5'), 'Popup 應包含台灣地區綠界贊助連結');
  assert.ok(popupHtml.includes('https://ko-fi.com/Z1J32BHRUX'), 'Popup 應包含非台灣地區 Ko-fi 贊助連結');

  const fundingYml = fs.readFileSync(new URL('../.github/FUNDING.yml', import.meta.url), 'utf8');
  assert.ok(fundingYml.includes('https://p.ecpay.com.tw/DAD8CD5'), 'FUNDING.yml 應包含台灣綠界贊助連結');
  assert.ok(fundingYml.includes('Z1J32BHRUX'), 'FUNDING.yml 應包含 Ko-fi 贊助設定');
});
