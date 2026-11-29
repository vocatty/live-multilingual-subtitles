import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlayerSessionGuard } from '../content/player-guard.js';

function createFakeEl({ classes = [], attrs = {}, parent = null, paused = false, isConnected = true } = {}) {
  const el = {
    paused,
    ended: false,
    muted: false,
    isConnected,
    clientWidth: 1280,
    clientHeight: 720,
    parentElement: parent,
    children: [],
    style: {},
    hidden: false,
    getBoundingClientRect() {
      return { width: this.clientWidth, height: this.clientHeight };
    },
    matches(selector) {
      if (selector.startsWith('.')) return classes.includes(selector.slice(1));
      const m = selector.match(/^\[([^=\]]+)="([^"]+)"\]$/);
      if (m) return attrs[m[1]] === m[2];
      return false;
    },
    closest(selector) {
      let cur = this;
      while (cur) {
        if (cur.matches?.(selector)) return cur;
        cur = cur.parentElement;
      }
      return null;
    },
    contains(target) {
      let cur = target;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentElement;
      }
      return false;
    },
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    },
    querySelectorAll(selector) {
      const out = [];
      const walk = (n) => {
        for (const c of n.children || []) {
          if (c.matches?.(selector)) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    },
  };
  if (parent) parent.children.push(el);
  return el;
}

function createHarness({ site = 'twitch', href = 'https://www.twitch.tv/shroud' } = {}) {
  let nowMs = 1_000_000;
  let nextTimerId = 1;
  const timers = new Map();

  const body = createFakeEl({ classes: ['body'] });
  let container = createFakeEl({ classes: ['video-player__container'], parent: body });
  let currentVideo = createFakeEl({ parent: container });
  let adNode = null;
  let activeVideo = null;
  let userWantedActive = true;
  let sessionActive = true;
  let wsPausedInBackground = false;
  let hasPort = true;
  let tabHidden = false;
  let currentHref = href;
  let fullscreenElement = null;

  const events = {
    attachedContainers: [],
    banners: [],
    pauseAudioCalls: 0,
    syncPauseCalls: 0,
    reboundVideos: [],
    disconnectForLongAdCalls: 0,
    resumeFromBgCalls: 0,
    navStopCalls: 0,
    missingVideoTimeoutCalls: 0,
  };

  const doc = {
    body,
    get fullscreenElement() {
      return fullscreenElement;
    },
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    },
    querySelectorAll(sel) {
      if (sel.endsWith(' video') || sel === 'video') {
        return currentVideo ? [currentVideo] : [];
      }
      return body.querySelectorAll(sel);
    },
  };

  const guard = createPlayerSessionGuard({
    getSite: () => site,
    getHref: () => currentHref,
    getDocument: () => doc,
    getActiveVideo: () => activeVideo,
    setActiveVideo: (v) => { activeVideo = v; },
    isUserWantedActive: () => userWantedActive,
    isSessionActive: () => sessionActive,
    isWsPausedInBackground: () => wsPausedInBackground,
    setWsPausedInBackground: (v) => { wsPausedInBackground = v; },
    hasPort: () => hasPort,
    isTabHidden: () => tabHidden,
    onAttachOverlay: (player) => events.attachedContainers.push(player),
    onShowBanner: (key, level) => events.banners.push({ key, level }),
    onPauseAudio: () => { events.pauseAudioCalls += 1; },
    onSyncPauseState: () => { events.syncPauseCalls += 1; },
    onRebindVideo: async (video) => {
      events.reboundVideos.push(video);
      activeVideo = video;
    },
    onDisconnectForLongAd: () => {
      events.disconnectForLongAdCalls += 1;
      wsPausedInBackground = true;
    },
    onRequestResumeFromBackground: () => {
      events.resumeFromBgCalls += 1;
    },
    onNavStop: () => {
      events.navStopCalls += 1;
      sessionActive = false;
      userWantedActive = false;
    },
    onMissingVideoTimeout: () => {
      events.missingVideoTimeoutCalls += 1;
      sessionActive = false;
      userWantedActive = false;
    },
    now: () => nowMs,
    setTimer: (fn, delay) => {
      const id = nextTimerId++;
      timers.set(id, { fn, runAt: nowMs + delay });
      return id;
    },
    clearTimer: (id) => {
      timers.delete(id);
    },
  });

  function setAd(active) {
    if (active && !adNode) {
      adNode = createFakeEl({ attrs: { 'data-a-target': 'video-ad-countdown' }, parent: container });
    } else if (!active && adNode) {
      container.children = container.children.filter((c) => c !== adNode);
      adNode.isConnected = false;
      adNode = null;
    }
  }

  function advanceTime(ms) {
    nowMs += ms;
    for (const [id, item] of Array.from(timers.entries())) {
      if (item.runAt <= nowMs) {
        timers.delete(id);
        item.fn();
      }
    }
  }

  return {
    guard,
    events,
    get container() { return container; },
    set container(next) { container = next; },
    get currentVideo() { return currentVideo; },
    set currentVideo(next) { currentVideo = next; },
    setActiveVideo(v) { activeVideo = v; },
    setHref(h) { currentHref = h; },
    setFullscreen(el) { fullscreenElement = el; },
    setTabHidden(h) { tabHidden = h; },
    setHasPort(p) { hasPort = p; },
    setAd,
    advanceTime,
    body,
  };
}

