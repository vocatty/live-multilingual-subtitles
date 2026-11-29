# Twitch 直播與 VOD 支援（含劇院模式與廣告自動續翻）實作計畫

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在維持 Firefox & Chrome Manifest V3 單一程式碼庫與最小權限的前提下，新增 `https://www.twitch.tv/*` 直播與 VOD 支援，並實作劇院／全螢幕無損字幕跟隨及廣告切換自動續翻。

**Architecture:** 抽離 `shared/site-adapter.js` 統一處理 YouTube／Twitch 的網址偵測、SPA 導覽鍵、主 `<video>` 挑選、劇院／全螢幕容器定位與 Twitch 廣告標記偵測；擴充 `content/subtitle-overlay.js` 的 `attachTo()` 支援跨容器無損搬移與高度夾限；新增純依賴注入控制器 `content/player-guard.js` 負責廣告靜默過渡、30 秒長廣告休眠重連、15 秒影片遺失寬限與 `<video>` 自動重綁，最後由 `content/index.js` 與 `popup/popup.js` 接入並同步 5 語系與雙商店文案。

**Tech Stack:** 原生 JavaScript (ES Modules)、Web Audio API、Firefox & Chrome Manifest V3、Node.js 內建 `node:test`（零外部套件）。

**Spec:** [docs/superpowers/specs/2026-11-29-twitch-support-design.md](../specs/2026-11-29-twitch-support-design.md)

## Global Constraints

- 僅新增 `https://www.twitch.tv/*` 至 `manifest.json` 的 `host_permissions`、`content_scripts[0].matches`、`web_accessible_resources[0].matches`；不新增 `tabCapture`、`offscreen`、`webNavigation` 或子網域（`clips.twitch.tv` / `m.twitch.tv` / `player.twitch.tv`）。
- 嚴格通過 `tests/store-compliance.test.js`：零 `innerHTML`、`outerHTML`、`eval`、`new Function`、`document.write`、動態 `import()`；除 `shared/browser-api.js` 與打包檔 `content/content-bundle.js` 外禁止裸用全域 `chrome.` / `browser.`。
- 嚴格通過 `tests/i18n.test.js`：5 語系（`zh-Hant` / `zh-Hans` / `en` / `ja` / `ko`）鍵集合完全一致；`_locales/*/messages.json` 的 `extName <= 45` 字元、`extDescription <= 132` 字元。
- Content Script 必須經 `scripts/build-content-bundle.mjs` 產出未混淆單檔 `content/content-bundle.js` 並通過 `new vm.Script(...)` 語法檢查，且 `scripts/package-extensions.mjs` 排除原始 `content/*.js` 散檔。
- 版本號升至 `1.5.0`（同步 `manifest.json` 與 `package.json`）。

## Review Focus

1. **前置廣告當下點擊開始**：進入 Twitch 頻道正在播前置廣告時啟動翻譯，應延後首次 `audioCapture.start()` 綁定直接進入 `adPaused`，待廣告結束實況 `<video>` 就緒再自動開翻（由 Task 3 測試鎖定）。
2. **長廣告逾 30 秒休眠後重連防重入**：廣告超過 30 秒斷開 WS 後結束，即使 `MutationObserver` 與 1 秒巡檢同時觸發，也僅發送一次 `CLIENT_RESUMED { resumeFromBackground: true }`，收到新 `START_SESSION` 才解鎖並保留字幕（由 Task 3 測試鎖定）。
3. **廣告切換瞬間短暫缺少 `<video>`**：切換期間 DOM 暫時無 `<video>` 達 100–500ms 不得誤停，應於 15 秒寬限期內暫停等待並自動重綁，超過 15 秒才停機回報（由 Task 3 測試鎖定）。
4. **劇院／全螢幕切回小視窗之高度夾限**：在劇院模式或全螢幕拖高字幕後切回標準播放器，覆蓋層搬移後須保留既有字幕且自動將 `bottom` 夾限回新容器可視範圍（由 Task 2 測試鎖定）。
5. **隱藏殘留廣告節點與非支援子網域**：`display: none` / `hidden` 的廣告標記不得誤判為廣告中；`clips.twitch.tv` / `m.twitch.tv` / `player.twitch.tv` 必須判定為不支援網址（由 Task 1 測試鎖定）。

