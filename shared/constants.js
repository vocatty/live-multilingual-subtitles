export const MODELS = Object.freeze({
  TRANSCRIBE_LIVE: 'gemini-3.5-transcribe-live',
  TRANSLATE_TEXT: 'gemini-3.5-flash-lite',
});

export const ENDPOINTS = Object.freeze({
  LIVE_WS_BASE:
    'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent',
  INTERACTIONS_URL: 'https://generativelanguage.googleapis.com/v1beta/interactions',
  API_REVISION: '2026-05-20',
});

export const AUDIO_CONFIG = Object.freeze({
  TARGET_SAMPLE_RATE: 16000,
  CHUNK_MS: 100,
  SAMPLES_PER_CHUNK: 1600,
  SILENCE_END_MS: 800,
  SILENCE_PAUSE_MS: 2000,
  RING_BUFFER_MS: 2000,
  RMS_THRESHOLD: 0.008,
});

export const PRICING = Object.freeze({
  TRANSCRIBE_PER_MIN_USD: 0.009,
  TRANSLATE_INPUT_PER_1M_USD: 0.30,
  TRANSLATE_OUTPUT_PER_1M_USD: 2.50,
});

export const DEFAULT_SETTINGS = Object.freeze({
  apiKey: '',
  mode: 'free', // 'free' | 'budget'
  dailyMaxMinutes: 60,
  dailyMaxRequests: 800,
  dailyMaxUsd: 0.20,
  fontSize: 'medium', // 'small' | 'medium' | 'large'
  opacity: 0.8,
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
  SUBTITLE_FINAL: 'SUBTITLE_FINAL',
  SUBTITLE_TRANSLATED: 'SUBTITLE_TRANSLATED',
  STATUS_UPDATE: 'STATUS_UPDATE',
  BUDGET_WARNING: 'BUDGET_WARNING',
  QUOTA_STOPPED: 'QUOTA_STOPPED',
  APPEARANCE_UPDATE: 'APPEARANCE_UPDATE',
  TEST_API_KEY: 'TEST_API_KEY',
  GET_STATE: 'GET_STATE',
  SAVE_SETTINGS: 'SAVE_SETTINGS',
  RESET_USAGE: 'RESET_USAGE',
  UNLOCK_QUOTA: 'UNLOCK_QUOTA',
});
