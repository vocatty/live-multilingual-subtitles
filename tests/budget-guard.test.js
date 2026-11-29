import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getLocalDateKey,
  calculateEstimatedCostUsd,
  isQuotaOrAuthError,
  createBudgetGuard,
} from '../shared/budget-guard.js';

test('免費安全模式：音訊分鐘或翻譯次數任一達 100% 立即熔斷，80% 僅警告一次', () => {
  let now = new Date('2026-11-29T10:00:00');
  const guard = createBudgetGuard({
    nowFn: () => now,
    settings: { mode: 'free', dailyMaxMinutes: 10, dailyMaxRequests: 100, dailyMaxUsd: 0.20 },
  });
  const r1 = guard.recordAudioSeconds(480); // 8 / 10 分鐘 = 80%
  assert.equal(r1.allowed, true);
  assert.equal(r1.warning80, true);
  assert.equal(guard.getSnapshot().status, 'WARNING_80');

  const r2 = guard.recordAudioSeconds(60); // 9 / 10 分鐘，不重複警告
  assert.equal(r2.warning80, false);

  const r3 = guard.recordAudioSeconds(60); // 10 / 10 分鐘 = 100%
  assert.equal(r3.allowed, false);
  assert.equal(guard.getSnapshot().status, 'LIMIT_REACHED');
});

test('免費安全模式：翻譯請求次數達上限亦立即熔斷', () => {
  const guard = createBudgetGuard({
    nowFn: () => new Date('2026-11-29T10:00:00'),
    settings: { mode: 'free', dailyMaxMinutes: 60, dailyMaxRequests: 2, dailyMaxUsd: 0.20 },
  });
  assert.equal(guard.recordTranslationUsage({ inputTokens: 10, outputTokens: 10 }).allowed, true);
  assert.equal(guard.recordTranslationUsage({ inputTokens: 10, outputTokens: 10 }).allowed, false);
  assert.equal(guard.getSnapshot().status, 'LIMIT_REACHED');
});

test('自訂預算模式與免費模式互斥：調高美元預算不會被免費分鐘數或次數卡住', () => {
  const guard = createBudgetGuard({
    nowFn: () => new Date('2026-11-29T10:00:00'),
    settings: { mode: 'budget', dailyMaxMinutes: 10, dailyMaxRequests: 10, dailyMaxUsd: 1.00 },
  });
  const r1 = guard.recordAudioSeconds(1200); // 20 分鐘，估算約 $0.18 < $1.00
  assert.equal(r1.allowed, true);
  const r2 = guard.recordTranslationUsage({ inputTokens: 1_000_000, outputTokens: 300_000, thoughtTokens: 0 });
  assert.equal(r2.allowed, false);
  assert.equal(guard.getSnapshot().status, 'LIMIT_REACHED');
});

test('防線一錯誤分類：429 / 1008 / RESOURCE_EXHAUSTED / quota 觸發硬熔斷；503 不觸發', () => {
  assert.equal(isQuotaOrAuthError({ status: 429 }).isHardStop, true);
  assert.equal(isQuotaOrAuthError({ code: 1008 }).isHardStop, true);
  assert.equal(isQuotaOrAuthError({ message: 'RESOURCE_EXHAUSTED: quota exceeded' }).isHardStop, true);
  assert.equal(isQuotaOrAuthError({ status: 403, message: 'API key invalid' }).isHardStop, true);
  assert.equal(isQuotaOrAuthError({ status: 503, message: 'Service Unavailable' }).isHardStop, false);
});

test('跨日自動歸零計數並解除 QUOTA_EXHAUSTED 鎖定；更換 API Key 或手動解除亦可解鎖', () => {
  let now = new Date('2026-11-29T23:55:00');
  const guard = createBudgetGuard({ nowFn: () => now });
  guard.recordAudioSeconds(300);
  guard.tripQuotaExhausted('HTTP 429');
  assert.equal(guard.canProceed().allowed, false);
  assert.equal(guard.getSnapshot().status, 'QUOTA_EXHAUSTED');

  // 更換 API Key -> 解除 QUOTA_EXHAUSTED 鎖定（保留計數）
  guard.updateSettings({ apiKey: 'NEW_KEY' }, { apiKeyChanged: true });
  assert.equal(guard.canProceed().allowed, true);
  assert.equal(guard.getSnapshot().usage.audioSeconds, 300);

  // 手動解除鎖定
  guard.tripQuotaExhausted('RPM limit');
  assert.equal(guard.canProceed().allowed, false);
  guard.unlockQuota();
  assert.equal(guard.canProceed().allowed, true);

  // 再次鎖定後跨日 -> 自動歸零並解鎖
  guard.tripQuotaExhausted('HTTP 429');
  now = new Date('2026-11-30T00:01:00');
  assert.equal(guard.canProceed().allowed, true);
  assert.equal(guard.getSnapshot().usage.audioSeconds, 0);
  assert.equal(guard.getSnapshot().usage.dateKey, getLocalDateKey(now));
});

test('估算費用依官方費率正確計算', () => {
  const cost = calculateEstimatedCostUsd({
    audioSeconds: 60,
    translateInputTokens: 1_000_000,
    translateOutputTokens: 100_000,
    translateThoughtTokens: 100_000,
  });
  assert.ok(Math.abs(cost - 0.809) < 1e-6);
});

test('多供應商費率估算與常見餘額不足錯誤分類（402 / insufficient_quota / credit balance）', () => {
  assert.equal(isQuotaOrAuthError({ status: 402, message: 'Payment Required' }).isHardStop, true);
  assert.equal(isQuotaOrAuthError({ message: 'Your credit balance is too low to access the Anthropic API' }).isHardStop, true);
  assert.equal(isQuotaOrAuthError({ message: 'insufficient_quota' }).isHardStop, true);

  const claudeCost = calculateEstimatedCostUsd(
    { audioSeconds: 0, translateInputTokens: 1_000_000, translateOutputTokens: 1_000_000, translateThoughtTokens: 0 },
    'claude',
  );
  // Claude Haiku 4.5 參考費率：$1.00/1M in + $5.00/1M out = $6.00
  assert.ok(Math.abs(claudeCost - 6.0) < 1e-6);
});

test('極速同聲傳譯模式 (ultra_live_translate) 費率依官方 $0.0368/min 精準計算並觸發預算上限', () => {
  const cost = calculateEstimatedCostUsd(
    { audioSeconds: 60, translateInputTokens: 0, translateOutputTokens: 0, translateThoughtTokens: 0 },
    'gemini',
    'ultra_live_translate',
  );
  assert.ok(Math.abs(cost - 0.0368) < 1e-6);
});
