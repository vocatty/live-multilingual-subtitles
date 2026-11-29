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
