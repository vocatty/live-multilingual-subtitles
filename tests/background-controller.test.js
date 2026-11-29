import test from 'node:test';
import assert from 'node:assert/strict';
import { MSG, STORAGE_KEYS } from '../shared/constants.js';
import { createBackgroundController } from '../background/index.js';

function createMockEnv() {
  const store = {};
  const portListeners = [];
  const msgListeners = [];
  const wsInstances = [];

  class FakeWebSocket {
    static OPEN = 1;
    static CLOSED = 3;
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.sent = [];
      wsInstances.push(this);
    }
    open() {
      this.readyState = 1;
      this.onopen?.();
    }
    send(data) { this.sent.push(JSON.parse(data)); }
    receive(obj) { this.onmessage?.({ data: JSON.stringify(obj) }); }
    close(code = 1000, reason = '') {
      if (this.readyState === 3) return;
      this.readyState = 3;
      this.onclose?.({ code, reason });
    }
  }

  function createFakePort(tabId) {
    const incoming = [];
    const disconnectListeners = [];
    const posted = [];
    const port = {
      name: MSG.PORT_NAME,
      sender: { tab: { id: tabId } },
      posted,
      postMessage(msg) { posted.push(msg); },
      disconnect() { disconnectListeners.forEach((fn) => fn()); },
      onMessage: { addListener: (fn) => incoming.push(fn) },
      onDisconnect: { addListener: (fn) => disconnectListeners.push(fn) },
      emitMessage(msg) { incoming.forEach((fn) => fn(msg)); },
    };
    portListeners.forEach((fn) => fn(port));
    return port;
  }

  const storage = {
    local: {
      async get(keys) {
        if (typeof keys === 'string') return { [keys]: store[keys] };
        const out = {};
        for (const k of keys) out[k] = store[k];
        return out;
      },
      async set(obj) { Object.assign(store, obj); },
    },
  };

  const runtime = {
    onConnect: { addListener: (fn) => portListeners.push(fn) },
    onMessage: { addListener: (fn) => msgListeners.push(fn) },
    async sendPopupMessage(msg) {
      for (const fn of msgListeners) {
        const res = await fn(msg, {});
        if (res !== undefined) return res;
      }
      return undefined;
    },
  };

  return { store, storage, runtime, wsInstances, FakeWebSocket, createFakePort };
}

test('全域單例獨佔：分頁 2 啟動翻譯時自動停止分頁 1；KEEPALIVE 不計入音訊秒數', async () => {
  const env = createMockEnv();
  await env.storage.local.set({ [STORAGE_KEYS.SETTINGS]: { apiKey: 'KEY_OK', mode: 'free', dailyMaxMinutes: 60, dailyMaxRequests: 800 } });

  const ctrl = createBackgroundController({
    storage: env.storage,
    runtime: env.runtime,
    WebSocketImpl: env.FakeWebSocket,
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ steps: [], usage: {} }) }),
    nowFn: () => new Date('2026-11-29T12:00:00'),
  });
  await ctrl.ready;

  const port1 = env.createFakePort(101);
  const port2 = env.createFakePort(202);

  const start1 = await env.runtime.sendPopupMessage({ type: MSG.START_SESSION, tabId: 101 });
  assert.equal(start1.ok, true);
  env.wsInstances[0].open();
  env.wsInstances[0].receive({ setupComplete: {} });

  // KEEPALIVE 不計入音訊秒數
  port1.emitMessage({ type: MSG.KEEPALIVE });
  assert.equal((await env.runtime.sendPopupMessage({ type: MSG.GET_STATE })).usage.audioSeconds, 0);

  // 分頁 2 啟動 -> 分頁 1 連線應關閉並收到狀態通知
  const start2 = await env.runtime.sendPopupMessage({ type: MSG.START_SESSION, tabId: 202 });
  assert.equal(start2.ok, true);
  assert.equal(env.wsInstances[0].readyState, 3);
  assert.ok(port1.posted.some((m) => m.type === MSG.STATUS_UPDATE && m.status === 'STOPPED'));
});