---

### Task 1: 站點適配層 (`shared/site-adapter.js`)

**Files:**
- Create: `shared/site-adapter.js`
- Test: `tests/site-adapter.test.js`

**Interfaces:**
- Consumes: 無外部相依（僅使用傳入之 `urlString` / `doc` / `element`）。
- Produces:
  - `detectSite(urlString: string) -> 'youtube' | 'twitch' | null`
  - `isSupportedSiteUrl(urlString: string) -> boolean`
  - `getNavigationKey(urlString: string, site?: string | null) -> string`
  - `findPrimaryVideo(doc: DocumentLike, site: string | null) -> VideoLike | null`
  - `findPlayerContainer(doc: DocumentLike, site: string | null, video?: VideoLike | null) -> ElementLike | null`
  - `isAdPlaying(doc: DocumentLike, site: string | null, playerContainer?: ElementLike | null) -> boolean`

- [ ] **Step 1: 建立失敗測試 `tests/site-adapter.test.js`**

涵蓋以下測試案例與斷言：
1. `detectSite` 與 `isSupportedSiteUrl`：
   - 放行 `https://www.youtube.com/watch?v=abc` (`'youtube'`)、`https://www.twitch.tv/shroud` (`'twitch'`)、`https://www.twitch.tv/videos/123456` (`'twitch'`)。
   - 拒絕 `https://clips.twitch.tv/Foo`、`https://m.twitch.tv/shroud`、`https://player.twitch.tv/?channel=shroud`、`http://www.twitch.tv/shroud`、`''`、無效字串（均回傳 `null` / `false`）。
2. `getNavigationKey`：
   - Twitch：`https://www.twitch.tv/Shroud/?referrer=raid#chat` 與 `https://www.twitch.tv/shroud` 回傳相同鍵 `'/shroud'`；切至 `https://www.twitch.tv/faker` 回傳 `'/faker'`、切至 `https://www.twitch.tv/directory` 回傳 `'/directory'`。
   - YouTube：`https://www.youtube.com/watch?v=aaa&t=10` 與 `https://www.youtube.com/watch?v=aaa` 回傳相同鍵 `'/watch?v=aaa'`；換影片 `v=bbb` 回傳不同鍵。
3. `findPrimaryVideo`：
   - YouTube 優先 `#movie_player video`，fallback `video`。
   - Twitch 存在隱藏（`display: 'none'` 或 `0x0`）預覽 `<video>`、暫停迷你播放器 `<video>`（面積 `320x180`）與劇院容器 `.video-player__container--theatre video` 播放中 `<video>`（面積 `1280x720`）時，選出播放中的劇院主 `<video>`。
4. `findPlayerContainer`：
   - 存在 `doc.fullscreenElement` 且包含 `video` 時，優先回傳 `doc.fullscreenElement`。
   - Twitch 劇院模式下從 `video.closest(...)` 優先回傳 `.video-player__container--theatre`，否則依序 fallback `.video-player__container` → `[data-a-target="video-player"]` → `.persistent-player` → `.video-player` → `doc.body`。
   - YouTube 優先 `video.closest('#movie_player')` 或 `doc.querySelector('#movie_player')`，fallback `doc.body`。
5. `isAdPlaying`：
   - YouTube 一律回傳 `false`。
   - Twitch 容器內有可見的 `[data-a-target="video-ad-label"]`、`[data-a-target="video-ad-countdown"]` 或 `[data-test-selector="ad-banner-default-text"]` 時回傳 `true`。
   - 上述節點若為 `hidden === true`、`style.display === 'none'` 或 `style.visibility === 'hidden'` 時回傳 `false`（對應 Review Focus #5）。

