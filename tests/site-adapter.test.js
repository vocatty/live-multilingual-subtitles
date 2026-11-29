import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectSite,
  isSupportedSiteUrl,
  getNavigationKey,
  findPrimaryVideo,
  findPlayerContainer,
  isAdPlaying,
} from '../shared/site-adapter.js';

function createFakeElement({
  id = '',
  classes = [],
  attrs = {},
  style = {},
  hidden = false,
  width = 1280,
  height = 720,
  paused = false,
  isConnected = true,
  parent = null,
} = {}) {
  const el = {
    id,
    hidden,
    style,
    paused,
    isConnected,
    clientWidth: width,
    clientHeight: height,
    parentElement: parent,
    children: [],
    getBoundingClientRect() {
      return { width: this.clientWidth, height: this.clientHeight };
    },
    matches(selector) {
      if (selector.startsWith('#')) return this.id === selector.slice(1);
      if (selector.startsWith('.')) return classes.includes(selector.slice(1));
      const attrMatch = selector.match(/^\[([^=\]]+)="([^"]+)"\]$/);
      if (attrMatch) return attrs[attrMatch[1]] === attrMatch[2];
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
      const results = [];
      const visit = (node) => {
        for (const child of node.children || []) {
          if (child.matches?.(selector)) results.push(child);
          visit(child);
        }
      };
      visit(this);
      return results;
    },
  };
  if (parent) parent.children.push(el);
  return el;
}

test('detectSite 與 isSupportedSiteUrl 僅放行 YouTube 與 www.twitch.tv，拒絕非支援子網域', () => {
  assert.equal(detectSite('https://www.youtube.com/watch?v=abc123'), 'youtube');
  assert.equal(detectSite('https://www.youtube.com/live/xyz'), 'youtube');
  assert.equal(detectSite('https://www.twitch.tv/shroud'), 'twitch');
  assert.equal(detectSite('https://www.twitch.tv/videos/123456789'), 'twitch');
  assert.equal(isSupportedSiteUrl('https://www.twitch.tv/shroud'), true);
  assert.equal(isSupportedSiteUrl('https://www.youtube.com/watch?v=abc'), true);

  // Review Focus #5: 非支援子網域與非 HTTPS 皆拒絕
  for (const bad of [
    'https://clips.twitch.tv/SomeClip',
    'https://m.twitch.tv/shroud',
    'https://player.twitch.tv/?channel=shroud',
    'http://www.twitch.tv/shroud',
    'https://example.com/watch',
    '',
    null,
    'not-a-url',
  ]) {
    assert.equal(detectSite(bad), null, `不應支援 ${bad}`);
    assert.equal(isSupportedSiteUrl(bad), false, `不應放行 ${bad}`);
  }
});

test('getNavigationKey 對 Twitch 忽略 query/hash/尾斜線與大小寫，切頻道或目錄頁才變動', () => {
  const base = getNavigationKey('https://www.twitch.tv/shroud', 'twitch');
  assert.equal(base, '/shroud');
  assert.equal(getNavigationKey('https://www.twitch.tv/Shroud/?referrer=raid#chat', 'twitch'), base);
  assert.notEqual(getNavigationKey('https://www.twitch.tv/faker', 'twitch'), base);
  assert.notEqual(getNavigationKey('https://www.twitch.tv/directory', 'twitch'), base);
  assert.equal(getNavigationKey('https://www.twitch.tv/videos/987654?t=01h02m', 'twitch'), '/videos/987654');

  const ytA = getNavigationKey('https://www.youtube.com/watch?v=aaa&t=30s', 'youtube');
  assert.equal(ytA, '/watch?v=aaa');
  assert.equal(getNavigationKey('https://www.youtube.com/watch?v=aaa', 'youtube'), ytA);
  assert.notEqual(getNavigationKey('https://www.youtube.com/watch?v=bbb', 'youtube'), ytA);
});

