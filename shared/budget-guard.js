import { DEFAULT_SETTINGS, PRICING, TRANSLATOR_PROVIDERS } from './constants.js';
import { validateCustomEndpointUrl } from './network-policy.js';

export function getLocalDateKey(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createEmptyUsage(dateKey) {
  return {
    dateKey,
    audioSeconds: 0,
    translateRequests: 0,
    translateInputTokens: 0,
    translateOutputTokens: 0,
    translateThoughtTokens: 0,
    quotaExhausted: false,
    quotaReason: null,
    warned80: false,
  };
}

export function calculateEstimatedCostUsd(
  usage,
  provider = 'gemini',
  latencyMode = 'low_latency',
  costOptions = {},
) {
  const isLocalStt = Boolean(costOptions.isLocalStt);
  const isLocalTranslator = Boolean(costOptions.isLocalTranslator);

  const rates = TRANSLATOR_PROVIDERS[provider] || TRANSLATOR_PROVIDERS.gemini;
  const audioRatePerMin = isLocalStt
    ? 0
    : (latencyMode === 'ultra_live_translate'
      ? PRICING.LIVE_TRANSLATE_PER_MIN_USD
      : PRICING.TRANSCRIBE_PER_MIN_USD);

  const audioCost = ((usage.audioSeconds || 0) / 60) * audioRatePerMin;
  const inputCost = isLocalTranslator
    ? 0
    : (((usage.translateInputTokens || 0) / 1_000_000) * rates.inputPer1MUsd);
  const outputTokens = (usage.translateOutputTokens || 0) + (usage.translateThoughtTokens || 0);
  const outputCost = isLocalTranslator
    ? 0
    : ((outputTokens / 1_000_000) * rates.outputPer1MUsd);
  return audioCost + inputCost + outputCost;
}

const QUOTA_OR_AUTH_PATTERN = /(resource_exhausted|insufficient_quota|credit\s+balance|quota|rate[_\s]*limit|billing|exceeded|invalid[_\s]*api[_\s]*key|api\s*key|unauthorized|authentication_error|permission_denied)/i;

export function isQuotaOrAuthError(err = {}) {
  const status = Number(err.status);
  const code = Number(err.code);
  const message = String(err.message || err.reason || '');

  if (status === 429) {
    return { isHardStop: true, reason: 'API 回傳 HTTP 429（配額已用盡或超過速率限制）' };
  }
  if (status === 402) {
    return { isHardStop: true, reason: 'API 帳戶餘額不足（HTTP 402），已自動停止翻譯' };
  }
  if (status === 401 || status === 403) {
    return { isHardStop: true, reason: `API 金鑰驗證失敗（HTTP ${status}）` };
  }
  if (code === 1008) {
    return { isHardStop: true, reason: 'WebSocket 政策／配額拒絕（Code 1008）' };
  }
  if (QUOTA_OR_AUTH_PATTERN.test(message)) {
    return { isHardStop: true, reason: `API 配額或計費受限：${message.slice(0, 120)}` };
  }
  return { isHardStop: false, reason: message };
}

export function createBudgetGuard(options = {}) {
  const nowFn = options.nowFn || (() => new Date());
  let settings = { ...DEFAULT_SETTINGS, ...(options.settings || {}) };
  let usage = options.initialUsage
    ? { ...createEmptyUsage(getLocalDateKey(nowFn())), ...options.initialUsage }
    : createEmptyUsage(getLocalDateKey(nowFn()));

  function ensureCurrentDay() {
    const today = getLocalDateKey(nowFn());
    if (usage.dateKey !== today) {
      usage = createEmptyUsage(today);
    }
  }

  function getCostOptions() {
    const isLocalStt = settings.sttProvider === 'openai_compatible'
      && Boolean(validateCustomEndpointUrl(settings.sttBaseUrl).isPrivateOrLocal);
    const isLocalTranslator = settings.translatorProvider === 'openai_compatible'
      && Boolean(validateCustomEndpointUrl(settings.translatorBaseUrl).isPrivateOrLocal);
    return { isLocalStt, isLocalTranslator };
  }

  function computeUsageRatio() {
    if (settings.mode === 'budget') {
      const maxUsd = Number(settings.dailyMaxUsd);
      if (!Number.isFinite(maxUsd) || maxUsd <= 0) return 1;
      const effectiveLatency = (settings.displayMode === 'source_only' || settings.sttProvider === 'openai_compatible')
        ? 'standard'
        : settings.latencyMode;
      return calculateEstimatedCostUsd(usage, settings.translatorProvider, effectiveLatency, getCostOptions()) / maxUsd;
    }

    const maxMin = Number(settings.dailyMaxMinutes);
    const maxReq = Number(settings.dailyMaxRequests);
    const minRatio = !Number.isFinite(maxMin) || maxMin <= 0 ? 1 : (usage.audioSeconds / 60) / maxMin;
    const reqRatio = !Number.isFinite(maxReq) || maxReq <= 0 ? 1 : usage.translateRequests / maxReq;
    return Math.max(minRatio, reqRatio);
  }

  function evaluate() {
    ensureCurrentDay();
    const usageRatio = computeUsageRatio();

    if (usage.quotaExhausted) {
      return {
        allowed: false,
        reason: usage.quotaReason || '已達 API 額度上限，已自動停止翻譯以避免額外費用',
        usageRatio,
        warning80: false,
      };
    }

    if (usageRatio >= 1) {
      const reason = settings.mode === 'budget'
        ? `已達今日估算預算上限（$${Number(settings.dailyMaxUsd).toFixed(2)} USD），已自動停止翻譯`
        : '已達今日免費安全模式上限，已自動停止翻譯以避免額外費用';
      return {
        allowed: false,
        reason,
        usageRatio,
        warning80: false,
      };
    }

    let warning80 = false;
    if (usageRatio >= 0.8 && !usage.warned80) {
      usage.warned80 = true;
      warning80 = true;
    }

    return { allowed: true, reason: null, usageRatio, warning80 };
  }

  return {
    updateSettings(nextSettings = {}, updateOpts = {}) {
      ensureCurrentDay();
      const prevKey = settings.apiKey;
      const prevTransKey = settings.translatorApiKey;
      const prevProvider = settings.translatorProvider;
      settings = { ...settings, ...nextSettings };
      const keyChanged = updateOpts.apiKeyChanged ?? (
        (typeof nextSettings.apiKey === 'string' && nextSettings.apiKey !== prevKey) ||
        (typeof nextSettings.translatorApiKey === 'string' && nextSettings.translatorApiKey !== prevTransKey) ||
        (typeof nextSettings.translatorProvider === 'string' && nextSettings.translatorProvider !== prevProvider)
      );
      if (keyChanged && usage.quotaExhausted) {
        usage.quotaExhausted = false;
        usage.quotaReason = null;
      }
      if (computeUsageRatio() < 0.8) {
        usage.warned80 = false;
      }
    },

    canProceed() {
      return evaluate();
    },

    recordAudioSeconds(seconds) {
      ensureCurrentDay();
      if (Number.isFinite(seconds) && seconds > 0) {
        usage.audioSeconds += seconds;
      }
      return evaluate();
    },

    recordTranslationUsage(tokenUsage = {}) {
      ensureCurrentDay();
      usage.translateRequests += 1;
      usage.translateInputTokens += Math.max(0, Number(tokenUsage.inputTokens) || 0);
      usage.translateOutputTokens += Math.max(0, Number(tokenUsage.outputTokens) || 0);
      usage.translateThoughtTokens += Math.max(0, Number(tokenUsage.thoughtTokens) || 0);
      return evaluate();
    },

    tripQuotaExhausted(reason) {
      ensureCurrentDay();
      usage.quotaExhausted = true;
      usage.quotaReason = reason || '已達 API 額度上限，已自動停止翻譯以避免額外費用';
      return { ...usage };
    },

    unlockQuota() {
      ensureCurrentDay();
      usage.quotaExhausted = false;
      usage.quotaReason = null;
      return { ...usage };
    },

    resetDailyUsage() {
      usage = createEmptyUsage(getLocalDateKey(nowFn()));
      return { ...usage };
    },

    getSnapshot() {
      ensureCurrentDay();
      const usageRatio = computeUsageRatio();
      const effectiveLatency = (settings.displayMode === 'source_only' || settings.sttProvider === 'openai_compatible')
        ? 'standard'
        : settings.latencyMode;
      const estimatedCostUsd = calculateEstimatedCostUsd(
        usage,
        settings.translatorProvider,
        effectiveLatency,
        getCostOptions(),
      );
      let status = 'OK';
      if (usage.quotaExhausted) status = 'QUOTA_EXHAUSTED';
      else if (usageRatio >= 1) status = 'LIMIT_REACHED';
      else if (usageRatio >= 0.8) status = 'WARNING_80';

      return {
        usage: { ...usage },
        settings: { ...settings },
        usageRatio,
        estimatedCostUsd,
        status,
      };
    },
  };
}