- [ ] **Step 2: 執行測試確認失敗**

Run: `node --test tests/site-adapter.test.js`
Expected: FAIL（找不到 `../shared/site-adapter.js`）。

- [ ] **Step 3: 實作 `shared/site-adapter.js`**

實作上述 6 個純匯出函式；元件可見性判斷同時相容真實 DOM（`getComputedStyle` / `getBoundingClientRect`）與測試環境假物件（無 `getComputedStyle` 時檢查 `el.hidden`、`el.style?.display`、`el.style?.visibility` 與 `clientWidth`/`clientHeight`）。

- [ ] **Step 4: 執行測試確認通過**

Run: `node --test tests/site-adapter.test.js`
Expected: PASS（全數案例通過）。

- [ ] **Step 5: Commit**

```bash
git add shared/site-adapter.js tests/site-adapter.test.js
git commit -m "feat(twitch): add YouTube and Twitch site adapter with tests"
```

---

### Task 2: 字幕覆蓋層跨容器無損附著 (`content/subtitle-overlay.js`) 與音訊錯誤訊息通用化 (`content/audio-capture.js`)

**Files:**
- Modify: `content/subtitle-overlay.js:9-145,295-317`
- Modify: `content/audio-capture.js:94-100`
- Create: `tests/subtitle-overlay.test.js`
- Modify: `tests/manifest-and-ui.test.js`

**Interfaces:**
- Consumes: 無新增跨模組介面。
- Produces:
  - `overlay.attachTo(nextContainer: ElementLike) -> void`（位於 `createSubtitleOverlay()` 回傳物件上）：將既有 `root` 移至 `nextContainer`（必要時設 `position: relative`）、保留全部字幕與外觀狀態，並夾限 `bottom` 至 `[24, Math.max(24, host.clientHeight - 80)]`。

- [ ] **Step 1: 建立失敗測試 `tests/subtitle-overlay.test.js` 並擴充 `tests/manifest-and-ui.test.js`**

在 `tests/subtitle-overlay.test.js` 以輕量 DOM mock 測試：
1. 在標準容器（高度 `900`）建立覆蓋層、呼叫 `addFinal(1, 'hello', 'en')`、`setTranslation(1, '你好')`、`setAppearance({ fontSize: 'large', opacity: 0.65 })`，並將 `root.style.bottom` 設為 `'760px'`（模擬劇院／全螢幕拖高字幕）。
2. 呼叫 `overlay.attachTo(theatreContainer)`（高度 `900`）→ 驗證同一個 `root` 節點已搬入 `theatreContainer`、原容器不再包含 `root`、`theatreContainer.style.position === 'relative'`、既有字幕文字 `'你好'` 與外觀透明度 `0.65` 完整保留。
3. 呼叫 `overlay.attachTo(compactContainer)`（高度 `400`）→ 驗證 `root.style.bottom` 被自動夾限至 `'320px'`（`400 - 80`，對應 Review Focus #4），且既有字幕仍保留。
4. 傳入相同容器時僅重算高度夾限，不重複銷毀或重建 `root`。

在 `tests/manifest-and-ui.test.js` 新增一則 `AudioCapture` 測試：
- 連續對 `videoA` 呼叫 `start(videoA)`，再原地呼叫 `start(videoB)`（模擬 Twitch 廣告切回新 `<video>`），再切回 `start(videoA)`：驗證 `videoA` 只呼叫 1 次 `createMediaElementSource`、`videoB` 呼叫 1 次 `createMediaElementSource`、切換後只有 `videoB` 送出 PCM chunk，且 `videoA` 與 `videoB` 各自 `sourceNode` 皆維持連接至 `destination`。

- [ ] **Step 2: 執行測試確認失敗**

