import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isLikelyTraditionalChinese,
  buildTranslationRequest,
  parseInteractionResponse,
  createTranslationQueue,
} from '../shared/translator-core.js';

test('繁體中文跳過啟發式：純繁中跳過，日文/韓文/英文/簡體中文不跳過', () => {
  assert.equal(isLikelyTraditionalChinese('大家好，今天我們來聊聊台灣天氣！'), true);
  assert.equal(isLikelyTraditionalChinese('こんにちは、今日はライブ配信です'), false);
  assert.equal(isLikelyTraditionalChinese('Hello everyone, welcome to the stream'), false);
  assert.equal(isLikelyTraditionalChinese('안녕하세요 반갑습니다'), false);
  assert.equal(isLikelyTraditionalChinese('这个视频非常精彩，欢迎关注频道'), false);
  assert.equal(isLikelyTraditionalChinese(''), false);
});

test('組裝 Interactions API 請求與解析 steps/usage', () => {
  const req = buildTranslationRequest({
    text: 'Thank you for watching!',
    history: [{ source: 'Hi!', target: '嗨！' }],
  });
  assert.equal(req.body.model, 'gemini-3.5-flash-lite');
  assert.equal(req.body.generation_config.thinking_level, 'minimal');
  assert.ok(req.body.system_instruction.includes('繁體中文'));
  assert.ok(req.body.input.includes('Hi!'));
  assert.ok(req.body.input.includes('Thank you for watching!'));
  const headers = req.headers('TEST_KEY');
  assert.equal(headers['x-goog-api-key'], 'TEST_KEY');
  assert.equal(headers['Api-Revision'], '2026-05-20');

  const parsed = parseInteractionResponse({
    steps: [
      { type: 'user_input', content: [{ type: 'text', text: '...' }] },
      { type: 'model_output', content: [{ type: 'text', text: '感謝收看！' }] },
    ],
    usage: { total_input_tokens: 40, total_output_tokens: 12, total_thought_tokens: 3 },
  });
  assert.equal(parsed.text, '感謝收看！');
  assert.deepEqual(parsed.usage, { inputTokens: 40, outputTokens: 12, thoughtTokens: 3 });
});

test('翻譯佇列：最多 2 並行、亂序回傳依 id 對應、積壓超過 4 句捨棄最舊待翻項', async () => {
  let active = 0;
  let maxActive = 0;
  const resolvers = new Map();
  const results = [];

  const queue = createTranslationQueue({
    maxConcurrent: 2,
    maxPending: 4,
    translateFn: ({ id }) => new Promise((resolve) => {
      active++;
      maxActive = Math.max(maxActive, active);
      resolvers.set(id, (translated) => {
        active--;
        resolve({ text: translated, usage: { inputTokens: 10, outputTokens: 5, thoughtTokens: 0 } });
      });
    }),
    onResult: (item) => results.push(item),
    onError: () => {},
  });

  for (let i = 1; i <= 8; i++) queue.enqueue({ id: i, text: `Sentence number ${i}` });
  assert.equal(maxActive, 2);
  assert.equal(queue.getPendingCount(), 4);

  resolvers.get(2)('第2句');
  await new Promise((r) => setTimeout(r, 15));
  resolvers.get(1)('第1句');
  await new Promise((r) => setTimeout(r, 15));

  for (const id of [5, 6, 7, 8]) {
    resolvers.get(id)?.(`第${id}句`);
    await new Promise((r) => setTimeout(r, 10));
  }

  assert.deepEqual(results.map((r) => r.id), [2, 1, 5, 6, 7, 8]);
  assert.equal(results[0].translatedText, '第2句');
});

test('繁中原文直接跳過 API 呼叫並即時回傳', () => {
  let called = 0;
  const results = [];
  const queue = createTranslationQueue({
    translateFn: async () => { called++; return { text: 'x', usage: {} }; },
    onResult: (r) => results.push(r),
    onError: () => {},
  });
  queue.enqueue({ id: 1, text: '哈囉大家好，畫面聲音清楚嗎？' });
  assert.equal(called, 0);
  assert.equal(results.length, 1);
  assert.equal(results[0].translatedText, '哈囉大家好，畫面聲音清楚嗎？');
  assert.equal(results[0].skipped, true);
});