test('翻譯回傳 429 立即硬熔斷停機並鎖定後續啟動，直到 UNLOCK_QUOTA', async () => {
  const env = createMockEnv();
  await env.storage.local.set({ [STORAGE_KEYS.SETTINGS]: { apiKey: 'KEY_OK', mode: 'free', dailyMaxMinutes: 60, dailyMaxRequests: 800 } });

  const ctrl = createBackgroundController({
    storage: env.storage,
    runtime: env.runtime,
    WebSocketImpl: env.FakeWebSocket,
    fetchImpl: async () => ({
      ok: false,
      status: 429,
      text: async () => 'RESOURCE_EXHAUSTED: daily quota exceeded',
    }),
    nowFn: () => new Date('2026-11-29T12:00:00'),
  });
  await ctrl.ready;

  const port1 = env.createFakePort(101);
  await env.runtime.sendPopupMessage({ type: MSG.START_SESSION, tabId: 101 });
  env.wsInstances[0].open();
  env.wsInstances[0].receive({ setupComplete: {} });

  // 送一段音訊 -> 累計 0.1 秒
  port1.emitMessage({ type: MSG.AUDIO_CHUNK, data: 'AAAA', durationSec: 0.1 });
  // Live 回傳定稿英文 -> 觸發翻譯 -> 收到 429 -> 硬熔斷
  env.wsInstances[0].receive({
    serverContent: { inputTranscription: { text: 'Hello everyone', languageCode: 'en-US' } },
  });
  await new Promise((r) => setTimeout(r, 20));

  assert.equal(env.wsInstances[0].readyState, 3);
  assert.ok(port1.posted.some((m) => m.type === MSG.QUOTA_STOPPED));

  // 鎖定期間禁止再啟動
  const blocked = await env.runtime.sendPopupMessage({ type: MSG.START_SESSION, tabId: 101 });
  assert.equal(blocked.ok, false);

  // 手動解除鎖定後可重新啟動
  await env.runtime.sendPopupMessage({ type: MSG.UNLOCK_QUOTA });
  const allowed = await env.runtime.sendPopupMessage({ type: MSG.START_SESSION, tabId: 101 });
  assert.equal(allowed.ok, true);
});

test('TEST_API_KEY 正確驗證可用金鑰與回報錯誤', async () => {
  const env = createMockEnv();
  const ctrl = createBackgroundController({
    storage: env.storage,
    runtime: env.runtime,
    WebSocketImpl: env.FakeWebSocket,
    fetchImpl: async (_url, opts) => {
      if (opts.headers['x-goog-api-key'] === 'GOOD_KEY') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            steps: [{ type: 'model_output', content: [{ type: 'text', text: 'OK' }] }],
            usage: { total_input_tokens: 5, total_output_tokens: 1 },
          }),
        };
      }
      return { ok: false, status: 403, text: async () => 'API key invalid' };
    },
  });
  await ctrl.ready;

  const okRes = await env.runtime.sendPopupMessage({ type: MSG.TEST_API_KEY, apiKey: 'GOOD_KEY' });
  assert.equal(okRes.ok, true);
  const badRes = await env.runtime.sendPopupMessage({ type: MSG.TEST_API_KEY, apiKey: 'BAD_KEY' });
  assert.equal(badRes.ok, false);
});

