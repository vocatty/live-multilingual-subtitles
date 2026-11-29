import { extApi } from '../shared/browser-api.js';
import { AUDIO_CONFIG, MSG } from '../shared/constants.js';
import { resolveUiLanguage, t } from '../shared/i18n.js';
import {
  detectSite,
  findPlayerContainer,
  findPrimaryVideo,
} from '../shared/site-adapter.js';
import { createVideoAudioCapture } from './audio-capture.js';
import { createSubtitleOverlay } from './subtitle-overlay.js';
import { createPlayerSessionGuard } from './player-guard.js';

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
  let currentVadSilenceEndMs = undefined;
  let currentAudioFilter = {
    voiceFocusMode: false,
    vadRmsThreshold: AUDIO_CONFIG.RMS_THRESHOLD,
  };
  let captureSeq = 0;

  let mutationObserver = null;
  let reconcileDebounceTimer = null;
  let reconcilePollTimer = null;
  let playerObserversAttached = false;

  const VIDEO_EVENTS = ['pause', 'play', 'ended', 'emptied', 'volumechange'];
  const VIDEO_RECONCILE_EVENTS = ['playing', 'loadeddata', 'emptied'];

  function getCurrentSite() {
    return detectSite(location.href);
  }

  function ensureOverlay(playerOverride = null) {
    const site = getCurrentSite();
    const player = playerOverride || findPlayerContainer(document, site, activeVideo || findPrimaryVideo(document, site)) || document.body;
    if (!overlay) {
      overlay = createSubtitleOverlay(player);
    } else {
      overlay.attachTo(player);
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

  function ensureAudioCapture() {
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
    return audioCapture;
  }

  function detachVideoListeners() {
    if (!activeVideo) return;
    for (const evt of VIDEO_EVENTS) {
      activeVideo.removeEventListener(evt, syncAudioPauseState);
    }
    for (const evt of VIDEO_RECONCILE_EVENTS) {
      activeVideo.removeEventListener(evt, scheduleReconcile);
    }
  }

  function attachVideoListeners(video) {
    if (!video) return;
    for (const evt of VIDEO_EVENTS) {
      video.addEventListener(evt, syncAudioPauseState);
    }
    for (const evt of VIDEO_RECONCILE_EVENTS) {
      video.addEventListener(evt, scheduleReconcile);
    }
  }

  const playerGuard = createPlayerSessionGuard({
    getSite: getCurrentSite,
    getHref: () => location.href,
    getDocument: () => document,
    getActiveVideo: () => activeVideo,
    setActiveVideo: (video) => { activeVideo = video; },
    isUserWantedActive: () => userWantedActive,
    isSessionActive: () => sessionActive,
    isWsPausedInBackground: () => wsPausedInBackground,
    setWsPausedInBackground: (val) => { wsPausedInBackground = Boolean(val); },
    hasPort: () => Boolean(port),
    isTabHidden: () => Boolean(document.hidden && !document.pictureInPictureElement),
    onAttachOverlay: (player) => {
      if (overlay) overlay.attachTo(player);
    },
    onShowBanner: (key, level) => {
      ensureOverlay().showBanner(t(currentUiLang, key), level);
    },
    onPauseAudio: () => {
      audioCapture?.pause();
    },
    onSyncPauseState: () => {
      syncAudioPauseState();
    },
    onRebindVideo: async (nextVideo) => {
      const seq = ++captureSeq;
      detachVideoListeners();
      activeVideo = nextVideo;
      attachVideoListeners(activeVideo);
      try {
        await ensureAudioCapture().start(activeVideo, {
          silenceEndMs: currentVadSilenceEndMs,
          ...currentAudioFilter,
        });
        if (seq !== captureSeq || !userWantedActive) {
          return false;
        }
        sessionActive = true;
        startKeepalive();
        return true;
      } catch (err) {
        if (seq !== captureSeq) return false;
        stopLocalCapture(false, true);
        const msgText = t(currentUiLang, 'overlayCaptureFailed', { err: err?.message || '' });
        ensureOverlay().showBanner(msgText, 'error');
        post({ type: MSG.STOP_SESSION, reason: msgText });
        return false;
      }
    },
    onDisconnectForLongAd: () => {
      clearKeepalive();
      post({ type: MSG.CLIENT_PAUSED, disconnectWs: true });
    },
    onRequestResumeFromBackground: () => {
      clearHiddenTimer();
      if (!port) connectPort();
      post({ type: MSG.CLIENT_RESUMED, resumeFromBackground: true });
    },
    onNavStop: () => {
      stopLocalCapture(true, true);
      post({ type: MSG.STOP_SESSION, reason: t(currentUiLang, 'overlayNavStopped') });
    },
    onMissingVideoTimeout: () => {
      stopLocalCapture(false, true);
      const reason = t(currentUiLang, 'overlayNoVideo');
      ensureOverlay().showBanner(reason, 'warn');
      post({ type: MSG.STOP_SESSION, reason });
    },
  });

  function scheduleReconcile() {
    if (!sessionActive && !userWantedActive) return;
    if (reconcileDebounceTimer) return;
    reconcileDebounceTimer = setTimeout(() => {
      reconcileDebounceTimer = null;
      playerGuard.reconcile();
    }, 150);
  }

  function handleContainerChange() {
    if (!sessionActive && !userWantedActive) return;
    ensureOverlay();
    scheduleReconcile();
  }

  function handlePopState() {
    if (!sessionActive && !userWantedActive) return;
    playerGuard.reconcile();
  }

  function startPlayerObservers() {
    if (playerObserversAttached) return;
    playerObserversAttached = true;

    if (typeof MutationObserver === 'function' && document.body) {
      mutationObserver = new MutationObserver((records) => {
        const overlayRoot = document.querySelector('#lbs-subtitle-root');
        const hasExternalMutation = records.some((rec) => {
          const target = rec?.target;
          return !(overlayRoot && target && overlayRoot.contains(target));
        });
        if (hasExternalMutation) {
          scheduleReconcile();
        }
      });
      mutationObserver.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class', 'style', 'hidden', 'data-a-target'],
      });
    }

    document.addEventListener('fullscreenchange', handleContainerChange);
    window.addEventListener('resize', handleContainerChange);
    window.addEventListener('popstate', handlePopState);
    reconcilePollTimer = setInterval(() => {
      if (sessionActive || userWantedActive) {
        playerGuard.reconcile();
      }
    }, 1000);
  }

  function stopPlayerObservers() {
    playerObserversAttached = false;
    if (mutationObserver) {
      mutationObserver.disconnect();
      mutationObserver = null;
    }
    if (reconcileDebounceTimer) {
      clearTimeout(reconcileDebounceTimer);
      reconcileDebounceTimer = null;
    }
    if (reconcilePollTimer) {
      clearInterval(reconcilePollTimer);
      reconcilePollTimer = null;
    }
    document.removeEventListener('fullscreenchange', handleContainerChange);
    window.removeEventListener('resize', handleContainerChange);
    window.removeEventListener('popstate', handlePopState);
  }

  function syncAudioPauseState() {
    const inPiP = Boolean(document.pictureInPictureElement);
    const hidden = document.hidden && !inPiP;

    // 廣告播放或背景重連等待 START_SESSION 期間由 playerGuard 控管，不搶先送音或重複發送恢復訊號
    if (playerGuard.isAdPaused() || playerGuard.isResumeInFlight()) {
      audioCapture?.pause();
      return;
    }

    // 使用者從背景切回時，即使先前 Service Worker 已休眠斷開 Port，仍自動重連恢復並保留字幕
    if (!hidden && userWantedActive && (wsPausedInBackground || !port)) {
      const video = activeVideo?.isConnected ? activeVideo : findPrimaryVideo(document, getCurrentSite());
      if (video && !video.paused && !video.ended && !video.muted) {
        clearHiddenTimer();
        playerGuard.markResumeInFlight();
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

  function stopLocalCapture(clearText = false, clearUserIntent = true) {
    captureSeq += 1;
    sessionActive = false;
    if (clearUserIntent) {
      userWantedActive = false;
      wsPausedInBackground = false;
      stopPlayerObservers();
      playerGuard.stop();
    }
    clearKeepalive();
    clearHiddenTimer();
    detachVideoListeners();
    activeVideo = null;
    audioCapture?.stop();
    if (clearText) overlay?.clear();
  }

  async function startLocalCapture(
    appearance,
    preserveSubtitles = false,
    vadSilenceEndMs = undefined,
    audioFilter = undefined,
  ) {
    if (appearance?.uiLang) currentUiLang = appearance.uiLang;
    currentVadSilenceEndMs = vadSilenceEndMs;
    if (audioFilter) {
      currentAudioFilter = { ...currentAudioFilter, ...audioFilter };
    }
    playerGuard.clearResumeInFlight();

    stopLocalCapture(!preserveSubtitles, false);
    const seq = ++captureSeq;

    const guardStart = playerGuard.beginSession();
    const ui = ensureOverlay(guardStart.player);
    if (appearance) ui.setAppearance(appearance);

    // 前置廣告當下啟動：延後首次 <video> 綁定，等廣告結束由 playerGuard 自動開翻
    if (guardStart.deferredForAd) {
      sessionActive = true;
      userWantedActive = true;
      wsPausedInBackground = false;
      startKeepalive();
      startPlayerObservers();
      return;
    }

    const video = guardStart.video || findPrimaryVideo(document, getCurrentSite());
    if (!video) {
      playerGuard.stop();
      ui.showBanner(t(currentUiLang, 'overlayNoVideo'), 'warn');
      post({ type: MSG.STOP_SESSION, reason: t(currentUiLang, 'overlayNoVideo') });
      return;
    }

    activeVideo = video;
    attachVideoListeners(activeVideo);

    try {
      await ensureAudioCapture().start(video, {
        silenceEndMs: currentVadSilenceEndMs,
        ...currentAudioFilter,
      });
      if (seq !== captureSeq) return;
      sessionActive = true;
      userWantedActive = true;
      wsPausedInBackground = false;
      startKeepalive();
      startPlayerObservers();
      syncAudioPauseState();
      if (!preserveSubtitles) {
        ui.showBanner(t(currentUiLang, 'overlayStartedBanner'), 'info');
      }
    } catch (err) {
      if (seq !== captureSeq) return;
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
          startLocalCapture(
            msg.appearance,
            Boolean(msg.preserveSubtitles),
            msg.vadSilenceEndMs,
            msg.audioFilter,
          );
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
          if (msg.audioFilter) {
            currentAudioFilter = { ...currentAudioFilter, ...msg.audioFilter };
            audioCapture?.updateAudioFilter(currentAudioFilter);
          }
          break;
        default:
          break;
      }
    });

    port.onDisconnect.addListener(() => {
      port = null;
      // 若為背景暫停或長廣告休眠期間 Service Worker 休眠斷線，保留 userWantedActive 等恢復
      if (userWantedActive && (wsPausedInBackground || playerGuard.isAdPaused())) {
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