test('翻譯佇列 clear() 後舊在途請求結算須繼續 pump()，不得卡死新會話字幕', async () => {
  const resolvers = new Map();
  const results = [];
  const queue = createTranslationQueue({
    maxConcurrent: 2,
    translateFn: ({ id }) => new Promise((resolve) => {
      resolvers.set(id, (text) => resolve({ text, usage: { inputTokens: 1, outputTokens: 1, thoughtTokens: 0 } }));
    }),
    onResult: (r) => results.push(r),
    onError: () => {},
  });

  // 舊會話塞滿 2 個並發在途請求
  queue.enqueue({ id: 1, text: 'Old one' });
  queue.enqueue({ id: 2, text: 'Old two' });
  // 停止舊會話並啟動新會話
  queue.clear();
  queue.enqueue({ id: 101, text: 'New session line' });
  assert.equal(queue.getPendingCount(), 1);

  // 舊請求結束 -> 必須觸發 pump() 執行 id=101
  resolvers.get(1)('舊1');
  resolvers.get(2)('舊2');
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(resolvers.has(101), true, '新會話任務 id=101 應已被 pump 啟動');

  resolvers.get(101)('新會話句子');
  await new Promise((r) => setTimeout(r, 15));
  assert.deepEqual(results.map((r) => r.id), [101]);
});