test('背景逾 30 秒暫停且 Service Worker 重啟後，分頁切回送 CLIENT_RESUMED 可自動恢復且保留既有字幕', async () => {
  const env = createMockEnv();
  await env.storage.local.set({ [STORAGE_KEYS.SETTINGS]: { apiKey: 'KEY_OK', mode: 'free', dailyMaxMinutes: 60, dailyMaxRequests: 800 } });

  const ctrl1 = createBackgroundController({
    storage: env.storage,
    runtime: env.runtime,
    WebSocketImpl: env.FakeWebSocket,
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ steps: [], usage: {} }) }),
    nowFn: () => new Date('2026-11-29T12:00:00'),
  });
  await ctrl1.ready;

  const port1 = env.createFakePort(101);
  await env.runtime.sendPopupMessage({ type: MSG.START_SESSION, tabId: 101 });
  env.wsInstances[0].open();
  env.wsInstances[0].receive({ setupComplete: {} });

  // 背景逾 30 秒關閉 WebSocket
  port1.emitMessage({ type: MSG.CLIENT_PAUSED, disconnectWs: true });
  assert.equal(env.wsInstances[0].readyState, 3);

  // 模擬 Chrome Service Worker 休眠重啟：新建第二個 Controller（清空記憶體狀態，僅留 storage）
  const env2 = createMockEnv();
  await env2.storage.local.set(env.store);
  const ctrl2 = createBackgroundController({
    storage: env2.storage,
    runtime: env2.runtime,
    WebSocketImpl: env2.FakeWebSocket,
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ steps: [], usage: {} }) }),
    nowFn: () => new Date('2026-11-29T12:05:00'),
  });
  await ctrl2.ready;

  // 分頁切回可見後重連 Port 並送出 CLIENT_RESUMED（帶 resumeFromBackground: true）
  const portAfterWake = env2.createFakePort(101);
  portAfterWake.emitMessage({ type: MSG.CLIENT_RESUMED, resumeFromBackground: true });
  await new Promise((r) => setTimeout(r, 15));

  assert.equal(env2.wsInstances.length, 1, 'Service Worker 重啟後應能依 CLIENT_RESUMED 重建 WebSocket');
  const startMsg = portAfterWake.posted.find((m) => m.type === MSG.START_SESSION);
  assert.ok(startMsg, '應通知分頁恢復擷取');
  assert.equal(startMsg.preserveSubtitles, true, '切回恢復時不應清空既有的雙語字幕');
});

test('Background 使用非 Gemini 翻譯供應商 (Claude / OpenAI) 並遵守指定目標語言與 displayMode', async () => {
  const env = createMockEnv();
  await env.storage.local.set({
    [STORAGE_KEYS.SETTINGS]: {
      apiKey: 'GEMINI_STT_KEY',
      translatorProvider: 'claude',
      translatorApiKey: 'CLAUDE_KEY_123',
      translatorModel: 'claude-haiku-4-5',
      targetLanguage: 'en',
      displayMode: 'translated_only',
      mode: 'free',
      dailyMaxMinutes: 60,
      dailyMaxRequests: 800,
    },
  });

  let capturedUrl = '';
  let capturedHeaders = null;
  let capturedBody = null;

  const ctrl = createBackgroundController({
    storage: env.storage,
    runtime: env.runtime,
    WebSocketImpl: env.FakeWebSocket,
    fetchImpl: async (url, opts) => {
      capturedUrl = url;
      capturedHeaders = opts.headers;
      capturedBody = JSON.parse(opts.body);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          content: [{ type: 'text', text: 'Good evening everyone!' }],
          usage: { input_tokens: 20, output_tokens: 6 },
        }),
      };
    },
    nowFn: () => new Date('2026-11-29T12:00:00'),
  });
  await ctrl.ready;

  const port = env.createFakePort(303);
  const startRes = await env.runtime.sendPopupMessage({ type: MSG.START_SESSION, tabId: 303 });
  assert.equal(startRes.ok, true);
  assert.equal(port.posted.find((m) => m.type === MSG.START_SESSION)?.appearance?.displayMode, 'translated_only');

  env.wsInstances[0].open();
  env.wsInstances[0].receive({ setupComplete: {} });
  env.wsInstances[0].receive({
    serverContent: { inputTranscription: { text: 'こんばんは皆さん', languageCode: 'ja-JP' } },
  });
  await new Promise((r) => setTimeout(r, 25));

  assert.equal(capturedUrl, 'https://api.anthropic.com/v1/messages');
  assert.equal(capturedHeaders['x-api-key'], 'CLAUDE_KEY_123');
  assert.ok(capturedBody.system.includes('英文'));

  const translatedMsg = port.posted.find((m) => m.type === MSG.SUBTITLE_TRANSLATED);
  assert.equal(translatedMsg?.translatedText, 'Good evening everyone!');
  ctrl.stopActiveSession();
});

