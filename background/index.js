import { extApi } from '../shared/browser-api.js';
import { AUDIO_CONFIG, DEFAULT_SETTINGS, MSG, STORAGE_KEYS } from '../shared/constants.js';
import { createBudgetGuard, isQuotaOrAuthError } from '../shared/budget-guard.js';
import { resolveUiLanguage, t } from '../shared/i18n.js';
import {
  buildTranslationRequest,
  consumeTranslationStream,
  createInterimSpeculator,
  createTranslationQueue,
  isAlreadyTargetLanguage,
  parseTranslationResponse,
  resolveTranslatorConfig,
} from '../shared/translator-core.js';
import { createLiveTranscribeSession } from './live-session.js';
import { createLocalSttSession, resolveSttTranscriptionsUrl } from './local-stt-session.js';
import { encodePcm16ToWav, clampRmsThreshold } from '../shared/pcm-vad.js';

export function createBackgroundController({
  storage,
  runtime,
  fetchImpl = globalThis.fetch?.bind(globalThis),
  WebSocketImpl = globalThis.WebSocket,
  nowFn = () => new Date(),
}) {
  const portsByTab = new Map();
  let activeTabId = null;
  let activeSession = null;
  let sessionState = 'IDLE'; // IDLE | CONNECTING | ACTIVE | PAUSED | STOPPED | QUOTA_STOPPED
  let nextSubtitleId = 1;
  let lastPersistAt = 0;
  let interimSpecInFlight = false;
  let interimSpecGen = 0;
  const interimSpeculator = createInterimSpeculator();

  let budgetGuard = createBudgetGuard({ nowFn });

  const ready = (async () => {
    const saved = await storage.local.get([STORAGE_KEYS.SETTINGS, STORAGE_KEYS.USAGE]);
    budgetGuard = createBudgetGuard({
      nowFn,
      settings: { ...DEFAULT_SETTINGS, ...(saved?.[STORAGE_KEYS.SETTINGS] || {}) },
      initialUsage: saved?.[STORAGE_KEYS.USAGE] || null,
    });
  })();

  async function persistUsage(force = false) {
    const now = Date.now();
    if (!force && now - lastPersistAt < 3000) return;
    lastPersistAt = now;
    const snap = budgetGuard.getSnapshot();
    await storage.local.set({ [STORAGE_KEYS.USAGE]: snap.usage });
  }

  function getUiLang(overridePref) {
    const pref = overridePref ?? budgetGuard.getSnapshot().settings.uiLanguage;
    return resolveUiLanguage(pref);
  }

  function sendToTab(tabId, message) {
    const port = portsByTab.get(tabId);
    if (!port) return;
    try {
      port.postMessage(message);
    } catch {
      portsByTab.delete(tabId);
    }
  }

  function stopActiveSession(nextState = 'STOPPED', reason = '') {
    translationQueue.clear();
    interimSpecGen += 1;
    interimSpecInFlight = false;
    interimSpeculator.reset();
    if (activeSession) {
      activeSession.close();
      activeSession = null;
    }
    const prevTabId = activeTabId;
    activeTabId = null;
    sessionState = nextState;

    if (prevTabId !== null) {
      if (nextState === 'QUOTA_STOPPED') {
        sendToTab(prevTabId, {
          type: MSG.QUOTA_STOPPED,
          reason: reason || t(getUiLang(), 'bgQuotaStoppedDefault'),
        });
      } else {
        sendToTab(prevTabId, {
          type: MSG.STATUS_UPDATE,
          status: nextState,
          reason,
        });
      }
    }
    persistUsage(true);
  }

  function tripQuotaAndStop(reason) {
    budgetGuard.tripQuotaExhausted(reason);
    stopActiveSession('QUOTA_STOPPED', reason);
  }

  function handleBudgetResult(check) {
    if (check.warning80 && activeTabId !== null) {
      sendToTab(activeTabId, {
        type: MSG.BUDGET_WARNING,
        usageRatio: check.usageRatio,
        message: t(getUiLang(), 'bgWarn80'),
      });
    }
    if (!check.allowed) {
      stopActiveSession('QUOTA_STOPPED', check.reason);
      return false;
    }
    return true;
  }

  async function callTranslateApi({ id, text, history, onPartial }) {
    const snap = budgetGuard.getSnapshot();
    const cfg = resolveTranslatorConfig(snap.settings);
    const req = buildTranslationRequest({
      text,
      history,
      provider: cfg.provider,
      model: cfg.model,
      baseUrl: cfg.baseUrl,
      targetLanguageLabel: cfg.targetLanguageLabel,
      stream: true,
    });
    const res = await fetchImpl(req.url, {
      method: 'POST',
      headers: req.headers(cfg.apiKey),
      body: JSON.stringify(req.body),
    });

    if (!res.ok) {
      const bodyText = typeof res.text === 'function' ? await res.text() : '';
      const err = new Error(bodyText || `HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return consumeTranslationStream(cfg.provider, res, (partialText) => {
      if (onPartial) {
        onPartial(partialText);
      } else if (id !== undefined && activeTabId !== null && partialText) {
        sendToTab(activeTabId, {
          type: MSG.SUBTITLE_TRANSLATED,
          id,
          translatedText: partialText,
          isPartial: true,
        });
      }
    });
  }

  function maybeSpeculateInterim(tabId, text, languageCode) {
    const snap = budgetGuard.getSnapshot();
    if (snap.settings.latencyMode !== 'low_latency') return;
    if (snap.settings.displayMode === 'source_only') return;
    if (interimSpecInFlight) return;

    const cfg = resolveTranslatorConfig(snap.settings);
    if (isAlreadyTargetLanguage(text, cfg.targetLanguageCode, languageCode)) {
      sendToTab(tabId, { type: MSG.SUBTITLE_INTERIM_TRANSLATED, translatedText: text });
      return;
    }
    if (!interimSpeculator.shouldSpeculate(text)) return;

    interimSpeculator.markTriggered(text);
    interimSpecInFlight = true;
    const myGen = interimSpecGen;

    callTranslateApi({
      text,
      history: [],
      onPartial(partialText) {
        if (myGen !== interimSpecGen || activeTabId !== tabId || !partialText) return;
        sendToTab(tabId, { type: MSG.SUBTITLE_INTERIM_TRANSLATED, translatedText: partialText });
      },
    })
      .then((res) => {
        interimSpecInFlight = false;
        const check = budgetGuard.recordTranslationUsage(res?.usage);
        persistUsage(false);
        if (!handleBudgetResult(check)) return;
        if (myGen !== interimSpecGen || activeTabId !== tabId) return;
        if (res?.text) {
          sendToTab(tabId, { type: MSG.SUBTITLE_INTERIM_TRANSLATED, translatedText: res.text });
        }
      })
      .catch((err) => {
        interimSpecInFlight = false;
        const classification = isQuotaOrAuthError({ status: err?.status, message: err?.message });
        if (classification.isHardStop) {
          tripQuotaAndStop(classification.reason);
        }
      });
  }

  const translationQueue = createTranslationQueue({
    translateFn: callTranslateApi,
    getTargetLanguageCode: () => resolveTranslatorConfig(budgetGuard.getSnapshot().settings).targetLanguageCode,
    onResult(result) {
      if (activeTabId === null) return;
      if (!result.skipped) {
        const check = budgetGuard.recordTranslationUsage(result.usage);
        persistUsage(false);
        if (!handleBudgetResult(check)) return;
      }
      sendToTab(activeTabId, {
        type: MSG.SUBTITLE_TRANSLATED,
        id: result.id,
        translatedText: result.translatedText,
        languageCode: result.languageCode,
      });
    },
    onError(err) {
      const classification = isQuotaOrAuthError({ status: err?.status, message: err?.message });
      if (classification.isHardStop) {
        tripQuotaAndStop(classification.reason);
      }
    },
  });

  function startSessionForTab(tabId, options = {}) {
    const preserveSubtitles = Boolean(options.preserveSubtitles);
    const snap = budgetGuard.getSnapshot();
    const uiLang = getUiLang(snap.settings.uiLanguage);
    const useLocalStt = snap.settings.sttProvider === 'openai_compatible';

    if (useLocalStt) {
      if (!String(snap.settings.sttBaseUrl || '').trim()) {
        return { ok: false, error: t(uiLang, 'bgNeedSttBaseUrl') };
      }
    } else if (!snap.settings.apiKey?.trim()) {
      return { ok: false, error: t(uiLang, 'bgNeedGeminiKey') };
    }

    const sourceOnly = snap.settings.displayMode === 'source_only';
    const useUltraLiveTranslate =
      !useLocalStt &&
      !sourceOnly &&
      snap.settings.latencyMode === 'ultra_live_translate' &&
      snap.settings.targetLanguage !== 'custom';

    if (!sourceOnly && !useUltraLiveTranslate) {
      const transCfg = resolveTranslatorConfig(snap.settings);
      if ((transCfg.provider === 'gemini' || transCfg.provider === 'openai' || transCfg.provider === 'claude') && !transCfg.apiKey) {
        return { ok: false, error: t(uiLang, 'bgNeedProviderKey', { provider: transCfg.provider.toUpperCase() }) };
      }
      if (transCfg.provider === 'openai_compatible' && !transCfg.baseUrl) {
        return { ok: false, error: t(uiLang, 'bgNeedBaseUrl') };
      }
    }
    const check = budgetGuard.canProceed();
    if (!check.allowed) {
      sessionState = 'QUOTA_STOPPED';
      return { ok: false, error: check.reason };
    }
    if (!portsByTab.has(tabId)) {
      return { ok: false, error: t(uiLang, 'bgNeedYouTubeTab') };
    }

    // 全域單例獨佔：自動停止先前分頁的會話
    if (activeTabId !== null && activeTabId !== tabId) {
      stopActiveSession('STOPPED', t(uiLang, 'bgTakenOver'));
    } else if (activeSession) {
      stopActiveSession('STOPPED', '');
    }

    activeTabId = tabId;
    sessionState = 'CONNECTING';
    if (!preserveSubtitles) {
      nextSubtitleId = 1;
    }

    const onSessionFinal = ({ text, languageCode }) => {
      if (activeTabId !== tabId) return;
      interimSpecGen += 1;
      interimSpeculator.reset();
      const id = nextSubtitleId++;
      sendToTab(tabId, { type: MSG.SUBTITLE_FINAL, id, text, languageCode });
      const curSettings = budgetGuard.getSnapshot().settings;
      if (curSettings.displayMode !== 'source_only') {
        translationQueue.enqueue({ id, text, languageCode });
      }
    };

    const onSessionStatus = (wsState) => {
      if (activeTabId !== tabId) return;
      if (wsState === 'READY') {
        sessionState = 'ACTIVE';
        sendToTab(tabId, { type: MSG.STATUS_UPDATE, status: 'ACTIVE' });
      } else if (wsState === 'CONNECTING' || wsState === 'ROTATING' || wsState === 'RECONNECTING') {
        sessionState = 'CONNECTING';
        sendToTab(tabId, { type: MSG.STATUS_UPDATE, status: 'CONNECTING' });
      }
    };

    if (useLocalStt) {
      activeSession = createLocalSttSession({
        baseUrl: snap.settings.sttBaseUrl,
        apiKey: snap.settings.sttApiKey,
        model: snap.settings.sttModel,
        fetchImpl,
        onStatusChange: onSessionStatus,
        onFinal: onSessionFinal,
        onQuotaError(err) {
          if (activeTabId !== tabId) return;
          tripQuotaAndStop(err.reason);
        },
        onFatalError(err) {
          if (activeTabId !== tabId) return;
          stopActiveSession('STOPPED', err?.reason || '連線中斷');
        },
      });
    } else {
      activeSession = createLiveTranscribeSession({
        apiKey: snap.settings.apiKey.trim(),
        sessionMode: useUltraLiveTranslate ? 'live_translate' : 'transcribe',
        targetLanguageCode: snap.settings.targetLanguage || 'zh-Hant',
        WebSocketImpl,
        onStatusChange: onSessionStatus,
        onInterim({ text, languageCode }) {
          if (activeTabId !== tabId) return;
          sendToTab(tabId, { type: MSG.SUBTITLE_INTERIM, text, languageCode });
          maybeSpeculateInterim(tabId, text, languageCode);
        },
        onFinal: onSessionFinal,
        onLiveTranslation({ sourceText, targetText, languageCode, turnComplete }) {
          if (activeTabId !== tabId) return;
          if (!turnComplete) {
            if (sourceText) {
              sendToTab(tabId, { type: MSG.SUBTITLE_INTERIM, text: sourceText, languageCode });
            }
            if (targetText) {
              sendToTab(tabId, { type: MSG.SUBTITLE_INTERIM_TRANSLATED, translatedText: targetText });
            }
            return;
          }
          const id = nextSubtitleId++;
          sendToTab(tabId, { type: MSG.SUBTITLE_FINAL, id, text: sourceText || targetText, languageCode });
          if (targetText) {
            sendToTab(tabId, { type: MSG.SUBTITLE_TRANSLATED, id, translatedText: targetText, languageCode });
          }
        },
        onQuotaError(err) {
          if (activeTabId !== tabId) return;
          tripQuotaAndStop(err.reason);
        },
        onFatalError(err) {
          if (activeTabId !== tabId) return;
          stopActiveSession('STOPPED', err?.reason || '連線中斷');
        },
      });
    }

    activeSession.connect();
    const vadSilenceEndMs = snap.settings.latencyMode === 'standard'
      ? AUDIO_CONFIG.SILENCE_END_MS
      : AUDIO_CONFIG.LOW_LATENCY_SILENCE_END_MS;
    sendToTab(tabId, {
      type: MSG.START_SESSION,
      preserveSubtitles,
      vadSilenceEndMs,
      audioFilter: {
        voiceFocusMode: Boolean(snap.settings.voiceFocusMode),
        vadRmsThreshold: clampRmsThreshold(snap.settings.vadRmsThreshold),
      },
      appearance: {
        fontSize: snap.settings.fontSize,
        opacity: snap.settings.opacity,
        displayMode: snap.settings.displayMode || 'bilingual',
        uiLang,
      },
    });
    return { ok: true, status: sessionState };
  }

  async function testApiKey(apiKey, uiLangOverride) {
    const uiLang = getUiLang(uiLangOverride);
    const trimmed = String(apiKey || '').trim();
    if (!trimmed) return { ok: false, error: t(uiLang, 'bgNeedGeminiKey') };
    try {
      const req = buildTranslationRequest({ text: 'Hello', provider: 'gemini' });
      const res = await fetchImpl(req.url, {
        method: 'POST',
        headers: req.headers(trimmed),
        body: JSON.stringify(req.body),
      });
      if (!res.ok) {
        const txt = typeof res.text === 'function' ? await res.text() : '';
        const info = isQuotaOrAuthError({ status: res.status, message: txt });
        return { ok: false, error: info.reason || `HTTP ${res.status}` };
      }
      return { ok: true, message: t(uiLang, 'bgGeminiTestOk') };
    } catch (err) {
      return { ok: false, error: t(uiLang, 'bgNetworkFailed', { err: err?.message || '' }) };
    }
  }

  async function testSttConnection(candidateSettings = {}) {
    const merged = { ...budgetGuard.getSnapshot().settings, ...candidateSettings };
    const uiLang = getUiLang(merged.uiLanguage);
    const endpoint = resolveSttTranscriptionsUrl(merged.sttBaseUrl);
    if (!endpoint) return { ok: false, error: t(uiLang, 'bgNeedSttBaseUrl') };

    try {
      // 送出 0.5 秒靜音 WAV 測試 /audio/transcriptions 端點是否暢通
      const silentWav = encodePcm16ToWav(new Uint8Array(16000), 16000);
      const form = new FormData();
      form.append('file', new Blob([silentWav], { type: 'audio/wav' }), 'ping.wav');
      form.append('model', String(merged.sttModel || '').trim() || 'whisper-1');
      form.append('response_format', 'json');
      const headers = {};
      if (String(merged.sttApiKey || '').trim()) {
        headers.Authorization = `Bearer ${String(merged.sttApiKey).trim()}`;
      }
      const res = await fetchImpl(endpoint, { method: 'POST', headers, body: form });
      if (!res.ok) {
        const txt = typeof res.text === 'function' ? await res.text() : '';
        const info = isQuotaOrAuthError({ status: res.status, message: txt });
        return { ok: false, error: info.reason || `HTTP ${res.status}` };
      }
      return { ok: true, message: t(uiLang, 'bgSttTestOk') };
    } catch (err) {
      return { ok: false, error: t(uiLang, 'bgNetworkFailed', { err: err?.message || '' }) };
    }
  }

  async function testTranslatorConnection(candidateSettings = {}) {
    const merged = { ...budgetGuard.getSnapshot().settings, ...candidateSettings };
    const uiLang = getUiLang(merged.uiLanguage);
    const cfg = resolveTranslatorConfig(merged);
    if (cfg.provider !== 'openai_compatible' && !cfg.apiKey) {
      return { ok: false, error: t(uiLang, 'bgNeedProviderKey', { provider: cfg.provider.toUpperCase() }) };
    }
    if (cfg.provider === 'openai_compatible' && !cfg.baseUrl) {
      return { ok: false, error: t(uiLang, 'bgNeedBaseUrl') };
    }
    try {
      const req = buildTranslationRequest({
        text: 'Hello',
        provider: cfg.provider,
        model: cfg.model,
        baseUrl: cfg.baseUrl,
        targetLanguageLabel: cfg.targetLanguageLabel,
      });
      const res = await fetchImpl(req.url, {
        method: 'POST',
        headers: req.headers(cfg.apiKey),
        body: JSON.stringify(req.body),
      });
      if (!res.ok) {
        const txt = typeof res.text === 'function' ? await res.text() : '';
        const info = isQuotaOrAuthError({ status: res.status, message: txt });
        return { ok: false, error: info.reason || `HTTP ${res.status}` };
      }
      const json = await res.json();
      const parsed = parseTranslationResponse(cfg.provider, json);
      return {
        ok: true,
        message: t(uiLang, 'bgTranslatorTestOk', { model: cfg.model, sample: parsed.text || 'OK' }),
      };
    } catch (err) {
      return { ok: false, error: t(uiLang, 'bgNetworkFailed', { err: err?.message || '' }) };
    }
  }

  function getFullState() {
    const snap = budgetGuard.getSnapshot();
    return {
      activeTabId,
      sessionState,
      ...snap,
    };
  }

  runtime.onConnect.addListener((port) => {
    if (port.name !== MSG.PORT_NAME) return;
    const tabId = port.sender?.tab?.id;
    if (tabId === undefined || tabId === null) return;

    portsByTab.set(tabId, port);

    port.onMessage.addListener((msg) => {
      if (!msg || !msg.type) return;
      if (msg.type === MSG.KEEPALIVE) return;

      // 允許 Chrome Service Worker 休眠重啟後，由背景切回的分頁透過 CLIENT_RESUMED 自動恢復會話
      if (msg.type === MSG.CLIENT_RESUMED && msg.resumeFromBackground) {
        ready.then(() => {
          if (activeTabId !== null && activeTabId !== tabId) return;
          if (activeSession) return;
          const check = budgetGuard.canProceed();
          if (!check.allowed) {
            sessionState = 'QUOTA_STOPPED';
            sendToTab(tabId, { type: MSG.QUOTA_STOPPED, reason: check.reason });
            return;
          }
          startSessionForTab(tabId, { preserveSubtitles: true });
        });
        return;
      }

      if (tabId !== activeTabId) return;

      if (msg.type === MSG.AUDIO_CHUNK) {
        const sent = activeSession?.sendAudioChunk(msg.data);
        if (sent) {
          const check = budgetGuard.recordAudioSeconds(Number(msg.durationSec) || 0.1);
          persistUsage(false);
          handleBudgetResult(check);
        }
        return;
      }

      if (msg.type === MSG.AUDIO_STREAM_END) {
        activeSession?.sendAudioStreamEnd();
        return;
      }

      if (msg.type === MSG.CLIENT_PAUSED) {
        if (msg.disconnectWs && activeSession) {
          activeSession.close();
          activeSession = null;
          sessionState = 'PAUSED';
        }
        return;
      }

      if (msg.type === MSG.CLIENT_RESUMED) {
        if (sessionState === 'PAUSED' && !activeSession) {
          const check = budgetGuard.canProceed();
          if (!check.allowed) {
            stopActiveSession('QUOTA_STOPPED', check.reason);
            return;
          }
          startSessionForTab(tabId, { preserveSubtitles: true });
        }
        return;
      }

      if (msg.type === MSG.STOP_SESSION) {
        stopActiveSession('STOPPED', msg.reason || '已停止翻譯');
      }
    });

    port.onDisconnect.addListener(() => {
      if (portsByTab.get(tabId) === port) {
        portsByTab.delete(tabId);
      }
      if (activeTabId === tabId) {
        stopActiveSession('STOPPED', '分頁已關閉或重新載入');
      }
    });
  });

  async function handlePopupMessage(msg) {
    await ready;
    if (!msg || !msg.type) return undefined;

    switch (msg.type) {
      case MSG.GET_STATE:
        return getFullState();

      case MSG.START_SESSION:
        return startSessionForTab(msg.tabId);

      case MSG.STOP_SESSION:
        stopActiveSession('STOPPED', '已手動停止翻譯');
        return { ok: true, state: getFullState() };

      case MSG.SAVE_SETTINGS: {
        const next = msg.settings || {};
        budgetGuard.updateSettings(next);
        const snap = budgetGuard.getSnapshot();
        await storage.local.set({
          [STORAGE_KEYS.SETTINGS]: snap.settings,
          [STORAGE_KEYS.USAGE]: snap.usage,
        });
        if (activeTabId !== null) {
          sendToTab(activeTabId, {
            type: MSG.APPEARANCE_UPDATE,
            audioFilter: {
              voiceFocusMode: Boolean(snap.settings.voiceFocusMode),
              vadRmsThreshold: clampRmsThreshold(snap.settings.vadRmsThreshold),
            },
            appearance: {
              fontSize: snap.settings.fontSize,
              opacity: snap.settings.opacity,
              displayMode: snap.settings.displayMode || 'bilingual',
              uiLang: getUiLang(snap.settings.uiLanguage),
            },
          });
        }
        return { ok: true, state: getFullState() };
      }

      case MSG.RESET_USAGE: {
        budgetGuard.resetDailyUsage();
        await persistUsage(true);
        if (sessionState === 'QUOTA_STOPPED') sessionState = 'IDLE';
        return { ok: true, state: getFullState() };
      }

      case MSG.UNLOCK_QUOTA: {
        budgetGuard.unlockQuota();
        await persistUsage(true);
        if (sessionState === 'QUOTA_STOPPED') sessionState = 'IDLE';
        return { ok: true, state: getFullState() };
      }

      case MSG.TEST_API_KEY:
        return testApiKey(msg.apiKey, msg.uiLanguage);

      case MSG.TEST_STT:
        return testSttConnection(msg.settings);

      case MSG.TEST_TRANSLATOR:
        return testTranslatorConnection(msg.settings);

      default:
        return undefined;
    }
  }

  runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (typeof sendResponse === 'function') {
      handlePopupMessage(msg)
        .then((res) => sendResponse(res))
        .catch((err) => sendResponse({ ok: false, error: err?.message || '執行錯誤' }));
      return true;
    }
    return handlePopupMessage(msg);
  });

  return {
    ready,
    getFullState,
    stopActiveSession,
  };
}

if (extApi?.runtime?.onConnect && extApi?.storage?.local) {
  createBackgroundController({
    storage: extApi.storage,
    runtime: extApi.runtime,
  });
}