test('多供應商翻譯器：支援 Gemini / OpenAI / Claude / OpenAI 相容端點請求組裝與回應解析', async () => {
  const {
    buildTranslationRequest,
    parseTranslationResponse,
    resolveTranslatorConfig,
    isAlreadyTargetLanguage,
  } = await import('../shared/translator-core.js');

  // 1. 動態目標語言設定與 Gemini 共用主 Key
  const geminiCfg = resolveTranslatorConfig({
    apiKey: 'MAIN_GEMINI_KEY',
    translatorProvider: 'gemini',
    translatorApiKey: '',
    targetLanguage: 'ja',
  });
  assert.equal(geminiCfg.apiKey, 'MAIN_GEMINI_KEY');
  assert.equal(geminiCfg.model, 'gemini-3.5-flash-lite');
  assert.equal(geminiCfg.targetLanguageCode, 'ja');

  // 2. OpenAI (ChatGPT)
  const openaiReq = buildTranslationRequest({
    text: 'こんにちは',
    provider: 'openai',
    model: 'gpt-4o-mini',
    targetLanguageLabel: '英文 (English)',
  });
  assert.equal(openaiReq.url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(openaiReq.headers('SK_OPENAI').Authorization, 'Bearer SK_OPENAI');
  assert.equal(openaiReq.body.model, 'gpt-4o-mini');
  assert.ok(openaiReq.body.messages[0].content.includes('英文 (English)'));
  const openaiParsed = parseTranslationResponse('openai', {
    choices: [{ message: { content: 'Hello' } }],
    usage: { prompt_tokens: 30, completion_tokens: 4 },
  });
  assert.equal(openaiParsed.text, 'Hello');
  assert.deepEqual(openaiParsed.usage, { inputTokens: 30, outputTokens: 4, thoughtTokens: 0 });

  // 3. Claude (Anthropic)
  const claudeReq = buildTranslationRequest({
    text: 'Good morning',
    provider: 'claude',
    model: 'claude-haiku-4-5',
    targetLanguageLabel: '日文 (日本語)',
  });
  assert.equal(claudeReq.url, 'https://api.anthropic.com/v1/messages');
  const claudeHeaders = claudeReq.headers('SK_CLAUDE');
  assert.equal(claudeHeaders['x-api-key'], 'SK_CLAUDE');
  assert.equal(claudeHeaders['anthropic-version'], '2023-06-01');
  assert.equal(claudeHeaders['anthropic-dangerous-direct-browser-access'], 'true');
  assert.equal(claudeReq.body.model, 'claude-haiku-4-5');
  const claudeParsed = parseTranslationResponse('claude', {
    content: [{ type: 'text', text: 'おはようございます' }],
    usage: { input_tokens: 25, output_tokens: 9 },
  });
  assert.equal(claudeParsed.text, 'おはようございます');
  assert.deepEqual(claudeParsed.usage, { inputTokens: 25, outputTokens: 9, thoughtTokens: 0 });

  // 4. OpenAI-Compatible 自訂端點（支援自動補 /chat/completions 與免 Key 本機 Ollama）
  const customReq = buildTranslationRequest({
    text: 'Testing custom endpoint',
    provider: 'openai_compatible',
    model: 'deepseek-chat',
    baseUrl: 'https://api.deepseek.com/v1/',
    targetLanguageLabel: '繁體中文（台灣）',
  });
  assert.equal(customReq.url, 'https://api.deepseek.com/v1/chat/completions');
  assert.equal(customReq.headers('').Authorization, undefined);

  // 5. 目標語言相同跳過判斷（包含語言代碼檢查）
  assert.equal(isAlreadyTargetLanguage('Hello world', 'en', 'en-US'), true);
  assert.equal(isAlreadyTargetLanguage('了解', 'zh-Hant', 'ja-JP'), false);
  assert.equal(isAlreadyTargetLanguage('大家好今天天氣真好', 'zh-Hant', ''), true);
  assert.equal(isAlreadyTargetLanguage('大家好今天天氣真好', 'en', 'zh-TW'), false);
});

test('SSE 串流翻譯解析器：支援 Gemini / OpenAI / Claude 三大供應商逐字增量回調與 usage 彙整', async () => {
  const { buildTranslationRequest, consumeTranslationStream } = await import('../shared/translator-core.js');

  function makeSseResponse(chunks) {
    const encoder = new TextEncoder();
    let idx = 0;
    return {
      ok: true,
      status: 200,
      headers: { get: (k) => (k.toLowerCase() === 'content-type' ? 'text/event-stream' : null) },
      body: {
        getReader() {
          return {
            async read() {
              if (idx >= chunks.length) return { done: true, value: undefined };
              return { done: false, value: encoder.encode(chunks[idx++]) };
            },
          };
        },
      },
    };
  }

  // 1. Gemini Interactions SSE
  const gReq = buildTranslationRequest({ text: 'Hi', provider: 'gemini', stream: true });
  assert.ok(gReq.url.includes('alt=sse'));
  assert.equal(gReq.body.stream, true);
  const gDeltas = [];
  const gRes = await consumeTranslationStream('gemini', makeSseResponse([
    'event: step.delta\ndata: {"event_type":"step.delta","delta":{"type":"text","text":"哈囉"}}\n\n',
    'event: step.delta\ndata: {"event_type":"step.delta","delta":{"type":"text","text":"大家好"}}\n\n',
    'event: interaction.completed\ndata: {"event_type":"interaction.completed","interaction":{"usage":{"total_input_tokens":15,"total_output_tokens":6,"total_thought_tokens":2}}}\n\n',
  ]), (partial) => gDeltas.push(partial));
  assert.deepEqual(gDeltas, ['哈囉', '哈囉大家好']);
  assert.equal(gRes.text, '哈囉大家好');
  assert.deepEqual(gRes.usage, { inputTokens: 15, outputTokens: 6, thoughtTokens: 2 });

  // 2. OpenAI SSE
  const oReq = buildTranslationRequest({ text: 'Hi', provider: 'openai', stream: true });
  assert.equal(oReq.body.stream, true);
  const oDeltas = [];
  const oRes = await consumeTranslationStream('openai', makeSseResponse([
    'data: {"choices":[{"delta":{"content":"早"}}]}\n\n',
    'data: {"choices":[{"delta":{"content":"安！"}}]}\n\n',
    'data: {"choices":[],"usage":{"prompt_tokens":12,"completion_tokens":4}}\n\n',
    'data: [DONE]\n\n',
  ]), (partial) => oDeltas.push(partial));
  assert.deepEqual(oDeltas, ['早', '早安！']);
  assert.equal(oRes.text, '早安！');
  assert.deepEqual(oRes.usage, { inputTokens: 12, outputTokens: 4, thoughtTokens: 0 });

  // 3. Claude SSE
  const cReq = buildTranslationRequest({ text: 'Hi', provider: 'claude', stream: true });
  assert.equal(cReq.body.stream, true);
  const cDeltas = [];
  const cRes = await consumeTranslationStream('claude', makeSseResponse([
    'event: message_start\ndata: {"type":"message_start","message":{"usage":{"input_tokens":20}}}\n\n',
    'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"謝謝"}}\n\n',
    'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"收看"}}\n\n',
    'event: message_delta\ndata: {"type":"message_delta","usage":{"output_tokens":8}}\n\n',
  ]), (partial) => cDeltas.push(partial));
  assert.deepEqual(cDeltas, ['謝謝', '謝謝收看']);
  assert.equal(cRes.text, '謝謝收看');
  assert.deepEqual(cRes.usage, { inputTokens: 20, outputTokens: 8, thoughtTokens: 0 });
});

test('草稿搶跑節流器：具停頓標點或字數達標且間隔足夠時觸發預覽翻譯，否則防抖省額度', async () => {
  const { createInterimSpeculator } = await import('../shared/translator-core.js');
  let now = 1000;
  const spec = createInterimSpeculator({ nowFn: () => now, minIntervalMs: 500, minChars: 14 });

  // 太短不觸發
  assert.equal(spec.shouldSpeculate('Hello'), false);
  // 含句中停頓標點且夠長 -> 立刻觸發
  assert.equal(spec.shouldSpeculate('Hello everyone,'), true);
  spec.markTriggered('Hello everyone,');
  // 間隔不足 500ms -> 不重複觸發
  now += 200;
  assert.equal(spec.shouldSpeculate('Hello everyone, welcome to the'), false);
  // 超過 500ms 且增長 >= 4 字元 -> 再次觸發
  now += 400;
  assert.equal(spec.shouldSpeculate('Hello everyone, welcome to the livestream'), true);
  spec.reset();
  assert.equal(spec.shouldSpeculate('Hello everyone,'), true);
});