test('Review Focus #1：前置廣告當下啟動延後首次綁定，廣告結束自動綁定實況影片開翻', async () => {
  const h = createHarness();
  h.setAd(true);

  const startRes = h.guard.beginSession();
  assert.equal(startRes.deferredForAd, true);
  assert.equal(h.guard.isAdPaused(), true);
  assert.equal(h.events.reboundVideos.length, 0);
  assert.equal(h.events.banners.at(-1)?.key, 'overlayAdPaused');

  // 廣告結束並換成實況影片
  h.setAd(false);
  const liveVideo = createFakeEl({ parent: h.container });
  h.currentVideo = liveVideo;

  await h.guard.reconcile();
  assert.equal(h.guard.isAdPaused(), false);
  assert.deepEqual(h.events.reboundVideos, [liveVideo]);
  assert.ok(h.events.syncPauseCalls >= 1);
});

test('中場廣告替換 <video> 後自動續翻，不斷線且不觸發換頁停機', async () => {
  const h = createHarness();
  const video1 = h.currentVideo;
  h.setActiveVideo(video1);
  const startRes = h.guard.beginSession();
  assert.equal(startRes.deferredForAd, false);

  // 進入中場廣告
  h.setAd(true);
  await h.guard.reconcile();
  assert.equal(h.guard.isAdPaused(), true);
  assert.equal(h.events.pauseAudioCalls, 1);
  assert.equal(h.events.disconnectForLongAdCalls, 0);

  // 10 秒後廣告結束，Twitch 銷毀 video1 並建立 video2
  h.advanceTime(10_000);
  video1.isConnected = false;
  const video2 = createFakeEl({ parent: h.container });
  h.currentVideo = video2;
  h.setAd(false);

  await h.guard.reconcile();
  assert.equal(h.guard.isAdPaused(), false);
  assert.deepEqual(h.events.reboundVideos, [video2]);
  assert.equal(h.events.navStopCalls, 0);
  assert.equal(h.events.disconnectForLongAdCalls, 0);
});

test('Review Focus #2：長廣告逾 30 秒休眠後結束且更換 <video>，連發 reconcile 不得搶先重綁或過早清 wsPaused，僅送一次 CLIENT_RESUMED', async () => {
  const h = createHarness();
  const video1 = h.currentVideo;
  h.setActiveVideo(video1);
  h.guard.beginSession();

  h.setAd(true);
  await h.guard.reconcile();
  h.advanceTime(30_000);
  assert.equal(h.events.disconnectForLongAdCalls, 1);

  // 廣告結束且 Twitch 換成全新 video2，同時連線重建（模擬 onRequestResumeFromBackground 會 connectPort）
  video1.isConnected = false;
  const video2 = createFakeEl({ parent: h.container });
  h.currentVideo = video2;
  h.setAd(false);

  await h.guard.reconcile();
  await h.guard.reconcile();
  assert.equal(h.events.resumeFromBgCalls, 1);
  assert.equal(h.events.reboundVideos.length, 0, '等待背景 START_SESSION 期間不可搶先 onRebindVideo');
  assert.equal(h.guard.isResumeInFlight(), true);

  // 超過 10 秒仍未收到 START_SESSION 時安全逾時解鎖允許再次嘗試
  h.advanceTime(10_000);
  assert.equal(h.guard.isResumeInFlight(), false);

  // 收到背景 START_SESSION 後解除鎖定
  await h.guard.reconcile();
  assert.equal(h.events.resumeFromBgCalls, 2);
  h.guard.clearResumeInFlight();
  assert.equal(h.guard.isResumeInFlight(), false);
});

