export const MODELS = Object.freeze({
  TRANSCRIBE_LIVE: 'gemini-3.5-transcribe-live',
  LIVE_TRANSLATE: 'gemini-3.5-live-translate-preview',
  TRANSLATE_TEXT: 'gemini-3.5-flash-lite',
});

export const ENDPOINTS = Object.freeze({
  LIVE_WS_BASE:
    'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent',
  INTERACTIONS_URL: 'https://generativelanguage.googleapis.com/v1beta/interactions',
  API_REVISION: '2026-05-20',
  OPENAI_CHAT_URL: 'https://api.openai.com/v1/chat/completions',
  ANTHROPIC_MESSAGES_URL: 'https://api.anthropic.com/v1/messages',
  ANTHROPIC_VERSION: '2023-06-01',
});

export const TRANSLATOR_PROVIDERS = Object.freeze({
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

export const TARGET_LANGUAGES = Object.freeze([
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

export const AUDIO_CONFIG = Object.freeze({
  TARGET_SAMPLE_RATE: 16000,
  CHUNK_MS: 100,
  SAMPLES_PER_CHUNK: 1600,
  SILENCE_END_MS: 800,
  LOW_LATENCY_SILENCE_END_MS: 400,
  SILENCE_PAUSE_MS: 2000,
  RING_BUFFER_MS: 2000,
  RMS_THRESHOLD: 0.008,
  MIN_RMS_THRESHOLD: 0.004,
  MAX_RMS_THRESHOLD: 0.06,
  CENTER_VOICE_STRENGTH: 2.0,
  HIGHPASS_HZ: 100,
});

export const PRICING = Object.freeze({
  TRANSCRIBE_PER_MIN_USD: 0.009,
  LIVE_TRANSLATE_PER_MIN_USD: 0.0368,
  TRANSLATE_INPUT_PER_1M_USD: 0.30,
  TRANSLATE_OUTPUT_PER_1M_USD: 2.50,
});

export const DEFAULT_SETTINGS = Object.freeze({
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
  voiceFocusMode: false, // 中置人聲增強（衰減立體聲遊戲背景與側向 NPC 語音）
  vadRmsThreshold: 0.008, // 可調人聲門檻（0.004 - 0.060）
});

export const STORAGE_KEYS = Object.freeze({
  SETTINGS: 'lbs_settings_v1',
  USAGE: 'lbs_usage_v1',
});

export const MSG = Object.freeze({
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
