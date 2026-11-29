import { resolveUiLanguage, t } from '../shared/i18n.js';

const FONT_SCALE = {
  small: { source: '13px', target: '17px' },
  medium: { source: '15px', target: '21px' },
  large: { source: '18px', target: '26px' },
};

export function createSubtitleOverlay(playerContainer) {
  let host = playerContainer || document.body;
  const existing = host.querySelector('#lbs-subtitle-root');
  if (existing) existing.remove();

  const root = document.createElement('div');
  root.id = 'lbs-subtitle-root';
  Object.assign(root.style, {
    position: 'absolute',
    left: '50%',
    bottom: '72px',
    transform: 'translateX(-50%)',
    zIndex: '2147483640',
    width: 'min(86%, 860px)',
    pointerEvents: 'none',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '6px',
    fontFamily: '"Noto Sans TC", "Microsoft JhengHei", system-ui, -apple-system, sans-serif',
    transition: 'opacity 0.25s ease',
    opacity: '0',
  });

  const banner = document.createElement('div');
  Object.assign(banner.style, {
    display: 'none',
    padding: '6px 14px',
    borderRadius: '8px',
    fontSize: '13px',
    fontWeight: '600',
    color: '#ffffff',
    pointerEvents: 'auto',
    boxShadow: '0 4px 12px rgba(0,0,0,0.45)',
    cursor: 'pointer',
  });
  banner.addEventListener('click', (e) => {
    e.stopPropagation();
    banner.style.display = 'none';
  });

  const box = document.createElement('div');
  Object.assign(box.style, {
    width: '100%',
    boxSizing: 'border-box',
    padding: '8px 16px 10px',
    borderRadius: '10px',
    backgroundColor: 'rgba(15, 23, 42, 0.8)',
    color: '#ffffff',
    textAlign: 'center',
    textShadow: '0 1px 3px rgba(0,0,0,0.85)',
    boxShadow: '0 6px 20px rgba(0,0,0,0.4)',
    display: 'none',
    flexDirection: 'column',
    gap: '6px',
  });

  const dragHandle = document.createElement('div');
  dragHandle.title = '上下拖曳調整字幕高度';
  Object.assign(dragHandle.style, {
    width: '44px',
    height: '5px',
    margin: '0 auto 2px',
    borderRadius: '999px',
    backgroundColor: 'rgba(255,255,255,0.28)',
    cursor: 'ns-resize',
    pointerEvents: 'auto',
  });

  const listEl = document.createElement('div');
  Object.assign(listEl.style, {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  });

  const interimEl = document.createElement('div');
  Object.assign(interimEl.style, {
    display: 'none',
    color: 'rgba(226, 232, 240, 0.78)',
    fontStyle: 'italic',
    lineHeight: '1.35',
  });

  const interimTransEl = document.createElement('div');
  Object.assign(interimTransEl.style, {
    display: 'none',
    color: '#bae6fd',
    fontStyle: 'italic',
    fontWeight: '600',
    lineHeight: '1.4',
  });

  box.appendChild(dragHandle);
  box.appendChild(listEl);
  box.appendChild(interimEl);
  box.appendChild(interimTransEl);
  root.appendChild(banner);
  root.appendChild(box);

  function ensureHostPositioned(targetHost) {
    if (!targetHost) return;
    if (getComputedStyle(targetHost).position === 'static') {
      targetHost.style.position = 'relative';
    }
  }

  function clampBottom() {
    const hostHeight = Number(host?.clientHeight) || 0;
    if (hostHeight <= 0) return;
    const currentBottom = parseFloat(root.style.bottom) || 72;
    const maxBottom = Math.max(24, hostHeight - 80);
    const clamped = Math.max(24, Math.min(maxBottom, currentBottom));
    const nextBottom = `${clamped}px`;
    if (root.style.bottom !== nextBottom) {
      root.style.bottom = nextBottom;
    }
  }

  ensureHostPositioned(host);
  host.appendChild(root);

  // 垂直拖曳定位
  let dragging = false;
  let dragStartY = 0;
  let startBottom = 72;

  const onMouseMove = (e) => {
    if (!dragging) return;
    const deltaY = dragStartY - e.clientY;
    const maxBottom = Math.max(24, (Number(host?.clientHeight) || 200) - 80);
    const nextBottom = Math.max(24, Math.min(maxBottom, startBottom + deltaY));
    root.style.bottom = `${nextBottom}px`;
  };
  const onMouseUp = () => {
    dragging = false;
  };
  dragHandle.addEventListener('mousedown', (e) => {
    e.stopPropagation();
    e.preventDefault();
    dragging = true;
    dragStartY = e.clientY;
    startBottom = parseFloat(root.style.bottom) || 72;
  });
  dragHandle.addEventListener('click', (e) => {
    e.stopPropagation();
  });
  window.addEventListener('mousemove', onMouseMove);
  window.addEventListener('mouseup', onMouseUp);

  const entries = []; // { id, sourceText, languageCode, translatedText }
  let interimText = '';
  let interimLang = '';
  let interimTranslatedText = '';
  let appearance = {
    fontSize: 'medium',
    opacity: 0.8,
    displayMode: 'bilingual',
    uiLang: resolveUiLanguage('auto'),
  };
  let fadeTimer = null;
  let bannerTimer = null;

  dragHandle.title = t(appearance.uiLang, 'overlayDragTitle');

  function scheduleFade() {
    if (fadeTimer) clearTimeout(fadeTimer);
    root.style.opacity = '1';
    fadeTimer = setTimeout(() => {
      if (banner.style.display === 'none') {
        root.style.opacity = '0';
      }
    }, 8000);
  }

  function render() {
    const scale = FONT_SCALE[appearance.fontSize] || FONT_SCALE.medium;
    const translatedOnly = appearance.displayMode === 'translated_only';
    const sourceOnly = appearance.displayMode === 'source_only';
    const uiLang = appearance.uiLang || resolveUiLanguage('auto');
    dragHandle.title = t(uiLang, 'overlayDragTitle');
    box.style.backgroundColor = `rgba(15, 23, 42, ${appearance.opacity})`;

    while (listEl.firstChild) {
      listEl.removeChild(listEl.firstChild);
    }

    let renderedRows = 0;
    for (const item of entries) {
      if (translatedOnly && !item.translatedText && entries.some((e) => e.translatedText)) {
        continue;
      }

      const row = document.createElement('div');
      Object.assign(row.style, {
        display: 'flex',
        flexDirection: 'column',
        gap: '2px',
      });

      if (!translatedOnly) {
        const srcLine = document.createElement('div');
        Object.assign(srcLine.style, {
          fontSize: sourceOnly ? scale.target : scale.source,
          fontWeight: sourceOnly ? '600' : '400',
          color: sourceOnly ? '#ffffff' : '#cbd5e1',
          lineHeight: sourceOnly ? '1.4' : '1.35',
        });
        const langPrefix = item.languageCode ? `[${item.languageCode.toUpperCase()}] ` : '';
        srcLine.textContent = `${langPrefix}${item.sourceText}`;
        row.appendChild(srcLine);
      }

      if (!sourceOnly) {
        const tgtLine = document.createElement('div');
        Object.assign(tgtLine.style, {
          fontSize: scale.target,
          fontWeight: '600',
          color: '#ffffff',
          lineHeight: '1.4',
        });
        tgtLine.textContent = item.translatedText || t(uiLang, 'overlayTranslating');
        row.appendChild(tgtLine);
      }

      listEl.appendChild(row);
      renderedRows += 1;
    }

    if (!translatedOnly && interimText) {
      interimEl.style.display = 'block';
      interimEl.style.fontSize = sourceOnly ? scale.target : scale.source;
      const prefix = interimLang ? `[${interimLang.toUpperCase()}] ` : '';
      interimEl.textContent = `${prefix}${interimText}${t(uiLang, 'overlayListening')}`;
    } else {
      interimEl.style.display = 'none';
      interimEl.textContent = '';
    }

    if (!sourceOnly && interimTranslatedText) {
      interimTransEl.style.display = 'block';
      interimTransEl.style.fontSize = scale.target;
      interimTransEl.textContent = interimTranslatedText;
    } else {
      interimTransEl.style.display = 'none';
      interimTransEl.textContent = '';
    }

    const hasContent =
      renderedRows > 0 ||
      (!translatedOnly && Boolean(interimText)) ||
      (!sourceOnly && Boolean(interimTranslatedText));
    box.style.display = hasContent ? 'flex' : 'none';
    if (hasContent) scheduleFade();
  }

  return {
    setInterim(text, lang = '') {
      interimText = String(text || '').trim();
      interimLang = lang || '';
      render();
    },

    setInterimTranslation(translatedText) {
      interimTranslatedText = String(translatedText || '').trim();
      render();
    },

    addFinal(id, text, lang = '') {
      interimText = '';
      interimLang = '';
      interimTranslatedText = '';
      entries.push({
        id,
        sourceText: String(text || '').trim(),
        languageCode: lang || '',
        translatedText: '',
      });
      while (entries.length > 2) entries.shift();
      render();
    },

    setTranslation(id, translatedText) {
      const target = entries.find((e) => e.id === id);
      if (!target) return;
      target.translatedText = String(translatedText || '').trim();
      render();
    },

    showBanner(text, level = 'info') {
      if (bannerTimer) clearTimeout(bannerTimer);
      banner.textContent = String(text || '');
      banner.style.backgroundColor =
        level === 'error' ? 'rgba(220, 38, 38, 0.92)'
          : level === 'warn' ? 'rgba(217, 119, 6, 0.92)'
            : 'rgba(14, 116, 144, 0.92)';
      banner.style.display = 'block';
      root.style.opacity = '1';
      if (level !== 'error') {
        bannerTimer = setTimeout(() => {
          banner.style.display = 'none';
        }, 6000);
      }
    },

    setAppearance(next = {}) {
      appearance = { ...appearance, ...next };
      render();
    },

    clear() {
      entries.length = 0;
      interimText = '';
      interimLang = '';
      interimTranslatedText = '';
      render();
    },

    attachTo(nextContainer) {
      const target = nextContainer || document.body;
      if (!target) return;
      if (target !== host || !target.contains(root)) {
        ensureHostPositioned(target);
        target.appendChild(root);
        host = target;
      }
      clampBottom();
    },

    destroy() {
      if (fadeTimer) clearTimeout(fadeTimer);
      if (bannerTimer) clearTimeout(bannerTimer);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      root.remove();
    },
  };
}
