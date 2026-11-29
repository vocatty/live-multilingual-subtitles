import test from 'node:test';
import assert from 'node:assert/strict';
import { createLiveTranscribeSession } from '../background/live-session.js';

function createFakeWebSocketClass() {
  const instances = [];
  let activeOpenCount = 0;
  let maxConcurrentOpen = 0;

  class FakeWebSocket {
    static OPEN = 1;
    static CLOSED = 3;

    constructor(url) {
      this.url = url;
      this.readyState = 0;
      this.sent = [];
      this.onopen = null;
      this.onmessage = null;
      this.onerror = null;
      this.onclose = null;
      instances.push(this);
    }

    open() {
      this.readyState = FakeWebSocket.OPEN;
      activeOpenCount += 1;
      maxConcurrentOpen = Math.max(maxConcurrentOpen, activeOpenCount);
      this.onopen?.();
    }

    send(data) {
      this.sent.push(JSON.parse(data));
    }

    receive(obj) {
      this.onmessage?.({ data: JSON.stringify(obj) });
    }

    close(code = 1000, reason = '') {
      if (this.readyState === FakeWebSocket.CLOSED) return;
      if (this.readyState === FakeWebSocket.OPEN) {
        activeOpenCount -= 1;
      }
      this.readyState = FakeWebSocket.CLOSED;
      this.onclose?.({ code, reason });
    }
  }

  return {
    FakeWebSocket,
    instances,
    getMaxConcurrentOpen: () => maxConcurrentOpen,
  };
}

test('連線時送出 VERBATIM + 自動偵測語言 setup，並分派草稿與定稿事件', () => {
  const { FakeWebSocket, instances } = createFakeWebSocketClass();
  const interims = [];
  const finals = [];

  const session = createLiveTranscribeSession({
    apiKey: 'KEY_1',
    WebSocketImpl: FakeWebSocket,
    onInterim: (x) => interims.push(x),
    onFinal: (x) => finals.push(x),
    onQuotaError: () => {},
    onFatalError: () => {},
  });

  session.connect();
  assert.equal(instances.length, 1);
  assert.ok(instances[0].url.includes('key=KEY_1'));

  instances[0].open();
  assert.equal(instances[0].sent.length, 1);
  const setup = instances[0].sent[0].setup;
  assert.equal(setup.model, 'models/gemini-3.5-transcribe-live');
  assert.deepEqual(setup.generationConfig.responseModalities, ['TEXT']);
  assert.deepEqual(setup.inputAudioTranscription.languageCodes, []);
  assert.equal(setup.inputAudioTranscription.mode, 'VERBATIM');

  instances[0].receive({ setupComplete: {} });
  assert.equal(session.isOpen(), true);

  instances[0].receive({
    serverContent: { interimInputTranscription: { text: 'hello', languageCode: 'en' } },
  });
  instances[0].receive({
    serverContent: { inputTranscription: { text: 'hello world', languageCode: 'en-US' } },
  });

  assert.deepEqual(interims, [{ text: 'hello', languageCode: 'en' }]);
  assert.deepEqual(finals, [{ text: 'hello world', languageCode: 'en-US' }]);
  session.close();
});

test('Break-Before-Make 重連：收到 goAway 先關閉舊連線才開新連線，同時連線數 <= 1，且補送緩衝 PCM', () => {
  const { FakeWebSocket, instances, getMaxConcurrentOpen } = createFakeWebSocketClass();
  const session = createLiveTranscribeSession({
    apiKey: 'KEY_1',
    WebSocketImpl: FakeWebSocket,
    onInterim: () => {},
    onFinal: () => {},
    onQuotaError: () => {},
    onFatalError: () => {},
  });

  session.connect();
  instances[0].open();
  instances[0].receive({ setupComplete: {} });

  // 收到 goAway 觸發 Break-Before-Make
  instances[0].receive({ goAway: { timeLeft: '10s' } });
  // 舊連線應已送出 audioStreamEnd 並關閉，才建立新連線
  assert.equal(instances[0].readyState, FakeWebSocket.CLOSED);
  assert.ok(instances[0].sent.some((m) => m.realtimeInput?.audioStreamEnd === true));
  assert.equal(instances.length, 2);

  // 交接期間送入 PCM -> 進 RingBuffer
  assert.equal(session.sendAudioChunk('PCM_A'), false);
  assert.equal(session.sendAudioChunk('PCM_B'), false);

  instances[1].open();
  instances[1].receive({ setupComplete: {} });
  assert.equal(getMaxConcurrentOpen(), 1);

  const audioMsgs = instances[1].sent.filter((m) => m.realtimeInput?.audio);
  assert.deepEqual(audioMsgs.map((m) => m.realtimeInput.audio.data), ['PCM_A', 'PCM_B']);
  session.close();
});