test('僅原文字幕模式 (source_only)：不呼叫翻譯 API、不檢查翻譯 Key、即時送出原文字幕', async () => {
  const env = createMockEnv();
  await env.storage.local.set({
    [STORAGE_KEYS.SETTINGS]: {
      apiKey: 'GEMINI_STT_KEY',
      translatorProvider: 'claude',
      translatorApiKey: '', // 未填 Claude Key，在 source_only 模式下仍須允許啟動
      displayMode: 'source_only',
      mode: 'free',
      dailyMaxMinutes: 60,
      dailyMaxRequests: 800,
    },
  });

  let fetchCalls = 0;
  const ctrl = createBackgroundController({
    storage: env.storage,
    runtime: env.runtime,
    WebSocketImpl: env.FakeWebSocket,
    fetchImpl: async () => {
      fetchCalls += 1;
      return { ok: true, status: 200, json: async () => ({}) };
    },
    nowFn: () => new Date('2026-11-29T12:00:00'),
  });
  await ctrl.ready;

  const port = env.createFakePort(404);
  const startRes = await env.runtime.sendPopupMessage({ type: MSG.START_SESSION, tabId: 404 });
  assert.equal(startRes.ok, true);
  assert.equal(port.posted.find((m) => m.type === MSG.START_SESSION)?.appearance?.displayMode, 'source_only');

  env.wsInstances[0].open();
  env.wsInstances[0].receive({ setupComplete: {} });
  env.wsInstances[0].receive({
    serverContent: { inputTranscription: { text: 'Live speech without translation', languageCode: 'en-US' } },
  });
  await new Promise((r) => setTimeout(r, 25));

  assert.equal(fetchCalls, 0, 'source_only 模式絕不可呼叫翻譯 API');
  assert.equal(port.posted.some((m) => m.type === MSG.SUBTITLE_FINAL && m.text === 'Live speech without translation'), true);
  assert.equal(port.posted.some((m) => m.type === MSG.SUBTITLE_TRANSLATED), false);
  ctrl.stopActiveSession();
});

test('Background 極速同聲傳譯模式 (ultra_live_translate)：走單連線直譯且不呼叫額外文字翻譯 API', async () => {
  const env = createMockEnv();
  await env.storage.local.set({
    [STORAGE_KEYS.SETTINGS]: {
      apiKey: 'GEMINI_KEY',
      latencyMode: 'ultra_live_translate',
      targetLanguage: 'zh-Hant',
      displayMode: 'bilingual',
      mode: 'free',
      dailyMaxMinutes: 60,
      dailyMaxRequests: 800,
    },
  });

  let fetchCalls = 0;
  const ctrl = createBackgroundController({
    storage: env.storage,
    runtime: env.runtime,
    WebSocketImpl: env.FakeWebSocket,
    fetchImpl: async () => { fetchCalls += 1; return { ok: true, status: 200, json: async () => ({}) }; },
    nowFn: () => new Date('2026-11-29T12:00:00'),
  });
  await ctrl.ready;

  const port = env.createFakePort(505);
  const startRes = await env.runtime.sendPopupMessage({ type: MSG.START_SESSION, tabId: 505 });
  assert.equal(startRes.ok, true);

  env.wsInstances[0].open();
  assert.equal(env.wsInstances[0].sent[0].setup.model, 'models/gemini-3.5-live-translate-preview');
  env.wsInstances[0].receive({ setupComplete: {} });
  env.wsInstances[0].receive({
    serverContent: {
      inputTranscription: { text: 'Good morning', languageCode: 'en' },
      outputTranscription: { text: '早安' },
      turnComplete: true,
    },
  });

  assert.equal(fetchCalls, 0);
  assert.ok(port.posted.some((m) => m.type === MSG.SUBTITLE_FINAL && m.text === 'Good morning'));
  assert.ok(port.posted.some((m) => m.type === MSG.SUBTITLE_TRANSLATED && m.translatedText === '早安'));
  ctrl.stopActiveSession();
});