Run: `node --test tests/subtitle-overlay.test.js tests/manifest-and-ui.test.js`
Expected: FAIL（`overlay.attachTo is not a function`）。

- [ ] **Step 3: 實作 `overlay.attachTo()` 與更新 `audio-capture.js`**

1. 在 `content/subtitle-overlay.js`：
   - 將 `const host = ...` 改為 `let host = ...`。
   - 抽出內部輔助函式 `clampBottom()`（當 `Number(host?.clientHeight) > 0` 時，將 `parseFloat(root.style.bottom) || 72` 夾限於 `[24, Math.max(24, host.clientHeight - 80)]` 並寫回 `root.style.bottom`）。
   - 實作 `attachTo(nextContainer)` 並於 `onMouseMove` 沿用動態 `host.clientHeight`。
2. 在 `content/audio-capture.js:96` 將 `'找不到 YouTube 影片元素'` 改為 `'找不到影片元素'`。

- [ ] **Step 4: 執行測試確認通過**

Run: `node --test tests/subtitle-overlay.test.js tests/manifest-and-ui.test.js`
Expected: PASS。

- [ ] **Step 5: Commit**

```bash
git add content/subtitle-overlay.js content/audio-capture.js tests/subtitle-overlay.test.js tests/manifest-and-ui.test.js
git commit -m "feat(overlay): support lossless attachTo across theatre and fullscreen containers"
```

---

### Task 3: 播放器協調與廣告自動續翻控制器 (`content/player-guard.js`) 及 Content Script 整合 (`content/index.js`)

**Files:**
- Create: `content/player-guard.js`
- Modify: `content/index.js:1-241`
- Modify: `scripts/build-content-bundle.mjs:4-12`
- Modify: `scripts/package-extensions.mjs:7-12`
- Create: `tests/player-guard.test.js`

**Interfaces:**
- Consumes:
  - `shared/site-adapter.js`: `detectSite`, `getNavigationKey`, `findPrimaryVideo`, `findPlayerContainer`, `isAdPlaying`
  - `content/subtitle-overlay.js`: `attachTo`, `showBanner`, `setAppearance`, `clear`
  - `content/audio-capture.js`: `start`, `pause`, `resume`, `stop`
- Produces:
  - `createPlayerSessionGuard(deps)` 於 `content/player-guard.js`，回傳 `{ beginSession, reconcile, isAdPaused, isResumeInFlight, clearResumeInFlight, stop }`。
  - `deps` 介面：`getSite`, `getHref`, `getDocument`, `getActiveVideo`, `setActiveVideo`, `isUserWantedActive`, `isSessionActive`, `isWsPausedInBackground`, `setWsPausedInBackground`, `hasPort`, `isTabHidden`, `onAttachOverlay(player)`, `onShowBanner(key, level)`, `onPauseAudio()`, `onSyncPauseState()`, `onRebindVideo(nextVideo)`, `onDisconnectForLongAd()`, `onRequestResumeFromBackground()`, `onNavStop()`, `onMissingVideoTimeout()`, `now`, `setTimer`, `clearTimer`（時間常數鎖定：`LONG_AD_DISCONNECT_MS = 30_000`、`MISSING_VIDEO_GRACE_MS = 15_000`）。

- [ ] **Step 1: 建立失敗測試 `tests/player-guard.test.js`**

