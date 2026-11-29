const TWITCH_CONTAINER_SELECTORS = [
  '.video-player__container--theatre',
  '.video-player__container',
  '[data-a-target="video-player"]',
  '.persistent-player',
  '.video-player',
];

const TWITCH_VIDEO_SELECTORS = [
  '.video-player__container--theatre video',
  '[data-a-target="video-player"] video',
  '.video-player__container video',
  '.persistent-player video',
  '.video-player video',
  'video',
];

const TWITCH_AD_SELECTORS = [
  '[data-a-target="video-ad-label"]',
  '[data-a-target="video-ad-countdown"]',
  '[data-test-selector="ad-banner-default-text"]',
];

export function detectSite(urlString) {
  if (typeof urlString !== 'string' || !urlString.trim()) return null;
  let parsed;
  try {
    parsed = new URL(urlString);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.hostname === 'www.youtube.com') return 'youtube';
  if (parsed.hostname === 'www.twitch.tv') return 'twitch';
  return null;
}

export function isSupportedSiteUrl(urlString) {
  return detectSite(urlString) !== null;
}

export function getNavigationKey(urlString, site = detectSite(urlString)) {
  if (typeof urlString !== 'string' || !urlString.trim()) return '';
  let parsed;
  try {
    parsed = new URL(urlString);
  } catch {
    return '';
  }
  const normalizedPath = (parsed.pathname.replace(/\/+$/, '') || '/').toLowerCase();
  if (site === 'twitch') {
    return normalizedPath;
  }
  if (site === 'youtube') {
    const videoId = parsed.searchParams.get('v') || '';
    return videoId ? `${normalizedPath}?v=${videoId}` : normalizedPath;
  }
  return normalizedPath;
}

function isElementVisibleForSite(el) {
  if (!el || el.isConnected === false || el.hidden === true) return false;
  if (el.style?.display === 'none' || el.style?.visibility === 'hidden') return false;
  if (typeof globalThis.getComputedStyle === 'function') {
    try {
      const cs = globalThis.getComputedStyle(el);
      if (cs?.display === 'none' || cs?.visibility === 'hidden' || cs?.opacity === '0') {
        return false;
      }
    } catch {
      // ignore fake elements in tests
    }
  }
  const rect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
  const width = rect ? rect.width : Number(el.clientWidth);
  const height = rect ? rect.height : Number(el.clientHeight);
  if (Number.isFinite(width) && Number.isFinite(height) && (width <= 0 || height <= 0)) {
    return false;
  }
  return true;
}

function getElementAreaForSite(el) {
  const rect = typeof el?.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
  const width = rect ? rect.width : Number(el?.clientWidth) || 0;
  const height = rect ? rect.height : Number(el?.clientHeight) || 0;
  return Math.max(0, width) * Math.max(0, height);
}

function pickBestTwitchVideo(candidates, { visibleOnly = false } = {}) {
  const unique = [];
  for (const v of candidates) {
    if (v && !unique.includes(v)) unique.push(v);
  }
  const visible = unique.filter(isElementVisibleForSite);
  const pool = visibleOnly
    ? visible
    : (visible.length > 0 ? visible : unique.filter((v) => v.isConnected !== false));
  if (pool.length === 0) return null;

  let best = pool[0];
  let bestPlaying = !best.paused && !best.ended;
  let bestArea = getElementAreaForSite(best);

  for (let i = 1; i < pool.length; i++) {
    const item = pool[i];
    const playing = !item.paused && !item.ended;
    const area = getElementAreaForSite(item);
    if ((playing && !bestPlaying) || (playing === bestPlaying && area > bestArea)) {
      best = item;
      bestPlaying = playing;
      bestArea = area;
    }
  }
  return best;
}

export function findPrimaryVideo(doc, site) {
  if (!doc) return null;
  if (site === 'twitch') {
    const selectorLists = TWITCH_VIDEO_SELECTORS.map((selector) => (
      typeof doc.querySelectorAll === 'function'
        ? Array.from(doc.querySelectorAll(selector))
        : (doc.querySelector?.(selector) ? [doc.querySelector(selector)] : [])
    ));
    // 第一輪：僅從可見元素挑選，避免高優先序容器內殘留的隱藏 <video> 截胡真正播放中的主影片
    for (const list of selectorLists) {
      const chosen = pickBestTwitchVideo(list, { visibleOnly: true });
      if (chosen) return chosen;
    }
    // 第二輪：若全頁皆無可見尺寸資訊，退回任意仍連線中的 <video>
    for (const list of selectorLists) {
      const chosen = pickBestTwitchVideo(list, { visibleOnly: false });
      if (chosen) return chosen;
    }
    return null;
  }
  return doc.querySelector?.('#movie_player video') || doc.querySelector?.('video') || null;
}

export function findPlayerContainer(doc, site, video = null) {
  if (!doc) return null;
  const fsEl = doc.fullscreenElement || null;
  if (fsEl && (!video || typeof fsEl.contains !== 'function' || fsEl.contains(video))) {
    return fsEl;
  }

  if (site === 'twitch') {
    if (video && typeof video.closest === 'function') {
      for (const selector of TWITCH_CONTAINER_SELECTORS) {
        const hit = video.closest(selector);
        if (hit) return hit;
      }
    }
    for (const selector of TWITCH_CONTAINER_SELECTORS) {
      const hit = doc.querySelector?.(selector);
      if (hit) return hit;
    }
    return doc.body || null;
  }

  if (video && typeof video.closest === 'function') {
    const ytHost = video.closest('#movie_player');
    if (ytHost) return ytHost;
  }
  return doc.querySelector?.('#movie_player') || doc.body || null;
}

export function isAdPlaying(doc, site, playerContainer = null) {
  if (site !== 'twitch') return false;
  const scope = playerContainer || doc;
  if (!scope) return false;

  for (const selector of TWITCH_AD_SELECTORS) {
    const nodes = typeof scope.querySelectorAll === 'function'
      ? Array.from(scope.querySelectorAll(selector))
      : (scope.querySelector?.(selector) ? [scope.querySelector(selector)] : []);
    for (const node of nodes) {
      if (isElementVisibleForSite(node)) return true;
    }
  }
  return false;
}
