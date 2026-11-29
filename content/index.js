import { extApi } from '../shared/browser-api.js';
import { MSG } from '../shared/constants.js';
import { createVideoAudioCapture } from './audio-capture.js';
import { createSubtitleOverlay } from './subtitle-overlay.js';

if (extApi?.runtime?.connect && !globalThis.__lbsContentInitialized) {
  globalThis.__lbsContentInitialized = true;

  let port = null;
  let overlay = null;
  let audioCapture = null;
  let activeVideo = null;
  let sessionActive = false;
  let hiddenDisconnectTimer = null;
  let keepaliveTimer = null;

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
    if (!sessionActive || !audioCapture || !activeVideo) return;
    const inPiP = Boolean(document.pictureInPictureElement);
    const hidden = document.hidden && !inPiP;
    const shouldPause = hidden || activeVideo.paused || activeVideo.ended || activeVideo.muted;

    if (shouldPause) {
      audioCapture.pause();
      if (hidden && !hiddenDisconnectTimer) {
        hiddenDisconnectTimer = setTimeout(() => {
          if (sessionActive && document.hidden && !document.pictureInPictureElement) {
            post({ type: MSG.CLIENT_PAUSED, disconnectWs: true });
          }
        }, 30_000);
      }
    } else {
      clearHiddenTimer();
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

  function stopLocalCapture(clearText = false) {
    sessionActive = false;
    clearKeepalive();
    clearHiddenTimer();
    detachVideoListeners();
    audioCapture?.stop();
    if (clearText) overlay?.clear();
  }

  async function startLocalCapture(appearance) {
    const video = document.querySelector('video');
    if (!video) {
      ensureOverlay().showBanner('目前頁面找不到播放中的 YouTube 影片', 'warn');
      post({ type: MSG.STOP_SESSION, reason: '找不到影片元素' });
      return;
    }

    stopLocalCapture(true);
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
      await audioCapture.start(video);
      sessionActive = true;
      startKeepalive();
      syncAudioPauseState();
      ui.showBanner('已啟動即時雙語字幕（自動偵測語言）', 'info');
    } catch (err) {
      stopLocalCapture(false);
      ui.showBanner(`音訊擷取失敗：${err?.message || '未知錯誤'}`, 'error');
      post({ type: MSG.STOP_SESSION, reason: '音訊擷取失敗' });
    }
  }

  function connectPort() {
    port = extApi.runtime.connect({ name: MSG.PORT_NAME });

    port.onMessage.addListener((msg) => {
      if (!msg?.type) return;
      switch (msg.type) {
        case MSG.START_SESSION:
          startLocalCapture(msg.appearance);
          break;
        case MSG.SUBTITLE_INTERIM:
          ensureOverlay().setInterim(msg.text, msg.languageCode);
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
          stopLocalCapture(false);
          ensureOverlay().showBanner(
            msg.reason || '已達 API 額度上限，已自動停止翻譯以避免額外費用',
            'error',
          );
          break;
        case MSG.STATUS_UPDATE:
          if (msg.status === 'STOPPED') {
            stopLocalCapture(false);
            if (msg.reason) ensureOverlay().showBanner(msg.reason, 'info');
          }
          break;
        case MSG.APPEARANCE_UPDATE:
          if (overlay && msg.appearance) overlay.setAppearance(msg.appearance);
          break;
        default:
          break;
      }
    });

    port.onDisconnect.addListener(() => {
      stopLocalCapture(false);
      port = null;
      // 背景 Service Worker 重啟後自動重掛 Port，等待下次手動啟動
      setTimeout(() => {
        if (!port) connectPort();
      }, 1500);
    });
  }

  document.addEventListener('visibilitychange', syncAudioPauseState);
  window.addEventListener('yt-navigate-finish', () => {
    if (sessionActive) {
      stopLocalCapture(true);
      post({ type: MSG.STOP_SESSION, reason: '已切換影片，自動停止翻譯以節省額度' });
    }
  });

  connectPort();
}