涵蓋以下完整生命週期測試（含 Review Focus #1、#2、#3）：
1. **前置廣告當下啟動**（Review Focus #1）：`beginSession()` 時 `isAdPlaying === true` → 回傳 `{ deferredForAd: true }`、標記 `adPaused === true`、不立即呼叫 `onRebindVideo`、顯示 `overlayAdPaused` 橫幅；廣告結束且主 `<video>` 出現後呼叫 `reconcile()` → 清除 `adPaused`、自動呼叫 `onRebindVideo(liveVideo)` 與 `onSyncPauseState()`。
2. **中場廣告替換 `<video>` 後自動續翻**：正常翻譯 `video1` 中 → 進入廣告（`isAdPlaying = true`）→ 呼叫 `onPauseAudio()`、顯示 `overlayAdPaused`；廣告結束並換成 `video2` → 呼叫 `reconcile()` → 清除 `adPaused`、呼叫 `onRebindVideo(video2)`，全程未呼叫 `onNavStop` 與 `onDisconnectForLongAd`。
3. **長廣告逾 30 秒斷線與 `CLIENT_RESUMED` 防重入**（Review Focus #2）：廣告持續 30 秒後觸發 `onDisconnectForLongAd()` 並設 `wsPausedInBackground = true`；廣告結束時連續呼叫兩次 `reconcile()`（模擬 `MutationObserver` 與 1 秒巡檢同時觸發）→ `onRequestResumeFromBackground()` **僅呼叫 1 次**；收到新 `START_SESSION` 呼叫 `clearResumeInFlight()` 後才解鎖。
4. **廣告切換瞬間短暫缺少 `<video>`（15 秒寬限）**（Review Focus #3）：`reconcile()` 找不到 `<video>` 時暫停送音不停機；5 秒後出現 `video2` → 自動重綁恢復；若持續超過 15 秒仍無 `<video>` → 觸發 `onMissingVideoTimeout()`。
5. **Twitch SPA 換頁自動停機 vs 同頻道參數變動**：Twitch 從 `/shroud` 切到 `/shroud?referrer=raid` 不停機；切到 `/faker` 或 `/directory` 立即呼叫 `onNavStop()`。
6. **劇院模式與全螢幕容器切換**：每次 `reconcile()` 都會以最新 `findPlayerContainer(...)` 呼叫 `onAttachOverlay(player)`。

- [ ] **Step 2: 執行測試確認失敗**

Run: `node --test tests/player-guard.test.js`
Expected: FAIL（找不到 `../content/player-guard.js`）。

- [ ] **Step 3: 實作 `content/player-guard.js`、接線 `content/index.js` 並更新打包清單**

1. 實作 `content/player-guard.js`（純函式狀態機，含 `rebindInFlight` 與 `resumeInFlight` 防重入鎖、30 秒長廣告斷線計時、15 秒缺影片寬限期）。
2. 修改 `content/index.js`：
   - 改以 `detectSite(location.href)`、`findPrimaryVideo`、`findPlayerContainer`、`createPlayerSessionGuard` 管理覆蓋層、影片事件（含 `playing` / `loadeddata` 觸發防抖 `reconcile`）與監控生命週期。
   - `ensureOverlay(playerContainer)` 改為首次建立、後續呼叫 `overlay.attachTo(player)`（不銷毀既有字幕）。
   - `startLocalCapture(...)` 支援前置廣告延後綁定：若 `guard.beginSession()` 回報 `deferredForAd`，先設定 `sessionActive = true`、`userWantedActive = true`、啟動 keepalive 與觀察器（`MutationObserver` 防抖 150ms、`fullscreenchange`、`resize`、`popstate`、1000ms 巡檢），待廣告結束由 `guard.reconcile()` 首次綁定 `audioCapture.start(video)`。
   - `stopLocalCapture(...)` 停止並拆除所有觀察器與計時器（僅於未保留 `userWantedActive` 或背景暫停時視狀態清理，背景休眠時仍保留 `visibilitychange` 恢復路徑）。
   - 保留 `yt-navigate-finish` 供 YouTube 使用。
3. 更新 `scripts/build-content-bundle.mjs`：`CONTENT_MODULE_ORDER` 加入 `'shared/site-adapter.js'` 與 `'content/player-guard.js'`。
4. 更新 `scripts/package-extensions.mjs`：`EXCLUDE_RUNTIME_FILES` 加入 `'content/player-guard.js'`。

