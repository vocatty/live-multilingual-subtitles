import { extApi } from '../shared/browser-api.js';
import { MSG } from '../shared/constants.js';
import { resolveUiLanguage, t } from '../shared/i18n.js';
import { createVideoAudioCapture } from './audio-capture.js';
import { createSubtitleOverlay } from './subtitle-overlay.js';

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
