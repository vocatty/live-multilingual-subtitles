import {
  findPlayerContainer,
  findPrimaryVideo,
  getNavigationKey,
  isAdPlaying,
} from '../shared/site-adapter.js';

const GUARD_LONG_AD_DISCONNECT_MS = 30_000;
const GUARD_MISSING_VIDEO_GRACE_MS = 15_000;
const GUARD_RESUME_TIMEOUT_MS = 10_000;

export function createPlayerSessionGuard({
  getSite,
  getHref,
  getDocument,
  getActiveVideo,
  setActiveVideo,
  isUserWantedActive,
  isSessionActive,
  isWsPausedInBackground,
  setWsPausedInBackground,
  hasPort,
  isTabHidden,
  onAttachOverlay,
  onShowBanner,
  onPauseAudio,
  onSyncPauseState,
  onRebindVideo,
  onDisconnectForLongAd,
  onRequestResumeFromBackground,
  onNavStop,
  onMissingVideoTimeout,
  now = () => Date.now(),
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
}) {
  let sessionNavKey = '';
  let adPaused = false;
  let adDisconnectTimer = null;
  let resumeTimeoutTimer = null;
  let missingVideoSince = null;
  let rebindInFlight = false;
  let resumeInFlight = false;

  function clearAdDisconnectTimer() {
    if (adDisconnectTimer !== null) {
      clearTimer(adDisconnectTimer);
      adDisconnectTimer = null;
    }
  }

  function clearResumeTimeoutTimer() {
    if (resumeTimeoutTimer !== null) {
      clearTimer(resumeTimeoutTimer);
      resumeTimeoutTimer = null;
    }
  }

  function armResumeInFlight() {
    resumeInFlight = true;
    clearResumeTimeoutTimer();
    resumeTimeoutTimer = setTimer(() => {
      resumeTimeoutTimer = null;
      resumeInFlight = false;
    }, GUARD_RESUME_TIMEOUT_MS);
  }

  function enterAdPaused() {
    if (!adPaused) {
      adPaused = true;
      onPauseAudio?.();
      onShowBanner?.('overlayAdPaused', 'info');
    }
    if (adDisconnectTimer === null && !isWsPausedInBackground?.()) {
      adDisconnectTimer = setTimer(() => {
        adDisconnectTimer = null;
        if (adPaused && isUserWantedActive?.() && !isWsPausedInBackground?.()) {
          setWsPausedInBackground?.(true);
          onDisconnectForLongAd?.();
        }
      }, GUARD_LONG_AD_DISCONNECT_MS);
    }
  }

  return {
    beginSession() {
      const site = getSite?.() || null;
      const doc = getDocument?.();
      sessionNavKey = getNavigationKey(getHref?.() || '', site);
      missingVideoSince = null;
      resumeInFlight = false;
      clearResumeTimeoutTimer();

      const video = findPrimaryVideo(doc, site);
      const player = findPlayerContainer(doc, site, video);
      if (player) onAttachOverlay?.(player);

      if (isAdPlaying(doc, site, player)) {
        enterAdPaused();
        return { deferredForAd: true, player, video };
      }

      adPaused = false;
      clearAdDisconnectTimer();
      return { deferredForAd: false, player, video };
    },

    async reconcile() {
      if (!isUserWantedActive?.() && !isSessionActive?.()) return;

      const site = getSite?.() || null;
      const doc = getDocument?.();
      const href = getHref?.() || '';

      // 步驟 A：Twitch SPA 換頁自動停機（同頻道 query/hash 變動不誤停）
      if (site === 'twitch' && sessionNavKey) {
        const nextNavKey = getNavigationKey(href, site);
        if (nextNavKey && nextNavKey !== sessionNavKey) {
          this.stop();
          onNavStop?.();
          return;
        }
      }

      // 步驟 B：同步劇院／全螢幕／標準播放器容器
      const currentActiveVideo = getActiveVideo?.() || null;
      const candidateVideo = findPrimaryVideo(doc, site);
      const player = findPlayerContainer(doc, site, candidateVideo || currentActiveVideo);
      if (player) onAttachOverlay?.(player);

      // 步驟 C：Twitch 廣告暫停與長廣告休眠保護
      if (isAdPlaying(doc, site, player)) {
        missingVideoSince = null;
        enterAdPaused();
        return;
      }

      const wasAdPaused = adPaused;
      if (adPaused) {
        adPaused = false;
        clearAdDisconnectTimer();
      }

      // 步驟 D：<video> 遺失寬限期與自動重綁／續翻
      if (!candidateVideo) {
        onPauseAudio?.();
        if (missingVideoSince === null) {
          missingVideoSince = now();
          return;
        }
        if (now() - missingVideoSince >= GUARD_MISSING_VIDEO_GRACE_MS) {
          this.stop();
          onMissingVideoTimeout?.();
        }
        return;
      }
      missingVideoSince = null;

      // 正在等待背景回應 START_SESSION 時，禁止繞過鎖搶先重綁或重複發送恢復請求
      if (resumeInFlight) return;

      // 若背景因長廣告或背景分頁休眠／斷線，於前景有聲播放時觸發防重入重連
      // 不提前清除 wsPausedInBackground，待收到新 START_SESSION 時才重置以防中途 SW 斷線誤停
      if ((isWsPausedInBackground?.() || !hasPort?.()) && !isTabHidden?.()) {
        if (!candidateVideo.paused && !candidateVideo.ended && !candidateVideo.muted) {
          armResumeInFlight();
          onRequestResumeFromBackground?.();
        }
        return;
      }

      const needsRebind =
        candidateVideo !== currentActiveVideo ||
        Boolean(currentActiveVideo && currentActiveVideo.isConnected === false);

      if (needsRebind) {
        if (rebindInFlight) return;
        rebindInFlight = true;
        try {
          const ok = await onRebindVideo?.(candidateVideo);
          if (ok !== false && (isUserWantedActive?.() || isSessionActive?.())) {
            setActiveVideo?.(candidateVideo);
            onSyncPauseState?.();
          }
        } catch {
          // 錯誤由呼叫端 onRebindVideo 負責處置，不回填失效 activeVideo
        } finally {
          rebindInFlight = false;
        }
        return;
      }

      if (wasAdPaused) {
        onSyncPauseState?.();
      }
    },

    isAdPaused() {
      return adPaused;
    },

    isResumeInFlight() {
      return resumeInFlight;
    },

    markResumeInFlight() {
      armResumeInFlight();
    },

    clearResumeInFlight() {
      resumeInFlight = false;
      clearResumeTimeoutTimer();
    },

    stop() {
      sessionNavKey = '';
      adPaused = false;
      missingVideoSince = null;
      rebindInFlight = false;
      resumeInFlight = false;
      clearAdDisconnectTimer();
      clearResumeTimeoutTimer();
    },
  };
}