test('Background 全本機／區網模式（本機 Whisper STT + 區網 LLM）：免 Gemini Key 即可啟動並完整翻譯', async () => {
  const env = createMockEnv();
  await env.storage.local.set({
    [STORAGE_KEYS.SETTINGS]: {
      apiKey: '', // 完全沒有 Gemini Key！
      sttProvider: 'openai_compatible',
      sttBaseUrl: 'http://192.168.1.50:8000/v1',
      sttModel: 'faster-whisper-small',
      translatorProvider: 'openai_compatible',
      translatorBaseUrl: 'http://192.168.1.50:11434/v1',
      translatorModel: 'qwen2.5:7b',
      translatorApiKey: '',
      targetLanguage: 'zh-Hant',
      displayMode: 'bilingual',
      latencyMode: 'standard',
      mode: 'free',
      dailyMaxMinutes: 60,
      dailyMaxRequests: 800,
    },
  });

  const requestedUrls = [];
  const ctrl = createBackgroundController({
    storage: env.storage,
    runtime: env.runtime,
    WebSocketImpl: env.FakeWebSocket,
    fetchImpl: async (url) => {
      requestedUrls.push(url);
      if (url.endsWith('/audio/transcriptions')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ text: 'Hello from LAN server', language: 'en' }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: '來自區網伺服器的問候' } }],
          usage: { prompt_tokens: 18, completion_tokens: 9 },
        }),
      };
    },
    nowFn: () => new Date('2026-11-29T12:00:00'),
  });
  await ctrl.ready;

  const port = env.createFakePort(606);
  const startRes = await env.runtime.sendPopupMessage({ type: MSG.START_SESSION, tabId: 606 });
  assert.equal(startRes.ok, true);
  assert.equal(env.wsInstances.length, 0, '使用本機 Whisper 時不應建立 Gemini WebSocket');

  // 送出 0.5 秒音訊並觸發斷句
  const sampleB64 = Buffer.alloc(3200, 1).toString('base64');
  for (let i = 0; i < 5; i++) {
    port.emitMessage({ type: MSG.AUDIO_CHUNK, data: sampleB64, durationSec: 0.1 });
  }
  port.emitMessage({ type: MSG.AUDIO_STREAM_END });
  await new Promise((r) => setTimeout(r, 35));

  assert.ok(requestedUrls.includes('http://192.168.1.50:8000/v1/audio/transcriptions'));
  assert.ok(requestedUrls.includes('http://192.168.1.50:11434/v1/chat/completions'));
  assert.ok(port.posted.some((m) => m.type === MSG.SUBTITLE_TRANSLATED && m.translatedText === '來自區網伺服器的問候'));

  // 全本機模式下估算費用應為 $0
  const st = await env.runtime.sendPopupMessage({ type: MSG.GET_STATE });
  assert.equal(st.estimatedCostUsd, 0);
  ctrl.stopActiveSession();
});

test('Background 啟動與儲存設定時下發 audioFilter（voiceFocusMode / vadRmsThreshold）供即時生效', async () => {
  const env = createMockEnv();
  await env.storage.local.set({
    [STORAGE_KEYS.SETTINGS]: {
      apiKey: 'GEMINI_KEY',
      mode: 'free',
      dailyMaxMinutes: 60,
      dailyMaxRequests: 800,
      voiceFocusMode: true,
      vadRmsThreshold: 0.024,
    },
  });

  const ctrl = createBackgroundController({
    storage: env.storage,
    runtime: env.runtime,
    WebSocketImpl: env.FakeWebSocket,
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({}) }),
    nowFn: () => new Date('2026-11-29T12:00:00'),
  });
  await ctrl.ready;

  const port = env.createFakePort(707);
  const startRes = await env.runtime.sendPopupMessage({ type: MSG.START_SESSION, tabId: 707 });
  assert.equal(startRes.ok, true);
  assert.deepEqual(port.posted.find((m) => m.type === MSG.START_SESSION)?.audioFilter, {
    voiceFocusMode: true,
    vadRmsThreshold: 0.024,
  });

  // 播放中更新設定，應透過 APPEARANCE_UPDATE 即時推送新的 audioFilter
  await env.runtime.sendPopupMessage({
    type: MSG.SAVE_SETTINGS,
    settings: { voiceFocusMode: false, vadRmsThreshold: 0.036 },
  });
  const updatedMsg = port.posted.findLast((m) => m.type === MSG.APPEARANCE_UPDATE);
  assert.deepEqual(updatedMsg?.audioFilter, {
    voiceFocusMode: false,
    vadRmsThreshold: 0.036,
  });
  ctrl.stopActiveSession();
});