test('onRebindVideo 失敗時不得將失效 <video> 回填為 activeVideo 或呼叫 onSyncPauseState', async () => {
  const h = createHarness();
  const video1 = h.currentVideo;
  let activeRef = video1;
  let syncCalls = 0;

  const doc = {
    body: h.body,
    fullscreenElement: null,
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
    querySelectorAll(sel) {
      if (sel.endsWith(' video') || sel === 'video') return [video2];
      return h.body.querySelectorAll(sel);
    },
  };
  const video2 = createFakeEl({ parent: h.container });
  video1.isConnected = false;

  const guard = createPlayerSessionGuard({
    getSite: () => 'twitch',
    getHref: () => 'https://www.twitch.tv/shroud',
    getDocument: () => doc,
    getActiveVideo: () => activeRef,
    setActiveVideo: (v) => { activeRef = v; },
    isUserWantedActive: () => true,
    isSessionActive: () => true,
    isWsPausedInBackground: () => false,
    setWsPausedInBackground: () => {},
    hasPort: () => true,
    isTabHidden: () => false,
    onAttachOverlay: () => {},
    onShowBanner: () => {},
    onPauseAudio: () => {},
    onSyncPauseState: () => { syncCalls += 1; },
    onRebindVideo: async () => {
      activeRef = null;
      return false;
    },
    onDisconnectForLongAd: () => {},
    onRequestResumeFromBackground: () => {},
    onNavStop: () => {},
    onMissingVideoTimeout: () => {},
  });

  guard.beginSession();
  await guard.reconcile();
  assert.equal(activeRef, null, '重綁失敗後 activeVideo 應維持 null');
  assert.equal(syncCalls, 0, '重綁失敗後不應呼叫 onSyncPauseState');
});

test('Review Focus #3：切換瞬間短暫無 <video> 於 15 秒寬限期內自動續翻，逾 15 秒才停機', async () => {
  const h = createHarness();
  const video1 = h.currentVideo;
  h.setActiveVideo(video1);
  h.guard.beginSession();

  // 切換瞬間暫時找不到 video
  video1.isConnected = false;
  h.currentVideo = null;
  await h.guard.reconcile();
  assert.equal(h.events.missingVideoTimeoutCalls, 0);
  assert.equal(h.events.pauseAudioCalls, 1);

  // 5 秒後新 video 出現 -> 自動接回不停機
  h.advanceTime(5_000);
  const video2 = createFakeEl({ parent: h.container });
  h.currentVideo = video2;
  await h.guard.reconcile();
  assert.deepEqual(h.events.reboundVideos, [video2]);
  assert.equal(h.events.missingVideoTimeoutCalls, 0);

  // 再次遺失超過 15 秒 -> 觸發超時停機
  video2.isConnected = false;
  h.currentVideo = null;
  await h.guard.reconcile();
  h.advanceTime(15_001);
  await h.guard.reconcile();
  assert.equal(h.events.missingVideoTimeoutCalls, 1);
});

test('Twitch SPA 同頻道參數變動不誤停，切換頻道或目錄頁立即停機；劇院／全螢幕切換即時同步容器', async () => {
  const h = createHarness({ site: 'twitch', href: 'https://www.twitch.tv/shroud' });
  h.setActiveVideo(h.currentVideo);
  h.guard.beginSession();

  // 同頻道 query 變動 + 切換劇院模式容器
  h.setHref('https://www.twitch.tv/shroud?referrer=raid');
  const theatre = createFakeEl({
    classes: ['video-player__container', 'video-player__container--theatre'],
    parent: h.body,
  });
  h.currentVideo.parentElement = theatre;
  theatre.children.push(h.currentVideo);

  await h.guard.reconcile();
  assert.equal(h.events.navStopCalls, 0);
  assert.equal(h.events.attachedContainers.at(-1), theatre);

  // 切至另一個頻道 -> 立即停機
  h.setHref('https://www.twitch.tv/faker');
  await h.guard.reconcile();
  assert.equal(h.events.navStopCalls, 1);
});