- [ ] **Step 4: 重新建置 bundle 並執行測試確認通過**

Run: `npm run build:content && node --test tests/player-guard.test.js tests/store-compliance.test.js`
Expected: PASS（`content-bundle.js` 語法與靜態合規掃描全通過）。

- [ ] **Step 5: Commit**

```bash
git add content/player-guard.js content/index.js content/content-bundle.js scripts/build-content-bundle.mjs scripts/package-extensions.mjs tests/player-guard.test.js
git commit -m "feat(twitch): add player guard for ad auto-resume, theatre mode, and SPA navigation"
```

---

### Task 4: Manifest、Popup、5 語系 UI 與 `_locales` 擴展至 YouTube & Twitch（v1.5.0）

**Files:**
- Modify: `manifest.json`
- Modify: `package.json`
- Modify: `popup/popup.js:1-15,205-225`
- Modify: `shared/i18n.js`
- Modify: `_locales/en/messages.json`
- Modify: `_locales/zh_TW/messages.json`
- Modify: `_locales/zh_CN/messages.json`
- Modify: `_locales/ja/messages.json`
- Modify: `_locales/ko/messages.json`
- Modify: `tests/manifest-and-ui.test.js`

**Interfaces:**
- Consumes: `shared/site-adapter.js` (`isSupportedSiteUrl`)、`shared/i18n.js` (`t`)。
- Produces: 5 語系對齊鍵 `overlayAdPaused`，以及同時涵蓋 YouTube & Twitch 的 Manifest 權限與 UI／商店字串。

- [ ] **Step 1: 擴充失敗測試 `tests/manifest-and-ui.test.js`**

新增斷言檢查：
- `manifest.version === '1.5.0'` 且 `package.json` 版本同步為 `'1.5.0'`。
- `manifest.host_permissions`、`manifest.content_scripts[0].matches`、`manifest.web_accessible_resources[0].matches` 皆包含 `'https://www.twitch.tv/*'` 與 `'https://www.youtube.com/*'`。
- `manifest.permissions` 維持僅 `['storage']`（無 `tabCapture` / `offscreen` / `webNavigation`）。
- `popup/popup.js` 使用 `isSupportedSiteUrl` 而非硬編碼 `startsWith('https://www.youtube.com/')`。

- [ ] **Step 2: 執行測試確認失敗**

Run: `node --test tests/manifest-and-ui.test.js`
Expected: FAIL（`manifest.json` 尚未包含 `https://www.twitch.tv/*` 與 `1.5.0`）。

- [ ] **Step 3: 更新 Manifest、Popup、5 語系 `shared/i18n.js` 與 `_locales`**

