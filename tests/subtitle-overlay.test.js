import test from 'node:test';
import assert from 'node:assert/strict';
import { createSubtitleOverlay } from '../content/subtitle-overlay.js';

function createFakeDomEnv() {
  class FakeNode {
    constructor(tag = 'div', clientHeight = 0) {
      this.tagName = tag.toUpperCase();
      this.id = '';
      this.title = '';
      this.style = {};
      this.children = [];
      this.parentNode = null;
      this.clientHeight = clientHeight;
      this.textContent = '';
      this.listeners = new Map();
    }
    get firstChild() {
      return this.children[0] || null;
    }
    appendChild(child) {
      if (child.parentNode) {
        child.parentNode.removeChild(child);
      }
      child.parentNode = this;
      this.children.push(child);
      return child;
    }
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx >= 0) {
        this.children.splice(idx, 1);
        child.parentNode = null;
      }
      return child;
    }
    remove() {
      if (this.parentNode) this.parentNode.removeChild(this);
    }
    contains(target) {
      let cur = target;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentNode;
      }
      return false;
    }
    querySelector(selector) {
      if (selector.startsWith('#')) {
        const targetId = selector.slice(1);
        const queue = [...this.children];
        while (queue.length > 0) {
          const node = queue.shift();
          if (node.id === targetId) return node;
          queue.push(...node.children);
        }
      }
      return null;
    }
    addEventListener(type, fn) {
      this.listeners.set(type, fn);
    }
    removeEventListener(type) {
      this.listeners.delete(type);
    }
    collectText() {
      const parts = [];
      if (this.textContent) parts.push(this.textContent);
      for (const child of this.children) {
        parts.push(child.collectText());
      }
      return parts.filter(Boolean).join(' ');
    }
  }

  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  const prevGetComputedStyle = globalThis.getComputedStyle;

  const body = new FakeNode('body', 900);
  globalThis.document = {
    body,
    createElement: (tag) => new FakeNode(tag),
  };
  globalThis.window = {
    addEventListener() {},
    removeEventListener() {},
  };
  globalThis.getComputedStyle = (el) => ({
    position: el.style?.position || 'static',
  });

  return {
    FakeNode,
    cleanup() {
      globalThis.document = prevDocument;
      globalThis.window = prevWindow;
      globalThis.getComputedStyle = prevGetComputedStyle;
    },
  };
}

test('overlay.attachTo 跨容器搬移時保留既有字幕與外觀，且切回小容器時自動夾限高度', () => {
  const env = createFakeDomEnv();
  let overlay = null;
  try {
    const standardHost = new env.FakeNode('div', 900);
    const theatreHost = new env.FakeNode('div', 900);
    const compactHost = new env.FakeNode('div', 400);

    overlay = createSubtitleOverlay(standardHost);
    overlay.setAppearance({ fontSize: 'large', opacity: 0.65, displayMode: 'bilingual', uiLang: 'zh-Hant' });
    overlay.addFinal(1, 'Hello Twitch', 'en');
    overlay.setTranslation(1, '哈囉圖奇');

    const root = standardHost.querySelector('#lbs-subtitle-root');
    assert.ok(root);
    // 模擬在全螢幕／劇院模式將字幕拖高
    root.style.bottom = '760px';

    // 搬移至劇院容器：同一 DOM 節點搬移、保留字幕與外觀、設定 position: relative
    overlay.attachTo(theatreHost);
    assert.equal(standardHost.contains(root), false);
    assert.equal(theatreHost.contains(root), true);
    assert.equal(theatreHost.style.position, 'relative');
    assert.equal(theatreHost.querySelector('#lbs-subtitle-root'), root);
    assert.ok(root.collectText().includes('哈囉圖奇'));
    assert.equal(root.children[1].style.backgroundColor, 'rgba(15, 23, 42, 0.65)');

    // Review Focus #4: 切回較矮的標準播放器時自動將 bottom 夾限在 clientHeight - 80 (= 320px)
    overlay.attachTo(compactHost);
    assert.equal(compactHost.contains(root), true);
    assert.equal(root.style.bottom, '320px');
    assert.ok(root.collectText().includes('哈囉圖奇'));

    // 相同容器重複呼叫不重建節點，且數值未變動時不重複寫入 root.style.bottom（避免觸發 MutationObserver 自我迴圈）
    root.style.bottom = '500px';
    overlay.attachTo(compactHost);
    assert.equal(compactHost.querySelector('#lbs-subtitle-root'), root);
    assert.equal(root.style.bottom, '320px');

    let bottomWrites = 0;
    let currentBottom = root.style.bottom;
    Object.defineProperty(root.style, 'bottom', {
      configurable: true,
      get() { return currentBottom; },
      set(val) {
        bottomWrites += 1;
        currentBottom = val;
      },
    });
    overlay.attachTo(compactHost);
    assert.equal(bottomWrites, 0, 'bottom 未變動時不可重複寫入 style.bottom');
  } finally {
    overlay?.destroy();
    env.cleanup();
  }
});