test('findPrimaryVideo 在 Twitch 多 <video> 場景排除隱藏與暫停縮圖，選出劇院播放中主影片', () => {
  const hiddenPreview = createFakeElement({ style: { display: 'none' }, width: 1280, height: 720, paused: false });
  const zeroVideo = createFakeElement({ width: 0, height: 0, paused: false });
  const miniPaused = createFakeElement({ width: 320, height: 180, paused: true });
  const theatrePlaying = createFakeElement({ width: 1280, height: 720, paused: false });

  const fakeDoc = {
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    },
    querySelectorAll(sel) {
      if (sel === '.video-player__container--theatre video') return [hiddenPreview, theatrePlaying];
      if (sel === 'video') return [hiddenPreview, zeroVideo, miniPaused, theatrePlaying];
      return [];
    },
  };

  assert.equal(findPrimaryVideo(fakeDoc, 'twitch'), theatrePlaying);

  // 高優先序選擇器僅有不可見殘留 <video> 時，必須繼續往下找到可見播放中的主影片
  const staleHidden = createFakeElement({ style: { display: 'none' }, width: 1280, height: 720, paused: false });
  const fallbackVisible = createFakeElement({ width: 1280, height: 720, paused: false });
  const twoStageDoc = {
    querySelector(sel) {
      return this.querySelectorAll(sel)[0] || null;
    },
    querySelectorAll(sel) {
      if (sel === '.video-player__container--theatre video') return [staleHidden];
      if (sel === '.video-player__container video') return [fallbackVisible];
      return [staleHidden, fallbackVisible];
    },
  };
  assert.equal(findPrimaryVideo(twoStageDoc, 'twitch'), fallbackVisible);

  // YouTube 優先 #movie_player video
  const ytVideo = createFakeElement({ id: 'yt-main' });
  const ytDoc = {
    querySelector(sel) {
      if (sel === '#movie_player video') return ytVideo;
      return null;
    },
    querySelectorAll() { return []; },
  };
  assert.equal(findPrimaryVideo(ytDoc, 'youtube'), ytVideo);
});

test('findPlayerContainer 支援全螢幕優先與 Twitch 劇院模式容器定位', () => {
  const body = createFakeElement({ id: 'body' });
  const persistent = createFakeElement({ classes: ['persistent-player'], parent: body });
  const theatre = createFakeElement({
    classes: ['video-player__container', 'video-player__container--theatre'],
    parent: persistent,
  });
  const video = createFakeElement({ parent: theatre });

  const normalDoc = {
    body,
    fullscreenElement: null,
    querySelector() { return null; },
  };
  assert.equal(findPlayerContainer(normalDoc, 'twitch', video), theatre);

  // 全螢幕時優先回傳 fullscreenElement
  const fsDoc = {
    body,
    fullscreenElement: persistent,
    querySelector() { return null; },
  };
  assert.equal(findPlayerContainer(fsDoc, 'twitch', video), persistent);

  // YouTube 優先 #movie_player
  const ytPlayer = createFakeElement({ id: 'movie_player', parent: body });
  const ytVideo = createFakeElement({ parent: ytPlayer });
  assert.equal(findPlayerContainer(normalDoc, 'youtube', ytVideo), ytPlayer);
});

test('isAdPlaying 僅偵測 Twitch 可見廣告標記，忽略隱藏殘留節點與 YouTube', () => {
  const container = createFakeElement({ classes: ['video-player__container'] });
  const hiddenAd = createFakeElement({
    attrs: { 'data-a-target': 'video-ad-label' },
    style: { display: 'none' },
    parent: container,
  });
  assert.equal(hiddenAd.style.display, 'none');

  const fakeDoc = {
    querySelector: (s) => container.querySelector(s),
    querySelectorAll: (s) => container.querySelectorAll(s),
  };

  // Review Focus #5: 隱藏殘留節點不可誤判為廣告播放中
  assert.equal(isAdPlaying(fakeDoc, 'twitch', container), false);

  // 可見的廣告倒數出現 → 判定為廣告中
  createFakeElement({
    attrs: { 'data-a-target': 'video-ad-countdown' },
    width: 120,
    height: 24,
    parent: container,
  });
  assert.equal(isAdPlaying(fakeDoc, 'twitch', container), true);

  // YouTube 一律不受 Twitch 廣告規則影響
  assert.equal(isAdPlaying(fakeDoc, 'youtube', container), false);
});