test('配額錯誤 (Code 1008 / quota reason) 零重試直接硬熔斷', () => {
  const { FakeWebSocket, instances } = createFakeWebSocketClass();
  const quotaErrors = [];
  const session = createLiveTranscribeSession({
    apiKey: 'KEY_1',
    WebSocketImpl: FakeWebSocket,
    retryDelaysMs: [5, 10],
    onQuotaError: (e) => quotaErrors.push(e),
    onFatalError: () => {},
  });

  session.connect();
  instances[0].open();
  instances[0].close(1008, 'RESOURCE_EXHAUSTED: quota exceeded');

  assert.equal(quotaErrors.length, 1);
  assert.equal(instances.length, 1);
});

test('暫時性斷線 (Code 1006) 最多重試 2 次，第 3 次失敗即停止並通報 fatal', async () => {
  const { FakeWebSocket, instances } = createFakeWebSocketClass();
  const fatals = [];
  const session = createLiveTranscribeSession({
    apiKey: 'KEY_1',
    WebSocketImpl: FakeWebSocket,
    retryDelaysMs: [5, 5],
    onQuotaError: () => {},
    onFatalError: (e) => fatals.push(e),
  });

  session.connect();
  instances[0].open();
  instances[0].close(1006, 'network drop');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(instances.length, 2);

  instances[1].close(1006, 'network drop 2');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(instances.length, 3);

  instances[2].close(1006, 'network drop 3');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(instances.length, 3);
  assert.equal(fatals.length, 1);
});

test('極速同聲傳譯模式 (live-translate)：setup 帶 translationConfig 與 targetLanguageCode，即時分派原文與口譯字幕', () => {
  const { FakeWebSocket, instances } = createFakeWebSocketClass();
  const events = [];

  const session = createLiveTranscribeSession({
    apiKey: 'KEY_LT',
    sessionMode: 'live_translate',
    targetLanguageCode: 'zh-Hant',
    WebSocketImpl: FakeWebSocket,
    onInterim: (x) => events.push({ kind: 'interim', ...x }),
    onFinal: (x) => events.push({ kind: 'final', ...x }),
    onLiveTranslation: (x) => events.push({ kind: 'live_translation', ...x }),
    onQuotaError: () => {},
    onFatalError: () => {},
  });

  session.connect();
  instances[0].open();
  const setup = instances[0].sent[0].setup;
  assert.equal(setup.model, 'models/gemini-3.5-live-translate-preview');
  assert.deepEqual(setup.generationConfig.responseModalities, ['AUDIO']);
  assert.deepEqual(setup.generationConfig.translationConfig, {
    targetLanguageCode: 'zh-Hant',
    echoTargetLanguage: true,
  });
  assert.ok(setup.inputAudioTranscription);
  assert.ok(setup.outputAudioTranscription);

  instances[0].receive({ setupComplete: {} });
  instances[0].receive({
    serverContent: {
      inputTranscription: { text: 'Hello everyone', languageCode: 'en' },
      outputTranscription: { text: '大家好' },
    },
  });
  instances[0].receive({
    serverContent: {
      outputTranscription: { text: '，歡迎收看！' },
      turnComplete: true,
    },
  });

  assert.equal(events.filter((e) => e.kind === 'live_translation').length, 2);
  assert.equal(events[1].targetText, '大家好，歡迎收看！');
  assert.equal(events[1].turnComplete, true);
  session.close();
});