1. `manifest.json` 與 `package.json` 升版至 `1.5.0`，在 `manifest.json` 三處加入 `"https://www.twitch.tv/*"`，並將 `package.json` `description` 更新涵蓋 YouTube & Twitch。
2. `popup/popup.js` 匯入 `isSupportedSiteUrl` 並改寫第 210 行為 `const isSupportedTab = isSupportedSiteUrl(currentTab?.url);`。
3. `shared/i18n.js` 5 語系（`zh-Hant` / `zh-Hans` / `en` / `ja` / `ko`）同步更新 `btnNeedYouTube`、`msgStarted`、`overlayNoVideo`、`bgNeedYouTubeTab` 改為指明 YouTube 或 Twitch，並新增 `overlayAdPaused`（繁中：`'偵測到廣告播放中，廣告結束後將自動續翻'` 及對應其他 4 語系翻譯）。
4. `_locales/*/messages.json` 更新涵蓋 YouTube & Twitch，嚴守 `extName <= 45`、`extDescription <= 132`：
   - `en`: `extName`: `"Live Subtitles for YouTube & Twitch"` (35), `extDescription`: `"Auto-detect speech & show real-time translated or original YouTube & Twitch live subtitles. Multi-LLM, local AI & quota shutoff."` (128)
   - `zh_TW`: `extName`: `"直播即時多語翻譯字幕"` (10), `extDescription`: `"自動偵測 YouTube 與 Twitch 直播語音並即時顯示雙語、純翻譯或原文字幕，支援劇院模式、雲端與本機 AI 及額度保護。"` (66)
   - `zh_CN`: `extName`: `"直播实时多语翻译字幕"` (10), `extDescription`: `"自动检测 YouTube 与 Twitch 直播语音并实时显示双语、纯翻译或原文字幕，支持剧场模式、云端与本机 AI 及额度保护。"` (66)
   - `ja`: `extName`: `"YouTube・Twitch ライブ多言語翻訳字幕"` (24), `extDescription`: `"YouTube・Twitch配信の音声を自動検出し多言語へリアルタイム翻訳。シアターモード・広告後自動再開・ローカルAI対応。"` (65)
   - `ko`: `extName`: `"YouTube・Twitch 라이브 다국어 번역 자막"` (27), `extDescription`: `"YouTube·Twitch 라이브 음성을 자동 감지해 실시간 다국어 자막 제공. 극장 모드, 광고 후 자동 재개, 로컬 AI, 한도 보호 지원."` (77)

- [ ] **Step 4: 執行全套測試確認通過**

Run: `npm test`
Expected: PASS（`build:content` 重編 `content/content-bundle.js` 並通過所有測試含 `i18n.test.js`、`manifest-and-ui.test.js`、`store-compliance.test.js`）。

- [ ] **Step 5: Commit**

```bash
git add manifest.json package.json popup/popup.js shared/i18n.js content/content-bundle.js _locales tests/manifest-and-ui.test.js
git commit -m "feat(twitch): add Twitch host permissions, popup detection, and 5-locale copy (v1.5.0)"
```

---

### Task 5: 文件與雙商店文案同步與打包驗證

**Files:**
- Modify: `README.md`
- Modify: `docs/README.en.md`
- Modify: `docs/README.ja.md`
- Modify: `docs/STORE_LISTING.md`
- Modify: `PRIVACY.md`

**Interfaces:**
- Consumes: Task 1–4 完成之程式碼與 `npm run package` 打包腳本。
- Produces: 同步支援 YouTube & Twitch（含劇院模式與廣告切換自動續翻）之三語說明文件、隱私權聲明、商店文案，以及 `dist/` 雙商店 v1.5.0 安裝包。

- [ ] **Step 1: 更新文件與商店文案**

1. `README.md`、`docs/README.en.md`、`docs/README.ja.md`：更新標題與核心特色，說明同時支援 YouTube 與 Twitch 直播／VOD、全螢幕與劇院模式自動跟隨、以及 Twitch 廣告期間自動暫停省額度與結束後自動續翻。
2. `docs/STORE_LISTING.md`：在保留既有未提交精簡文案方向的前提下，同步納入 YouTube 與 Twitch 支援、劇院模式與廣告切換自動續翻。
3. `PRIVACY.md`：在資料存取與權限說明中補列 `https://www.twitch.tv/*`（與 `https://www.youtube.com/*` 同等用途與零回傳原則）。

- [ ] **Step 2: 執行全套測試與雙商店打包驗證**

Run: `npm test && npm run package`
Expected:
- 所有測試 PASS（零失敗、零跳過）。
- 產出 `dist/live-bilingual-subtitles-firefox-v1.5.0.zip`、`dist/live-bilingual-subtitles-chrome-v1.5.0.zip` 與 `dist/chrome/`。

- [ ] **Step 3: 檢查 git 狀態與變更完整性後 Commit**

```bash
git add README.md docs/README.en.md docs/README.ja.md docs/STORE_LISTING.md PRIVACY.md
git commit -m "docs: update trilingual README, privacy policy, and store listing for Twitch support"
```
