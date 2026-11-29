// Auto-generated unminified classic content script bundle for Firefox AMO & Chrome Web Store.
// Source modules: shared/browser-api.js, shared/constants.js, shared/i18n.js, shared/pcm-vad.js, content/audio-capture.js, content/subtitle-overlay.js, content/index.js
(function () {
  'use strict';

  // ===== shared/browser-api.js =====
function getExtensionApi(root = globalThis) {
  if (!root) return null;
  if (root.browser?.runtime) return root.browser;
  if (root.chrome?.runtime) return root.chrome;
  return null;
}

const extApi = getExtensionApi(globalThis);

  // ===== shared/constants.js =====
const MODELS = Object.freeze({
  TRANSCRIBE_LIVE: 'gemini-3.5-transcribe-live',
  LIVE_TRANSLATE: 'gemini-3.5-live-translate-preview',
  TRANSLATE_TEXT: 'gemini-3.5-flash-lite',
});

const ENDPOINTS = Object.freeze({
  LIVE_WS_BASE:
    'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent',
  INTERACTIONS_URL: 'https://generativelanguage.googleapis.com/v1beta/interactions',
  API_REVISION: '2026-05-20',
  OPENAI_CHAT_URL: 'https://api.openai.com/v1/chat/completions',
  ANTHROPIC_MESSAGES_URL: 'https://api.anthropic.com/v1/messages',
  ANTHROPIC_VERSION: '2023-06-01',
});

const TRANSLATOR_PROVIDERS = Object.freeze({
  gemini: Object.freeze({
    id: 'gemini',
    label: 'Google Gemini',
    defaultModel: 'gemini-3.5-flash-lite',
    suggestedModels: ['gemini-3.5-flash-lite', 'gemini-3.6-flash'],
    inputPer1MUsd: 0.30,
    outputPer1MUsd: 2.50,
  }),
  openai: Object.freeze({
    id: 'openai',
    label: 'OpenAI (ChatGPT)',
    defaultModel: 'gpt-4o-mini',
    suggestedModels: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-5-mini'],
    inputPer1MUsd: 0.15,
    outputPer1MUsd: 0.60,
  }),
  claude: Object.freeze({
    id: 'claude',
    label: 'Anthropic (Claude)',
    defaultModel: 'claude-haiku-4-5',
    suggestedModels: ['claude-haiku-4-5', 'claude-sonnet-4-5'],
    inputPer1MUsd: 1.00,
    outputPer1MUsd: 5.00,
  }),
  openai_compatible: Object.freeze({
    id: 'openai_compatible',
    label: 'OpenAI 相容自訂端點（DeepSeek / Groq / OpenRouter / Ollama）',
    defaultModel: 'deepseek-chat',
    suggestedModels: ['deepseek-chat', 'llama-3.3-70b-versatile', 'qwen2.5:7b'],
    inputPer1MUsd: 0.30,
    outputPer1MUsd: 1.20,
  }),
});

const TARGET_LANGUAGES = Object.freeze([
  { code: 'zh-Hant', label: '繁體中文（台灣）' },
  { code: 'zh-Hans', label: '簡體中文' },
  { code: 'en', label: '英文 (English)' },
  { code: 'ja', label: '日文 (日本語)' },
  { code: 'ko', label: '韓文 (한국어)' },
  { code: 'es', label: '西班牙文 (Español)' },
  { code: 'fr', label: '法文 (Français)' },
  { code: 'de', label: '德文 (Deutsch)' },
  { code: 'th', label: '泰文 (ไทย)' },
  { code: 'vi', label: '越南文 (Tiếng Việt)' },
  { code: 'custom', label: '自訂語言…' },
]);

const AUDIO_CONFIG = Object.freeze({
  TARGET_SAMPLE_RATE: 16000,
  CHUNK_MS: 100,
  SAMPLES_PER_CHUNK: 1600,
  SILENCE_END_MS: 800,
  LOW_LATENCY_SILENCE_END_MS: 400,
  SILENCE_PAUSE_MS: 2000,
  RING_BUFFER_MS: 2000,
  RMS_THRESHOLD: 0.008,
});

const PRICING = Object.freeze({
  TRANSCRIBE_PER_MIN_USD: 0.009,
  LIVE_TRANSLATE_PER_MIN_USD: 0.0368,
  TRANSLATE_INPUT_PER_1M_USD: 0.30,
  TRANSLATE_OUTPUT_PER_1M_USD: 2.50,
});

const DEFAULT_SETTINGS = Object.freeze({
  uiLanguage: 'auto', // 'auto' | 'zh-Hant' | 'zh-Hans' | 'en' | 'ja' | 'ko'
  sttProvider: 'gemini', // 'gemini' | 'openai_compatible'
  apiKey: '', // Gemini API Key（用於語音轉錄；翻譯供應商為 gemini 時自動共用）
  sttBaseUrl: '', // 本機／區網／相容 Whisper Base URL（例如 http://localhost:8000/v1）
  sttApiKey: '', // 本機 Whisper 可留空
  sttModel: '', // 例如 Systran/faster-whisper-small 或 whisper-1
  latencyMode: 'low_latency', // 'low_latency' | 'standard' | 'ultra_live_translate'
  translatorProvider: 'gemini', // 'gemini' | 'openai' | 'claude' | 'openai_compatible'
  translatorApiKey: '',
  translatorModel: '',
  translatorBaseUrl: '',
  targetLanguage: 'zh-Hant',
  customTargetLanguage: '',
  displayMode: 'bilingual', // 'bilingual' | 'translated_only'
  mode: 'free', // 'free' | 'budget'
  dailyMaxMinutes: 60,
  dailyMaxRequests: 800,
  dailyMaxUsd: 0.20,
  fontSize: 'medium', // 'small' | 'medium' | 'large'
  opacity: 0.8,
});

const STORAGE_KEYS = Object.freeze({
  SETTINGS: 'lbs_settings_v1',
  USAGE: 'lbs_usage_v1',
});

const MSG = Object.freeze({
  PORT_NAME: 'lbs-live-session',
  AUDIO_CHUNK: 'AUDIO_CHUNK',
  AUDIO_STREAM_END: 'AUDIO_STREAM_END',
  CLIENT_PAUSED: 'CLIENT_PAUSED',
  CLIENT_RESUMED: 'CLIENT_RESUMED',
  KEEPALIVE: 'KEEPALIVE',
  START_SESSION: 'START_SESSION',
  STOP_SESSION: 'STOP_SESSION',
  SUBTITLE_INTERIM: 'SUBTITLE_INTERIM',
  SUBTITLE_INTERIM_TRANSLATED: 'SUBTITLE_INTERIM_TRANSLATED',
  SUBTITLE_FINAL: 'SUBTITLE_FINAL',
  SUBTITLE_TRANSLATED: 'SUBTITLE_TRANSLATED',
  STATUS_UPDATE: 'STATUS_UPDATE',
  BUDGET_WARNING: 'BUDGET_WARNING',
  QUOTA_STOPPED: 'QUOTA_STOPPED',
  APPEARANCE_UPDATE: 'APPEARANCE_UPDATE',
  TEST_API_KEY: 'TEST_API_KEY',
  TEST_STT: 'TEST_STT',
  TEST_TRANSLATOR: 'TEST_TRANSLATOR',
  GET_STATE: 'GET_STATE',
  SAVE_SETTINGS: 'SAVE_SETTINGS',
  RESET_USAGE: 'RESET_USAGE',
  UNLOCK_QUOTA: 'UNLOCK_QUOTA',
});

  // ===== shared/i18n.js =====
const SUPPORTED_UI_LANGUAGES = Object.freeze(['zh-Hant', 'zh-Hans', 'en', 'ja', 'ko']);

const UI_LANGUAGE_OPTIONS = Object.freeze([
  { code: 'auto', labelKey: 'uiLangAuto' },
  { code: 'zh-Hant', label: '繁體中文' },
  { code: 'zh-Hans', label: '简体中文' },
  { code: 'en', label: 'English' },
  { code: 'ja', label: '日本語' },
  { code: 'ko', label: '한국어' },
]);

const UI_MESSAGES = Object.freeze({
  'zh-Hant': Object.freeze({
    appTitle: '直播即時翻譯字幕',
    uiLangAuto: '系統語言（自動）',
    uiLanguageLabel: '介面語言',
    badgeReady: '就緒',
    badgeConnecting: '連線中',
    badgeActive: '翻譯中',
    badgeWarn80: '額度逾 80%',
    badgeStoppedLimit: '已達上限停機',
    btnStart: '▶ 開始使用',
    btnStop: '■ 停止使用',
    btnNeedYouTube: '請先切換至 YouTube 分頁',
    labelDailyUsage: '今日用量',
    usageFreeSummary: '{mins} / {maxMin} 分｜{reqs} / {maxReq} 次',
    usageBudgetSummary: '${cost} / ${maxUsd} USD ({pct}%)',
    costEstimate: '估算費用：約 ${cost} USD（僅供參考）',
    btnResetUsage: '重設今日計數',
    btnResetUsageConfirm: '再次點擊確認重設',
    btnUnlockQuota: '解除配額鎖定',
    btnUnlockQuotaConfirm: '再次點擊確認解鎖',
    secLangAndDisplay: '語言與字幕顯示',
    labelTargetLanguage: '翻譯目標語言',
    labelDisplayMode: '字幕模式',
    optBilingual: '雙語字幕（原文＋譯文）',
    optTranslatedOnly: '僅顯示翻譯字幕',
    optSourceOnly: '僅即時原文字幕（不翻譯）',
    labelLatencyMode: '延遲與翻譯引擎模式',
    optLatencyLow: '低延遲模式（草稿搶跑＋串流，支援全部模型）',
    optLatencyStandard: '省額度標準模式（僅翻定稿＋串流）',
    optLatencyUltra: '極速同聲傳譯（Gemini Live Translate，~1 秒，費率約 4 倍）',
    hintUltraLive: '極速模式由 Gemini Live Translate 單線直譯，不需額外文字翻譯模型；若選自訂語言將自動改用低延遲模式。',
    labelCustomTargetLang: '自訂目標語言名稱',
    phCustomTargetLang: '例如：粵語、印尼文、義大利文',
    labelFontSize: '字體大小',
    optSmall: '小',
    optMedium: '中',
    optLarge: '大',
    labelOpacity: '背景不透明度（{pct}%）',
    secApiAndModel: 'API 與翻譯模型設定',
    labelSpeechKey: '① 語音辨識 Key（Gemini Live Transcribe）',
    labelSttProvider: '① 語音辨識引擎',
    optSttGemini: 'Google Gemini Live Transcribe（雲端串流，預設）',
    optSttLocal: '本機／區網／相容 Whisper（/audio/transcriptions）',
    labelSttBaseUrl: '語音辨識 Base URL（支援本機與區網 IP）',
    labelSttKey: '語音辨識 API Key（本機 Whisper 可留空）',
    labelSttModel: '語音模型名稱（留空預設 whisper-1）',
    btnTestStt: '測試語音',
    msgTestingStt: '正在測試語音辨識端點…',
    bgNeedSttBaseUrl: '請先填入語音辨識 Base URL（例如 http://localhost:8000/v1 或區網 IP）',
    bgSttTestOk: '語音辨識端點連線驗證成功',
    phGeminiKey: '貼上你的 Gemini API Key',
    btnTest: '測試',
    labelProvider: '② 文字翻譯供應商',
    optProviderGemini: 'Google Gemini（預設，可共用上方 Key）',
    optProviderOpenai: 'OpenAI（ChatGPT）',
    optProviderClaude: 'Anthropic（Claude）',
    optProviderCustom: 'OpenAI 相容自訂端點（DeepSeek / Groq / OpenRouter / Ollama）',
    labelBaseUrl: '自訂端點 Base URL',
    labelTranslatorKeyGemini: '翻譯 API Key（留空即共用上方 Gemini Key）',
    phTranslatorKeyGemini: '留空則共用上方 Gemini Key',
    labelTranslatorKeyOpenai: 'OpenAI (ChatGPT) API Key',
    labelTranslatorKeyClaude: 'Anthropic (Claude) API Key',
    labelTranslatorKeyCustom: '自訂端點 API Key（本機 Ollama 可留空）',
    phTranslatorKeyCustom: '輸入端點 API Key（免金鑰服務可留空）',
    btnTestTranslator: '測試翻譯',
    labelModelName: '翻譯模型名稱（留空使用建議預設）',
    phModelDefault: '預設：{model}（可自填模型名）',
    hintFreeKey: '建議使用 Google AI Studio 未綁定信用卡（Free Tier）的 Gemini Key 搭配免費安全模式，額度用完立即停機零帳單風險。',
    secBudget: '額度保護設定',
    modeFree: '免費安全模式',
    modeBudget: '自訂預算模式',
    labelMaxMinutes: '每日音訊上限（分鐘）',
    labelMaxRequests: '每日翻譯請求上限（次）',
    labelMaxUsd: '每日估算費用上限（USD）',
    btnSaveAll: '儲存全部設定',
    msgSaved: '全部設定已儲存（外觀與語言已即時套用）',
    msgSaveFailed: '儲存失敗',
    msgTestingSpeech: '正在測試 Gemini 語音金鑰連線…',
    msgTestingTranslator: '正在測試翻譯模型連線…',
    msgTestSuccess: '連線測試成功',
    msgTestFailed: '連線測試失敗',
    msgStarted: '已啟動翻譯，字幕將顯示於 YouTube 播放器內',
    msgStopped: '已停止翻譯',
    msgResetDone: '已重設今日本地用量計數',
    msgUnlocked: '已解除配額鎖定',
    msgReadStateFailed: '讀取狀態失敗：{err}',
    msgInvalidCustomUrl: '自訂端點 Base URL 格式不正確',
    msgHttpsOrLocalOnly: '明文 HTTP 僅限本機（localhost / 127.0.0.1）或私有區網 IP（192.168.x.x / 10.x.x.x / .local），公網請用 HTTPS',
    msgPermissionRequired: '需要授予連線權限（{origin}）才能呼叫自訂翻譯端點',
    overlayDragTitle: '上下拖曳調整字幕高度',
    overlayTranslating: '翻譯中…',
    overlayListening: '（辨識中…）',
    overlayStartedBanner: '已啟動即時翻譯字幕（自動偵測語言）',
    overlayNoVideo: '目前頁面找不到播放中的 YouTube 影片',
    overlayCaptureFailed: '音訊擷取失敗：{err}',
    overlayNavStopped: '已切換影片，自動停止翻譯以節省額度',
    bgNeedGeminiKey: '請先填入 Gemini API Key（用於即時語音辨識）',
    bgNeedProviderKey: '請先填入 {provider} 翻譯 API Key',
    bgNeedBaseUrl: '請先填入自訂端點 Base URL（例如 https://api.deepseek.com/v1）',
    bgNeedYouTubeTab: '請先開啟 YouTube 直播或影片分頁，並重新整理後再試',
    bgTakenOver: '已在其他分頁啟動翻譯',
    bgWarn80: '今日額度已達 80%，接近上限後將自動停止翻譯。',
    bgQuotaStoppedDefault: '已達 API 額度上限，已自動停止翻譯以避免額外費用',
    bgGeminiTestOk: 'Gemini 語音金鑰驗證成功，可正常連線',
    bgTranslatorTestOk: '翻譯模型驗證成功（{model} → {sample}）',
    bgNetworkFailed: '網路連線失敗：{err}',
    donateLink: '♥ 支持開源開發（Ko-fi，非台灣地區適用）',
  }),

  'zh-Hans': Object.freeze({
    appTitle: '直播实时翻译字幕',
    uiLangAuto: '系统语言（自动）',
    uiLanguageLabel: '界面语言',
    badgeReady: '就绪',
    badgeConnecting: '连接中',
    badgeActive: '翻译中',
    badgeWarn80: '额度超 80%',
    badgeStoppedLimit: '已达上限停机',
    btnStart: '▶ 开始使用',
    btnStop: '■ 停止使用',
    btnNeedYouTube: '请先切换至 YouTube 标签页',
    labelDailyUsage: '今日用量',
    usageFreeSummary: '{mins} / {maxMin} 分｜{reqs} / {maxReq} 次',
    usageBudgetSummary: '${cost} / ${maxUsd} USD ({pct}%)',
    costEstimate: '估算费用：约 ${cost} USD（仅供参考）',
    btnResetUsage: '重置今日计数',
    btnResetUsageConfirm: '再次点击确认重置',
    btnUnlockQuota: '解除配额锁定',
    btnUnlockQuotaConfirm: '再次点击确认解锁',
    secLangAndDisplay: '语言与字幕显示',
    labelTargetLanguage: '翻译目标语言',
    labelDisplayMode: '字幕模式',
    optBilingual: '双语字幕（原文＋译文）',
    optTranslatedOnly: '仅显示翻译字幕',
    optSourceOnly: '仅实时原文字幕（不翻译）',
    labelLatencyMode: '延迟与翻译引擎模式',
    optLatencyLow: '低延迟模式（草稿抢跑＋流式输出，支持全部模型）',
    optLatencyStandard: '省额度标准模式（仅翻定稿＋流式输出）',
    optLatencyUltra: '极速同声传译（Gemini Live Translate，~1 秒，费率约 4 倍）',
    hintUltraLive: '极速模式由 Gemini Live Translate 单线直译，无需额外文本翻译模型；选择自定义语言时将自动改用低延迟模式。',
    labelCustomTargetLang: '自定义目标语言名称',
    phCustomTargetLang: '例如：粤语、印尼语、意大利语',
    labelFontSize: '字体大小',
    optSmall: '小',
    optMedium: '中',
    optLarge: '大',
    labelOpacity: '背景不透明度（{pct}%）',
    secApiAndModel: 'API 与翻译模型设置',
    labelSpeechKey: '① 语音识别 Key（Gemini Live Transcribe）',
    labelSttProvider: '① 语音识别引擎',
    optSttGemini: 'Google Gemini Live Transcribe（云端流式，默认）',
    optSttLocal: '本机／局域网／兼容 Whisper（/audio/transcriptions）',
    labelSttBaseUrl: '语音识别 Base URL（支持本机与局域网 IP）',
    labelSttKey: '语音识别 API Key（本机 Whisper 可留空）',
    labelSttModel: '语音模型名称（留空默认 whisper-1）',
    btnTestStt: '测试语音',
    msgTestingStt: '正在测试语音识别端点…',
    bgNeedSttBaseUrl: '请先填写语音识别 Base URL（例如 http://localhost:8000/v1 或局域网 IP）',
    bgSttTestOk: '语音识别端点连接验证成功',
    phGeminiKey: '粘贴你的 Gemini API Key',
    btnTest: '测试',
    labelProvider: '② 文本翻译供应商',
    optProviderGemini: 'Google Gemini（默认，可共用上方 Key）',
    optProviderOpenai: 'OpenAI（ChatGPT）',
    optProviderClaude: 'Anthropic（Claude）',
    optProviderCustom: 'OpenAI 兼容自定义端点（DeepSeek / Groq / OpenRouter / Ollama）',
    labelBaseUrl: '自定义端点 Base URL',
    labelTranslatorKeyGemini: '翻译 API Key（留空即共用上方 Gemini Key）',
    phTranslatorKeyGemini: '留空则共用上方 Gemini Key',
    labelTranslatorKeyOpenai: 'OpenAI (ChatGPT) API Key',
    labelTranslatorKeyClaude: 'Anthropic (Claude) API Key',
    labelTranslatorKeyCustom: '自定义端点 API Key（本地 Ollama 可留空）',
    phTranslatorKeyCustom: '输入端点 API Key（免密钥服务可留空）',
    btnTestTranslator: '测试翻译',
    labelModelName: '翻译模型名称（留空使用建议默认）',
    phModelDefault: '默认：{model}（可自填模型名）',
    hintFreeKey: '建议使用 Google AI Studio 未绑定信用卡（Free Tier）的 Gemini Key 搭配免费安全模式，额度用尽立即停机零账单风险。',
    secBudget: '额度保护设置',
    modeFree: '免费安全模式',
    modeBudget: '自定义预算模式',
    labelMaxMinutes: '每日音频上限（分钟）',
    labelMaxRequests: '每日翻译请求上限（次）',
    labelMaxUsd: '每日估算费用上限（USD）',
    btnSaveAll: '保存全部设置',
    msgSaved: '全部设置已保存（外观与语言已即时生效）',
    msgSaveFailed: '保存失败',
    msgTestingSpeech: '正在测试 Gemini 语音密钥连接…',
    msgTestingTranslator: '正在测试翻译模型连接…',
    msgTestSuccess: '连接测试成功',
    msgTestFailed: '连接测试失败',
    msgStarted: '已启动翻译，字幕将显示在 YouTube 播放器内',
    msgStopped: '已停止翻译',
    msgResetDone: '已重置今日本地用量计数',
    msgUnlocked: '已解除配额锁定',
    msgReadStateFailed: '读取状态失败：{err}',
    msgInvalidCustomUrl: '自定义端点 Base URL 格式不正确',
    msgHttpsOrLocalOnly: '明文 HTTP 仅限本机（localhost / 127.0.0.1）或私有局域网 IP（192.168.x.x / 10.x.x.x / .local），公网请用 HTTPS',
    msgPermissionRequired: '需要授予连接权限（{origin}）才能调用自定义翻译端点',
    overlayDragTitle: '上下拖动调整字幕高度',
    overlayTranslating: '翻译中…',
    overlayListening: '（识别中…）',
    overlayStartedBanner: '已启动实时翻译字幕（自动检测语言）',
    overlayNoVideo: '当前页面找不到播放中的 YouTube 视频',
    overlayCaptureFailed: '音频采集失败：{err}',
    overlayNavStopped: '已切换视频，自动停止翻译以节省额度',
    bgNeedGeminiKey: '请先填写 Gemini API Key（用于实时语音识别）',
    bgNeedProviderKey: '请先填写 {provider} 翻译 API Key',
    bgNeedBaseUrl: '请先填写自定义端点 Base URL（例如 https://api.deepseek.com/v1）',
    bgNeedYouTubeTab: '请先打开 YouTube 直播或视频标签页，并刷新后再试',
    bgTakenOver: '已在其他标签页启动翻译',
    bgWarn80: '今日额度已达 80%，接近上限后将自动停止翻译。',
    bgQuotaStoppedDefault: '已达 API 额度上限，已自动停止翻译以避免额外费用',
    bgGeminiTestOk: 'Gemini 语音密钥验证成功，可正常连接',
    bgTranslatorTestOk: '翻译模型验证成功（{model} → {sample}）',
    bgNetworkFailed: '网络连接失败：{err}',
    donateLink: '♥ 支持开源开发（Ko-fi，非台湾地区适用）',
  }),

  en: Object.freeze({
    appTitle: 'Live Multilingual Subtitles',
    uiLangAuto: 'System (Auto)',
    uiLanguageLabel: 'UI Language',
    badgeReady: 'Ready',
    badgeConnecting: 'Connecting',
    badgeActive: 'Live',
    badgeWarn80: '80%+ Quota',
    badgeStoppedLimit: 'Quota Stopped',
    btnStart: '▶ Start',
    btnStop: '■ Stop',
    btnNeedYouTube: 'Switch to a YouTube Tab First',
    labelDailyUsage: 'Today Usage',
    usageFreeSummary: '{mins} / {maxMin} min | {reqs} / {maxReq} reqs',
    usageBudgetSummary: '${cost} / ${maxUsd} USD ({pct}%)',
    costEstimate: 'Est. cost: ~${cost} USD (reference only)',
    btnResetUsage: 'Reset Daily Count',
    btnResetUsageConfirm: 'Click again to reset',
    btnUnlockQuota: 'Unlock Quota Stop',
    btnUnlockQuotaConfirm: 'Click again to unlock',
    secLangAndDisplay: 'Language & Subtitle Display',
    labelTargetLanguage: 'Target Language',
    labelDisplayMode: 'Subtitle Mode',
    optBilingual: 'Bilingual (Source + Translation)',
    optTranslatedOnly: 'Translation Only',
    optSourceOnly: 'Live Subtitles Only (No Translation)',
    labelLatencyMode: 'Latency & Engine Mode',
    optLatencyLow: 'Low Latency (Speculative Draft + Streaming, All LLMs)',
    optLatencyStandard: 'Quota Saver (Finalized Only + Streaming)',
    optLatencyUltra: 'Ultra-Fast Live Translate (Gemini Direct, ~1s, ~4x rate)',
    hintUltraLive: 'Ultra-Fast uses Gemini Live Translate directly (no extra LLM calls). Custom target languages automatically fall back to Low Latency.',
    labelCustomTargetLang: 'Custom Target Language',
    phCustomTargetLang: 'e.g. Cantonese, Indonesian, Italian',
    labelFontSize: 'Font Size',
    optSmall: 'Small',
    optMedium: 'Medium',
    optLarge: 'Large',
    labelOpacity: 'Background Opacity ({pct}%)',
    secApiAndModel: 'API & Translation Model',
    labelSpeechKey: '1. Speech-to-Text Key (Gemini Live Transcribe)',
    labelSttProvider: '1. Speech Recognition Engine',
    optSttGemini: 'Google Gemini Live Transcribe (Cloud Streaming, default)',
    optSttLocal: 'Local / LAN / OpenAI-Compatible Whisper (/audio/transcriptions)',
    labelSttBaseUrl: 'Speech Base URL (supports localhost & LAN IP)',
    labelSttKey: 'Speech API Key (optional for local Whisper)',
    labelSttModel: 'Speech Model Name (default: whisper-1)',
    btnTestStt: 'Test STT',
    msgTestingStt: 'Testing speech recognition endpoint…',
    bgNeedSttBaseUrl: 'Please enter a Speech Base URL (e.g. http://localhost:8000/v1 or LAN IP)',
    bgSttTestOk: 'Speech recognition endpoint verified successfully',
    phGeminiKey: 'Paste your Gemini API Key',
    btnTest: 'Test',
    labelProvider: '2. Translation Provider',
    optProviderGemini: 'Google Gemini (default, shares key above)',
    optProviderOpenai: 'OpenAI (ChatGPT)',
    optProviderClaude: 'Anthropic (Claude)',
    optProviderCustom: 'OpenAI-Compatible Endpoint (DeepSeek / Groq / OpenRouter / Ollama)',
    labelBaseUrl: 'Custom Endpoint Base URL',
    labelTranslatorKeyGemini: 'Translator API Key (leave blank to reuse Gemini Key)',
    phTranslatorKeyGemini: 'Leave blank to reuse Gemini Key',
    labelTranslatorKeyOpenai: 'OpenAI (ChatGPT) API Key',
    labelTranslatorKeyClaude: 'Anthropic (Claude) API Key',
    labelTranslatorKeyCustom: 'Custom Endpoint API Key (optional for local Ollama)',
    phTranslatorKeyCustom: 'Enter API Key (optional for local server)',
    btnTestTranslator: 'Test LLM',
    labelModelName: 'Model Name (leave blank for recommended default)',
    phModelDefault: 'Default: {model} (customizable)',
    hintFreeKey: 'Tip: Use an unbilled Google AI Studio Free Tier Gemini key with Free Safe Mode to prevent unexpected charges.',
    secBudget: 'Quota Protection',
    modeFree: 'Free Safe Mode',
    modeBudget: 'Custom Budget Mode',
    labelMaxMinutes: 'Daily Audio Cap (min)',
    labelMaxRequests: 'Daily Translation Cap (reqs)',
    labelMaxUsd: 'Daily Est. Cost Cap (USD)',
    btnSaveAll: 'Save Settings',
    msgSaved: 'Settings saved (UI & subtitle mode applied immediately)',
    msgSaveFailed: 'Failed to save settings',
    msgTestingSpeech: 'Testing Gemini speech key…',
    msgTestingTranslator: 'Testing translation model…',
    msgTestSuccess: 'Connection test succeeded',
    msgTestFailed: 'Connection test failed',
    msgStarted: 'Translation started — subtitles will appear on the YouTube player',
    msgStopped: 'Translation stopped',
    msgResetDone: 'Daily local usage count reset',
    msgUnlocked: 'Quota lock cleared',
    msgReadStateFailed: 'Failed to load status: {err}',
    msgInvalidCustomUrl: 'Invalid custom endpoint Base URL',
    msgHttpsOrLocalOnly: 'Plain HTTP is only allowed for localhost or private LAN IPs (192.168.x.x / 10.x.x.x / .local). Use HTTPS for public hosts.',
    msgPermissionRequired: 'Host permission ({origin}) is required to call this custom endpoint',
    overlayDragTitle: 'Drag vertically to adjust subtitle height',
    overlayTranslating: 'Translating…',
    overlayListening: ' (Listening…)',
    overlayStartedBanner: 'Live subtitle translation started (auto language detection)',
    overlayNoVideo: 'No playing YouTube video found on this page',
    overlayCaptureFailed: 'Audio capture failed: {err}',
    overlayNavStopped: 'Video changed — translation stopped automatically to save quota',
    bgNeedGeminiKey: 'Please enter a Gemini API Key (required for live speech recognition)',
    bgNeedProviderKey: 'Please enter your {provider} translation API Key',
    bgNeedBaseUrl: 'Please enter a custom Base URL (e.g. https://api.deepseek.com/v1)',
    bgNeedYouTubeTab: 'Open a YouTube livestream/video tab and refresh before starting',
    bgTakenOver: 'Translation started on another tab',
    bgWarn80: 'Daily quota reached 80%. Translation will auto-stop at 100%.',
    bgQuotaStoppedDefault: 'API quota/limit reached. Stopped automatically to avoid extra charges.',
    bgGeminiTestOk: 'Gemini speech API key verified successfully',
    bgTranslatorTestOk: 'Translation model verified ({model} → {sample})',
    bgNetworkFailed: 'Network error: {err}',
    donateLink: '♥ Support this project (Ko-fi · International / Outside Taiwan)',
  }),

  ja: Object.freeze({
    appTitle: 'ライブ多言語翻訳字幕',
    uiLangAuto: 'システム言語（自動）',
    uiLanguageLabel: 'UI言語',
    badgeReady: '待機中',
    badgeConnecting: '接続中',
    badgeActive: '翻訳中',
    badgeWarn80: '上限80%超',
    badgeStoppedLimit: '上限停止',
    btnStart: '▶ 開始',
    btnStop: '■ 停止',
    btnNeedYouTube: 'YouTubeタブを開いてください',
    labelDailyUsage: '本日の使用量',
    usageFreeSummary: '{mins} / {maxMin} 分｜{reqs} / {maxReq} 回',
    usageBudgetSummary: '${cost} / ${maxUsd} USD ({pct}%)',
    costEstimate: '推定費用：約 ${cost} USD（参考値）',
    btnResetUsage: '本日カウントをリセット',
    btnResetUsageConfirm: 'もう一度クリックで確定',
    btnUnlockQuota: '上限ロックを解除',
    btnUnlockQuotaConfirm: 'もう一度クリックで解除',
    secLangAndDisplay: '言語と字幕表示',
    labelTargetLanguage: '翻訳先の言語',
    labelDisplayMode: '字幕モード',
    optBilingual: '二言語字幕（原文＋訳文）',
    optTranslatedOnly: '翻訳字幕のみ表示',
    optSourceOnly: '原文リアルタイム字幕のみ（翻訳なし）',
    labelLatencyMode: '遅延・翻訳エンジンモード',
    optLatencyLow: '低遅延モード（途中プレビュー＋ストリーミング・全モデル対応）',
    optLatencyStandard: '節約標準モード（確定文のみ＋ストリーミング）',
    optLatencyUltra: '超高速同時通訳（Gemini Live Translate・約1秒・約4倍単価）',
    hintUltraLive: '超高速モードは Gemini Live Translate 単体で直訳します。カスタム言語選択時は自動で低遅延モードになります。',
    labelCustomTargetLang: 'カスタム翻訳先言語名',
    phCustomTargetLang: '例：広東語、インドネシア語、イタリア語',
    labelFontSize: '文字サイズ',
    optSmall: '小',
    optMedium: '中',
    optLarge: '大',
    labelOpacity: '背景の不透明度（{pct}%）',
    secApiAndModel: 'API・翻訳モデル設定',
    labelSpeechKey: '① 音声認識キー（Gemini Live Transcribe）',
    labelSttProvider: '① 音声認識エンジン',
    optSttGemini: 'Google Gemini Live Transcribe（クラウド・既定）',
    optSttLocal: 'ローカル／LAN／Whisper互換（/audio/transcriptions）',
    labelSttBaseUrl: '音声認識 Base URL（localhost・LAN IP対応）',
    labelSttKey: '音声認識 APIキー（ローカルは空欄可）',
    labelSttModel: '音声モデル名（空欄で whisper-1）',
    btnTestStt: '音声テスト',
    msgTestingStt: '音声認識エンドポイントを確認中…',
    bgNeedSttBaseUrl: '音声認識 Base URL を入力してください（例：http://localhost:8000/v1 または LAN IP）',
    bgSttTestOk: '音声認識エンドポイントの接続確認に成功しました',
    phGeminiKey: 'Gemini APIキーを貼り付け',
    btnTest: 'テスト',
    labelProvider: '② テキスト翻訳プロバイダー',
    optProviderGemini: 'Google Gemini（既定・上のキーを共用可）',
    optProviderOpenai: 'OpenAI（ChatGPT）',
    optProviderClaude: 'Anthropic（Claude）',
    optProviderCustom: 'OpenAI互換カスタム（DeepSeek / Groq / OpenRouter / Ollama）',
    labelBaseUrl: 'カスタムエンドポイント Base URL',
    labelTranslatorKeyGemini: '翻訳APIキー（空欄で上のGeminiキーを共用）',
    phTranslatorKeyGemini: '空欄で上のGeminiキーを共用',
    labelTranslatorKeyOpenai: 'OpenAI (ChatGPT) APIキー',
    labelTranslatorKeyClaude: 'Anthropic (Claude) APIキー',
    labelTranslatorKeyCustom: 'カスタムAPIキー（ローカルOllamaは空欄可）',
    phTranslatorKeyCustom: 'APIキーを入力（不要な場合は空欄）',
    btnTestTranslator: '翻訳テスト',
    labelModelName: 'モデル名（空欄で推奨デフォルト）',
    phModelDefault: '既定：{model}（変更可）',
    hintFreeKey: '課金未設定の Google AI Studio 無料枠 Gemini キー＋無料安全モードの利用を推奨します。上限到達時に自動停止します。',
    secBudget: '使用量・課金防止設定',
    modeFree: '無料安全モード',
    modeBudget: 'カスタム予算モード',
    labelMaxMinutes: '1日の音声上限（分）',
    labelMaxRequests: '1日の翻訳回数上限（回）',
    labelMaxUsd: '1日の推定予算上限（USD）',
    btnSaveAll: 'すべての設定を保存',
    msgSaved: '設定を保存しました（表示・言語を即時反映）',
    msgSaveFailed: '保存に失敗しました',
    msgTestingSpeech: 'Gemini 音声キーの接続を確認中…',
    msgTestingTranslator: '翻訳モデルの接続を確認中…',
    msgTestSuccess: '接続テスト成功',
    msgTestFailed: '接続テスト失敗',
    msgStarted: '翻訳を開始しました。YouTubeプレーヤー上に字幕が表示されます',
    msgStopped: '翻訳を停止しました',
    msgResetDone: '本日のローカル使用量カウントをリセットしました',
    msgUnlocked: '上限ロックを解除しました',
    msgReadStateFailed: '状態の読み込みに失敗：{err}',
    msgInvalidCustomUrl: 'カスタムエンドポイント Base URL の形式が正しくありません',
    msgHttpsOrLocalOnly: 'HTTP は localhost またはプライベートLAN IP（192.168.x.x / 10.x.x.x / .local）のみ許可されます。外部は HTTPS を使用してください。',
    msgPermissionRequired: 'カスタムエンドポイントへ接続するには権限（{origin}）の許可が必要です',
    overlayDragTitle: '上下にドラッグして字幕の高さを調整',
    overlayTranslating: '翻訳中…',
    overlayListening: '（認識中…）',
    overlayStartedBanner: 'ライブ翻訳字幕を開始しました（言語自動検出）',
    overlayNoVideo: '再生中の YouTube 動画が見つかりません',
    overlayCaptureFailed: '音声取得に失敗しました：{err}',
    overlayNavStopped: '動画が切り替わったため、節約のため自動停止しました',
    bgNeedGeminiKey: '音声認識用の Gemini API キーを入力してください',
    bgNeedProviderKey: '{provider} の翻訳 API キーを入力してください',
    bgNeedBaseUrl: 'カスタム Base URL を入力してください（例：https://api.deepseek.com/v1）',
    bgNeedYouTubeTab: 'YouTube のライブ／動画タブを開き、再読み込みしてから開始してください',
    bgTakenOver: '別のタブで翻訳が開始されました',
    bgWarn80: '本日の使用量が 80% に達しました。100% で自動停止します。',
    bgQuotaStoppedDefault: 'API 上限に達したため、追加課金を防ぐため自動停止しました',
    bgGeminiTestOk: 'Gemini 音声キーの接続確認に成功しました',
    bgTranslatorTestOk: '翻訳モデルの接続確認成功（{model} → {sample}）',
    bgNetworkFailed: 'ネットワークエラー：{err}',
    donateLink: '♥ 開発を支援する（Ko-fi・台湾以外の方向け）',
  }),

  ko: Object.freeze({
    appTitle: '라이브 다국어 번역 자막',
    uiLangAuto: '시스템 언어(자동)',
    uiLanguageLabel: 'UI 언어',
    badgeReady: '준비됨',
    badgeConnecting: '연결 중',
    badgeActive: '번역 중',
    badgeWarn80: '한도 80% 초과',
    badgeStoppedLimit: '한도 도달 중지',
    btnStart: '▶ 시작',
    btnStop: '■ 중지',
    btnNeedYouTube: 'YouTube 탭으로 먼저 이동하세요',
    labelDailyUsage: '오늘 사용량',
    usageFreeSummary: '{mins} / {maxMin}분 | {reqs} / {maxReq}회',
    usageBudgetSummary: '${cost} / ${maxUsd} USD ({pct}%)',
    costEstimate: '예상 비용: 약 ${cost} USD (참고용)',
    btnResetUsage: '오늘 사용량 초기화',
    btnResetUsageConfirm: '다시 클릭하여 초기화',
    btnUnlockQuota: '한도 잠금 해제',
    btnUnlockQuotaConfirm: '다시 클릭하여 해제',
    secLangAndDisplay: '언어 및 자막 표시',
    labelTargetLanguage: '번역 대상 언어',
    labelDisplayMode: '자막 모드',
    optBilingual: '이중 자막 (원문 + 번역)',
    optTranslatedOnly: '번역 자막만 표시',
    optSourceOnly: '실시간 원문 자막만 (번역 안 함)',
    labelLatencyMode: '지연 및 번역 엔진 모드',
    optLatencyLow: '저지연 모드 (중간 선번역 + 스트리밍, 모든 모델 지원)',
    optLatencyStandard: '절약 표준 모드 (확정 문장만 + 스트리밍)',
    optLatencyUltra: '초고속 동시통역 (Gemini Live Translate, ~1초, 약 4배 요율)',
    hintUltraLive: '초고속 모드는 Gemini Live Translate 단독 직역으로 동작합니다. 사용자 지정 언어 선택 시 저지연 모드로 자동 전환됩니다.',
    labelCustomTargetLang: '사용자 지정 대상 언어',
    phCustomTargetLang: '예: 광둥어, 인도네시아어, 이탈리아어',
    labelFontSize: '글자 크기',
    optSmall: '작게',
    optMedium: '보통',
    optLarge: '크게',
    labelOpacity: '배경 불투명도 ({pct}%)',
    secApiAndModel: 'API 및 번역 모델 설정',
    labelSpeechKey: '① 음성 인식 키 (Gemini Live Transcribe)',
    labelSttProvider: '① 음성 인식 엔진',
    optSttGemini: 'Google Gemini Live Transcribe (클라우드 스트리밍, 기본)',
    optSttLocal: '로컬 / LAN / Whisper 호환 (/audio/transcriptions)',
    labelSttBaseUrl: '음성 인식 Base URL (localhost 및 LAN IP 지원)',
    labelSttKey: '음성 인식 API 키 (로컬 Whisper는 비워두기 가능)',
    labelSttModel: '음성 모델 이름 (비워두면 whisper-1)',
    btnTestStt: '음성 테스트',
    msgTestingStt: '음성 인식 엔드포인트 테스트 중…',
    bgNeedSttBaseUrl: '음성 인식 Base URL을 입력하세요 (예: http://localhost:8000/v1 또는 LAN IP)',
    bgSttTestOk: '음성 인식 엔드포인트 연결 확인 성공',
    phGeminiKey: 'Gemini API 키 붙여넣기',
    btnTest: '테스트',
    labelProvider: '② 텍스트 번역 공급자',
    optProviderGemini: 'Google Gemini (기본값, 위 키 공용 가능)',
    optProviderOpenai: 'OpenAI (ChatGPT)',
    optProviderClaude: 'Anthropic (Claude)',
    optProviderCustom: 'OpenAI 호환 사용자 지정 (DeepSeek / Groq / OpenRouter / Ollama)',
    labelBaseUrl: '사용자 지정 Base URL',
    labelTranslatorKeyGemini: '번역 API 키 (비워두면 위 Gemini 키 공용)',
    phTranslatorKeyGemini: '비워두면 위 Gemini 키 공용',
    labelTranslatorKeyOpenai: 'OpenAI (ChatGPT) API 키',
    labelTranslatorKeyClaude: 'Anthropic (Claude) API 키',
    labelTranslatorKeyCustom: '사용자 지정 API 키 (로컬 Ollama는 비워두기 가능)',
    phTranslatorKeyCustom: 'API 키 입력 (필요 없으면 비워둠)',
    btnTestTranslator: '번역 테스트',
    labelModelName: '모델 이름 (비워두면 권장 기본값 사용)',
    phModelDefault: '기본값: {model} (직접 입력 가능)',
    hintFreeKey: '결제 미등록 Google AI Studio 무료 등급 Gemini 키와 무료 안전 모드를 권장합니다. 한도 도달 시 자동 중지됩니다.',
    secBudget: '한도 보호 설정',
    modeFree: '무료 안전 모드',
    modeBudget: '사용자 지정 예산 모드',
    labelMaxMinutes: '일일 오디오 한도 (분)',
    labelMaxRequests: '일일 번역 요청 한도 (회)',
    labelMaxUsd: '일일 예상 비용 한도 (USD)',
    btnSaveAll: '모든 설정 저장',
    msgSaved: '설정이 저장되었습니다 (UI 및 자막 모드 즉시 적용)',
    msgSaveFailed: '설정을 저장하지 못했습니다',
    msgTestingSpeech: 'Gemini 음성 키 연결 테스트 중…',
    msgTestingTranslator: '번역 모델 연결 테스트 중…',
    msgTestSuccess: '연결 테스트 성공',
    msgTestFailed: '연결 테스트 실패',
    msgStarted: '번역이 시작되었습니다. YouTube 플레이어에 자막이 표시됩니다.',
    msgStopped: '번역이 중지되었습니다',
    msgResetDone: '오늘 로컬 사용량이 초기화되었습니다',
    msgUnlocked: '한도 잠금이 해제되었습니다',
    msgReadStateFailed: '상태를 불러오지 못했습니다: {err}',
    msgInvalidCustomUrl: '사용자 지정 Base URL 형식이 올바르지 않습니다',
    msgHttpsOrLocalOnly: 'HTTP는 localhost 또는 사설 LAN IP(192.168.x.x / 10.x.x.x / .local)만 허용됩니다. 외부 서버는 HTTPS를 사용하세요.',
    msgPermissionRequired: '사용자 지정 엔드포인트에 연결하려면 권한({origin}) 허용이 필요합니다',
    overlayDragTitle: '위아래로 드래그하여 자막 높이 조절',
    overlayTranslating: '번역 중…',
    overlayListening: ' (인식 중…)',
    overlayStartedBanner: '실시간 번역 자막이 시작되었습니다 (언어 자동 감지)',
    overlayNoVideo: '현재 페이지에서 재생 중인 YouTube 동영상을 찾을 수 없습니다',
    overlayCaptureFailed: '오디오 캡처 실패: {err}',
    overlayNavStopped: '동영상이 변경되어 한도 절약을 위해 자동 중지되었습니다',
    bgNeedGeminiKey: '실시간 음성 인식을 위해 Gemini API 키를 먼저 입력하세요',
    bgNeedProviderKey: '{provider} 번역 API 키를 먼저 입력하세요',
    bgNeedBaseUrl: '사용자 지정 Base URL을 먼저 입력하세요 (예: https://api.deepseek.com/v1)',
    bgNeedYouTubeTab: 'YouTube 라이브/동영상 탭을 열고 새로고침한 뒤 다시 시도하세요',
    bgTakenOver: '다른 탭에서 번역이 시작되었습니다',
    bgWarn80: '오늘 한도의 80%에 도달했습니다. 100% 도달 시 자동 중지됩니다.',
    bgQuotaStoppedDefault: 'API 한도에 도달하여 추가 요금 방지를 위해 자동 중지되었습니다',
    bgGeminiTestOk: 'Gemini 음성 API 키 확인 성공',
    bgTranslatorTestOk: '번역 모델 확인 성공 ({model} → {sample})',
    bgNetworkFailed: '네트워크 오류: {err}',
    donateLink: '♥ 오픈소스 개발 후원하기 (Ko-fi · 대만 외 지역)',
  }),
});

function detectSystemLocale() {
  try {
    if (typeof extApi?.i18n?.getUILanguage === 'function') {
      const uiLang = extApi.i18n.getUILanguage();
      if (uiLang) return uiLang;
    }
  } catch {
    // ignore
  }
  return globalThis.navigator?.language || 'en';
}

function resolveUiLanguage(preference = 'auto', systemLocale = detectSystemLocale()) {
  if (preference && preference !== 'auto' && SUPPORTED_UI_LANGUAGES.includes(preference)) {
    return preference;
  }
  const normalized = String(systemLocale || 'en').trim().toLowerCase().replace(/_/g, '-');
  if (
    normalized.startsWith('zh-tw') ||
    normalized.startsWith('zh-hk') ||
    normalized.startsWith('zh-mo') ||
    normalized.startsWith('zh-hant')
  ) {
    return 'zh-Hant';
  }
  if (normalized.startsWith('zh')) {
    return 'zh-Hans';
  }
  if (normalized.startsWith('ja')) {
    return 'ja';
  }
  if (normalized.startsWith('ko')) {
    return 'ko';
  }
  return 'en';
}

function t(lang, key, params = {}) {
  const dict = UI_MESSAGES[lang] || UI_MESSAGES.en;
  let template = dict[key] ?? UI_MESSAGES.en[key] ?? key;
  for (const [k, v] of Object.entries(params)) {
    template = template.replaceAll(`{${k}}`, String(v ?? ''));
  }
  return template;
}

  // ===== shared/pcm-vad.js =====
function floatToInt16Sample(sample) {
  const clamped = Math.max(-1, Math.min(1, sample));
  return clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
}

function downsampleToInt16(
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

function createResampler(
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

function int16ToBase64(int16Array) {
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

function base64ToBytes(base64) {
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

function encodePcm16ToWav(pcmBytes, sampleRate = AUDIO_CONFIG.TARGET_SAMPLE_RATE) {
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

function computeRms(float32Samples) {
  if (!float32Samples || float32Samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < float32Samples.length; i++) {
    const v = float32Samples[i];
    sumSq += v * v;
  }
  return Math.sqrt(sumSq / float32Samples.length);
}

function createChunker(samplesPerChunk = AUDIO_CONFIG.SAMPLES_PER_CHUNK) {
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

function createRingBuffer(maxChunks = Math.floor(AUDIO_CONFIG.RING_BUFFER_MS / AUDIO_CONFIG.CHUNK_MS)) {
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

function createHybridVad(options = {}) {
  const rmsThreshold = options.rmsThreshold ?? AUDIO_CONFIG.RMS_THRESHOLD;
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
    reset() {
      silenceMs = 0;
      heardSpeech = false;
      streamEndSent = false;
      paused = false;
    },
  };
}

  // ===== content/audio-capture.js =====
const mediaElementBindings = new WeakMap();

function createVideoAudioCapture({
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
  let resampler = null;
  let lastVadPaused = false;

  const chunker = createChunker(AUDIO_CONFIG.SAMPLES_PER_CHUNK);
  let vad = createHybridVad();

  function handleFloatSamples(samples, sourceSampleRate) {
    if (!active || paused) return;
    if (!resampler) {
      resampler = createResampler(sourceSampleRate, AUDIO_CONFIG.TARGET_SAMPLE_RATE);
    }
    const pcm16 = resampler.push(samples);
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
    async start(videoElement, startOptions = {}) {
      if (!videoElement) throw new Error('找不到 YouTube 影片元素');
      if (!AudioContextImpl) throw new Error('瀏覽器不支援 Web Audio API');

      disconnectProcessor();
      chunker.reset();
      vad = createHybridVad(
        Number.isFinite(startOptions.silenceEndMs)
          ? { silenceEndMs: startOptions.silenceEndMs }
          : undefined,
      );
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
            const payload = ev?.data;
            if (payload && ArrayBuffer.isView(payload) && payload.BYTES_PER_ELEMENT === 4) {
              const view = new Float32Array(
                payload.buffer,
                payload.byteOffset,
                Math.floor(payload.byteLength / 4),
              );
              handleFloatSamples(view, audioCtx.sampleRate);
            }
          };
          // 透過靜音 GainNode 接至 destination 確保 AudioWorklet 持續被音訊圖拉取且不重疊原音
          muteSinkGain = audioCtx.createGain();
          muteSinkGain.gain.value = 0;
          sourceNode.connect(workletNode);
          workletNode.connect(muteSinkGain);
          muteSinkGain.connect(audioCtx.destination);
          processorNode = workletNode;
          useWorklet = true;
        } catch {
          disconnectProcessor();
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
      active = false;
      paused = false;
      chunker.reset();
      vad.reset();
      resampler?.reset();
      disconnectProcessor();
    },
  };
}

  // ===== content/subtitle-overlay.js =====
const FONT_SCALE = {
  small: { source: '13px', target: '17px' },
  medium: { source: '15px', target: '21px' },
  large: { source: '18px', target: '26px' },
};

function createSubtitleOverlay(playerContainer) {
  const host = playerContainer || document.body;
  const existing = host.querySelector('#lbs-subtitle-root');
  if (existing) existing.remove();

  const root = document.createElement('div');
  root.id = 'lbs-subtitle-root';
  Object.assign(root.style, {
    position: 'absolute',
    left: '50%',
    bottom: '72px',
    transform: 'translateX(-50%)',
    zIndex: '2147483640',
    width: 'min(86%, 860px)',
    pointerEvents: 'none',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '6px',
    fontFamily: '"Noto Sans TC", "Microsoft JhengHei", system-ui, -apple-system, sans-serif',
    transition: 'opacity 0.25s ease',
    opacity: '0',
  });

  const banner = document.createElement('div');
  Object.assign(banner.style, {
    display: 'none',
    padding: '6px 14px',
    borderRadius: '8px',
    fontSize: '13px',
    fontWeight: '600',
    color: '#ffffff',
    pointerEvents: 'auto',
    boxShadow: '0 4px 12px rgba(0,0,0,0.45)',
    cursor: 'pointer',
  });
  banner.addEventListener('click', (e) => {
    e.stopPropagation();
    banner.style.display = 'none';
  });

  const box = document.createElement('div');
  Object.assign(box.style, {
    width: '100%',
    boxSizing: 'border-box',
    padding: '8px 16px 10px',
    borderRadius: '10px',
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    color: '#ffffff',
    textAlign: 'center',
    textShadow: '0 1px 3px rgba(0,0,0,0.85)',
    boxShadow: '0 6px 20px rgba(0,0,0,0.4)',
    display: 'none',
    flexDirection: 'column',
    gap: '6px',
  });

  const dragHandle = document.createElement('div');
  dragHandle.title = '上下拖曳調整字幕高度';
  Object.assign(dragHandle.style, {
    width: '44px',
    height: '5px',
    margin: '0 auto 2px',
    borderRadius: '999px',
    backgroundColor: 'rgba(255,255,255,0.28)',
    cursor: 'ns-resize',
    pointerEvents: 'auto',
  });

  const listEl = document.createElement('div');
  Object.assign(listEl.style, {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  });

  const interimEl = document.createElement('div');
  Object.assign(interimEl.style, {
    display: 'none',
    color: 'rgba(226, 232, 240, 0.78)',
    fontStyle: 'italic',
    lineHeight: '1.35',
  });

  const interimTransEl = document.createElement('div');
  Object.assign(interimTransEl.style, {
    display: 'none',
    color: '#bae6fd',
    fontStyle: 'italic',
    fontWeight: '600',
    lineHeight: '1.4',
  });

  box.appendChild(dragHandle);
  box.appendChild(listEl);
  box.appendChild(interimEl);
  box.appendChild(interimTransEl);
  root.appendChild(banner);
  root.appendChild(box);

  if (getComputedStyle(host).position === 'static') {
    host.style.position = 'relative';
  }
  host.appendChild(root);

  // 垂直拖曳定位
  let dragging = false;
  let dragStartY = 0;
  let startBottom = 72;

  const onMouseMove = (e) => {
    if (!dragging) return;
    const deltaY = dragStartY - e.clientY;
    const nextBottom = Math.max(24, Math.min(host.clientHeight - 80, startBottom + deltaY));
    root.style.bottom = `${nextBottom}px`;
  };
  const onMouseUp = () => {
    dragging = false;
  };
  dragHandle.addEventListener('mousedown', (e) => {
    e.stopPropagation();
    e.preventDefault();
    dragging = true;
    dragStartY = e.clientY;
    startBottom = parseFloat(root.style.bottom) || 72;
  });
  dragHandle.addEventListener('click', (e) => {
    e.stopPropagation();
  });
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);

  const entries = []; // { id, sourceText, languageCode, translatedText }
  let interimText = '';
  let interimLang = '';
  let interimTranslatedText = '';
  let appearance = {
    fontSize: 'medium',
    opacity: 0.8,
    displayMode: 'bilingual',
    uiLang: resolveUiLanguage('auto'),
  };
  let fadeTimer = null;
  let bannerTimer = null;

  dragHandle.title = t(appearance.uiLang, 'overlayDragTitle');

  function scheduleFade() {
    if (fadeTimer) clearTimeout(fadeTimer);
    root.style.opacity = '1';
    fadeTimer = setTimeout(() => {
      if (banner.style.display === 'none') {
        root.style.opacity = '0';
      }
    }, 8000);
  }

  function render() {
    const scale = FONT_SCALE[appearance.fontSize] || FONT_SCALE.medium;
    const translatedOnly = appearance.displayMode === 'translated_only';
    const sourceOnly = appearance.displayMode === 'source_only';
    const uiLang = appearance.uiLang || resolveUiLanguage('auto');
    dragHandle.title = t(uiLang, 'overlayDragTitle');
    box.style.backgroundColor = `rgba(15, 23, 42, ${appearance.opacity})`;

    while (listEl.firstChild) {
      listEl.removeChild(listEl.firstChild);
    }

    let renderedRows = 0;
    for (const item of entries) {
      if (translatedOnly && !item.translatedText && entries.some((e) => e.translatedText)) {
        continue;
      }

      const row = document.createElement('div');
      Object.assign(row.style, {
        display: 'flex',
        flexDirection: 'column',
        gap: '2px',
      });

      if (!translatedOnly) {
        const srcLine = document.createElement('div');
        Object.assign(srcLine.style, {
          fontSize: sourceOnly ? scale.target : scale.source,
          fontWeight: sourceOnly ? '600' : '400',
          color: sourceOnly ? '#ffffff' : '#cbd5e1',
          lineHeight: sourceOnly ? '1.4' : '1.35',
        });
        const langPrefix = item.languageCode ? `[${item.languageCode.toUpperCase()}] ` : '';
        srcLine.textContent = `${langPrefix}${item.sourceText}`;
        row.appendChild(srcLine);
      }

      if (!sourceOnly) {
        const tgtLine = document.createElement('div');
        Object.assign(tgtLine.style, {
          fontSize: scale.target,
          fontWeight: '600',
          color: '#ffffff',
          lineHeight: '1.4',
        });
        tgtLine.textContent = item.translatedText || t(uiLang, 'overlayTranslating');
        row.appendChild(tgtLine);
      }

      listEl.appendChild(row);
      renderedRows += 1;
    }

    if (!translatedOnly && interimText) {
      interimEl.style.display = 'block';
      interimEl.style.fontSize = sourceOnly ? scale.target : scale.source;
      const prefix = interimLang ? `[${interimLang.toUpperCase()}] ` : '';
      interimEl.textContent = `${prefix}${interimText}${t(uiLang, 'overlayListening')}`;
    } else {
      interimEl.style.display = 'none';
      interimEl.textContent = '';
    }

    if (!sourceOnly && interimTranslatedText) {
      interimTransEl.style.display = 'block';
      interimTransEl.style.fontSize = scale.target;
      interimTransEl.textContent = interimTranslatedText;
    } else {
      interimTransEl.style.display = 'none';
      interimTransEl.textContent = '';
    }

    const hasContent =
      renderedRows > 0 ||
      (!translatedOnly && Boolean(interimText)) ||
      (!sourceOnly && Boolean(interimTranslatedText));
    box.style.display = hasContent ? 'flex' : 'none';
    if (hasContent) scheduleFade();
  }

  return {
    setInterim(text, lang = '') {
      interimText = String(text || '').trim();
      interimLang = lang || '';
      render();
    },

    setInterimTranslation(translatedText) {
      interimTranslatedText = String(translatedText || '').trim();
      render();
    },

    addFinal(id, text, lang = '') {
      interimText = '';
      interimLang = '';
      interimTranslatedText = '';
      entries.push({
        id,
        sourceText: String(text || '').trim(),
        languageCode: lang || '',
        translatedText: '',
      });
      while (entries.length > 2) entries.shift();
      render();
    },

    setTranslation(id, translatedText) {
      const target = entries.find((e) => e.id === id);
      if (!target) return;
      target.translatedText = String(translatedText || '').trim();
      render();
    },

    showBanner(text, level = 'info') {
      if (bannerTimer) clearTimeout(bannerTimer);
      banner.textContent = String(text || '');
      banner.style.backgroundColor =
        level === 'error' ? 'rgba(220, 38, 38, 0.92)'
          : level === 'warn' ? 'rgba(217, 119, 6, 0.92)'
            : 'rgba(14, 116, 144, 0.92)';
      banner.style.display = 'block';
      root.style.opacity = '1';
      if (level !== 'error') {
        bannerTimer = setTimeout(() => {
          banner.style.display = 'none';
        }, 6000);
      }
    },

    setAppearance(next = {}) {
      appearance = { ...appearance, ...next };
      render();
    },

    clear() {
      entries.length = 0;
      interimText = '';
      interimLang = '';
      interimTranslatedText = '';
      render();
    },

    destroy() {
      if (fadeTimer) clearTimeout(fadeTimer);
      if (bannerTimer) clearTimeout(bannerTimer);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      root.remove();
    },
  };
}

  // ===== content/index.js =====
if (extApi?.runtime?.connect && !globalThis.__lbsContentInitialized) {
  globalThis.__lbsContentInitialized = true;

  let port = null;
  let overlay = null;
  let audioCapture = null;
  let activeVideo = null;
  let sessionActive = false;
  let userWantedActive = false;
  let wsPausedInBackground = false;
  let hiddenDisconnectTimer = null;
  let keepaliveTimer = null;
  let currentUiLang = resolveUiLanguage('auto');

  function ensureOverlay() {
    const player = document.querySelector('#movie_player') || document.body;
    if (!overlay || !player.contains(document.querySelector('#lbs-subtitle-root'))) {
      overlay?.destroy();
      overlay = createSubtitleOverlay(player);
    }
    return overlay;
  }

  function post(msg) {
    if (!port) return;
    try {
      port.postMessage(msg);
    } catch {
      // Port disconnected
    }
  }

  function clearKeepalive() {
    if (keepaliveTimer) {
      clearInterval(keepaliveTimer);
      keepaliveTimer = null;
    }
  }

  function startKeepalive() {
    clearKeepalive();
    // 每 20 秒送一次極輕量保活訊號，防止 Chrome MV3 Service Worker 於 30 秒閒置休眠
    keepaliveTimer = setInterval(() => {
      if (sessionActive) post({ type: MSG.KEEPALIVE });
    }, 20_000);
  }

  function clearHiddenTimer() {
    if (hiddenDisconnectTimer) {
      clearTimeout(hiddenDisconnectTimer);
      hiddenDisconnectTimer = null;
    }
  }

  function syncAudioPauseState() {
    const inPiP = Boolean(document.pictureInPictureElement);
    const hidden = document.hidden && !inPiP;

    // 使用者從背景切回時，即使先前 Service Worker 已休眠斷開 Port，仍自動重連恢復並保留字幕
    if (!hidden && userWantedActive && (wsPausedInBackground || !port)) {
      const video = activeVideo || document.querySelector('#movie_player video') || document.querySelector('video');
      if (video && !video.paused && !video.ended && !video.muted) {
        clearHiddenTimer();
        wsPausedInBackground = false;
        if (!port) connectPort();
        post({ type: MSG.CLIENT_RESUMED, resumeFromBackground: true });
        return;
      }
    }

    if (!sessionActive || !audioCapture || !activeVideo) return;
    const shouldPause = hidden || activeVideo.paused || activeVideo.ended || activeVideo.muted;

    if (shouldPause) {
      audioCapture.pause();
      if (hidden && !hiddenDisconnectTimer) {
        hiddenDisconnectTimer = setTimeout(() => {
          if (userWantedActive && document.hidden && !document.pictureInPictureElement) {
            wsPausedInBackground = true;
            clearKeepalive();
            post({ type: MSG.CLIENT_PAUSED, disconnectWs: true });
          }
        }, 30_000);
      }
    } else {
      clearHiddenTimer();
      wsPausedInBackground = false;
      audioCapture.resume();
      post({ type: MSG.CLIENT_RESUMED });
    }
  }

  function detachVideoListeners() {
    if (!activeVideo) return;
    for (const evt of ['pause', 'play', 'ended', 'emptied', 'volumechange']) {
      activeVideo.removeEventListener(evt, syncAudioPauseState);
    }
  }

  function stopLocalCapture(clearText = false, clearUserIntent = true) {
    sessionActive = false;
    if (clearUserIntent) {
      userWantedActive = false;
      wsPausedInBackground = false;
    }
    clearKeepalive();
    clearHiddenTimer();
    detachVideoListeners();
    audioCapture?.stop();
    if (clearText) overlay?.clear();
  }

  async function startLocalCapture(appearance, preserveSubtitles = false, vadSilenceEndMs = undefined) {
    if (appearance?.uiLang) currentUiLang = appearance.uiLang;
    const video = document.querySelector('#movie_player video') || document.querySelector('video');
    if (!video) {
      ensureOverlay().showBanner(t(currentUiLang, 'overlayNoVideo'), 'warn');
      post({ type: MSG.STOP_SESSION, reason: t(currentUiLang, 'overlayNoVideo') });
      return;
    }

    stopLocalCapture(!preserveSubtitles, false);
    const ui = ensureOverlay();
    if (appearance) ui.setAppearance(appearance);

    activeVideo = video;
    for (const evt of ['pause', 'play', 'ended', 'emptied', 'volumechange']) {
      activeVideo.addEventListener(evt, syncAudioPauseState);
    }

    if (!audioCapture) {
      audioCapture = createVideoAudioCapture({
        workletUrl: extApi.runtime.getURL('content/pcm-worklet.js'),
        onChunk(base64Pcm, durationSec) {
          post({ type: MSG.AUDIO_CHUNK, data: base64Pcm, durationSec });
        },
        onStreamEnd() {
          post({ type: MSG.AUDIO_STREAM_END });
        },
      });
    }

    try {
      await audioCapture.start(video, { silenceEndMs: vadSilenceEndMs });
      sessionActive = true;
      userWantedActive = true;
      wsPausedInBackground = false;
      startKeepalive();
      syncAudioPauseState();
      if (!preserveSubtitles) {
        ui.showBanner(t(currentUiLang, 'overlayStartedBanner'), 'info');
      }
    } catch (err) {
      stopLocalCapture(false, true);
      ui.showBanner(t(currentUiLang, 'overlayCaptureFailed', { err: err?.message || '' }), 'error');
      post({ type: MSG.STOP_SESSION, reason: t(currentUiLang, 'overlayCaptureFailed', { err: err?.message || '' }) });
    }
  }

  function connectPort() {
    if (port) return;
    port = extApi.runtime.connect({ name: MSG.PORT_NAME });

    port.onMessage.addListener((msg) => {
      if (!msg?.type) return;
      switch (msg.type) {
        case MSG.START_SESSION:
          startLocalCapture(msg.appearance, Boolean(msg.preserveSubtitles), msg.vadSilenceEndMs);
          break;
        case MSG.SUBTITLE_INTERIM:
          ensureOverlay().setInterim(msg.text, msg.languageCode);
          break;
        case MSG.SUBTITLE_INTERIM_TRANSLATED:
          ensureOverlay().setInterimTranslation(msg.translatedText);
          break;
        case MSG.SUBTITLE_FINAL:
          ensureOverlay().addFinal(msg.id, msg.text, msg.languageCode);
          break;
        case MSG.SUBTITLE_TRANSLATED:
          ensureOverlay().setTranslation(msg.id, msg.translatedText);
          break;
        case MSG.BUDGET_WARNING:
          ensureOverlay().showBanner(msg.message, 'warn');
          break;
        case MSG.QUOTA_STOPPED:
          stopLocalCapture(false, true);
          ensureOverlay().showBanner(
            msg.reason || t(currentUiLang, 'bgQuotaStoppedDefault'),
            'error',
          );
          break;
        case MSG.STATUS_UPDATE:
          if (msg.status === 'STOPPED') {
            stopLocalCapture(false, true);
            if (msg.reason) ensureOverlay().showBanner(msg.reason, 'info');
          }
          break;
        case MSG.APPEARANCE_UPDATE:
          if (msg.appearance?.uiLang) currentUiLang = msg.appearance.uiLang;
          if (overlay && msg.appearance) overlay.setAppearance(msg.appearance);
          break;
        default:
          break;
      }
    });

    port.onDisconnect.addListener(() => {
      port = null;
      // 若為背景暫停期間 Service Worker 休眠斷線，保留 userWantedActive 等切回自動恢復，不再無謂喚醒 SW
      if (userWantedActive && wsPausedInBackground) {
        stopLocalCapture(false, false);
        return;
      }
      stopLocalCapture(false, true);
    });
  }

  // 當背景 Service Worker 休眠後由 Popup 喚醒時，按需重建 Port 連線（避免閒置定時喚醒 SW）
  extApi.runtime.onMessage?.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === MSG.START_SESSION || msg?.type === MSG.PORT_NAME) {
      connectPort();
      sendResponse?.({ ok: true });
    }
  });

  document.addEventListener('visibilitychange', syncAudioPauseState);
  window.addEventListener('yt-navigate-finish', () => {
    if (sessionActive || userWantedActive) {
      stopLocalCapture(true, true);
      post({ type: MSG.STOP_SESSION, reason: t(currentUiLang, 'overlayNavStopped') });
    }
  });

  connectPort();
}

})();
