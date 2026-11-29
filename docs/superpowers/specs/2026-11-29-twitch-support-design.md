# Twitch 直播與 VOD 支援（含劇院模式與廣告切換自動續翻）— 設計文件

> **定位**：在不增加額外瀏覽器特殊權限（無 `tabCapture`）、維持 Firefox & Chrome Manifest V3 單一程式碼庫的前提下，將本擴充套件從僅支援 YouTube 擴展為同時支援 **`https://www.youtube.com/*`** 與 **`https://www.twitch.tv/*`**（直播與 VOD），並完整支援 Twitch 劇院模式、全螢幕與廣告切換後自動續翻。

---

## 1. 意圖與核心目標（Intent & Why）

使用者除了在 YouTube 觀看外語直播，也常在 Twitch（`www.twitch.tv`）觀看外語實況與 VOD（實況存檔），且經常切換至**劇院模式（Theatre Mode）**或**全螢幕**搭配聊天室觀看。此外，Twitch 直播過程中頻繁插播前置／中場廣告，往往會替換或重置底層 `<video>` 元素。本設計讓使用者在 Twitch 上享有與 YouTube 一致的即時雙語／純翻譯／原文字幕體驗，且在劇院模式切換與廣告插播結束後**自動無縫續翻**，同時堅守「三道額度保護」避免廣告期間浪費 API 額度。

---

## 2. 目標、非目標與反目標

### 目標（Goals）
- **支援 `www.twitch.tv` 直播與 VOD**：沿用現有純前端 Web Audio API 擷取架構（Firefox + Chrome 完全一致），免 `tabCapture` 與外部依賴。
- **劇院模式與全螢幕無縫跟隨**：在標準模式、劇院模式（Theatre Mode）與全螢幕間切換時，字幕覆蓋層自動跟隨主播放器容器、**保留既有字幕與外觀設定**、不遮擋右側聊天室，且自動將拖曳高度夾限在播放器可視區域內。
- **廣告切換後自動續翻**：
  - 偵測 Twitch 廣告播放期間自動暫停送音（省額度、不污染字幕）。
  - 廣告結束、畫質切換或播放器重建 `<video>` 元素時，自動重新綁定新的主 `<video>` 並恢復翻譯，**不需要使用者手動重啟**。
  - 若廣告時間過長導致背景 WebSocket 休眠，廣告結束後自動重連並保留既有字幕。
- **維持既有額度保護**：Twitch SPA 切換至不同頻道或離開實況／VOD 頁面時自動停機；同頻道內的參數變動、劇院切換、廣告過渡不會誤停。
- **同步多語系與雙商店合規**：更新 `manifest.json`、Popup、5 語系 UI 文案、`_locales`（嚴守 `extName <= 45`、`extDescription <= 132`）與商店說明文件，升版至 `v1.5.0`。

### 非目標（Non-Goals）
- 本次不支援獨立子網域 **Twitch Clips（`clips.twitch.tv`）**、行動版 **`m.twitch.tv`** 或第三方網站內的**嵌入式播放器（`player.twitch.tv`）**。
- 不實作 Twitch 聊天室訊息翻譯（僅針對實況語音產生字幕）。
- 不新增 `tabCapture`、`offscreen` 或 `webNavigation` 等額外權限。

### 反目標（Anti-Goals — 即使技術上可行也視為失敗的情況）
- **廣告結束後靜默卡死**：Twitch 播完廣告替換 `<video>` 後，字幕停止更新卻仍顯示「翻譯中」，或需要使用者手動關閉再重開。
- **切換劇院／全螢幕時字幕消失或清空**：切入劇院模式後字幕被卸載、蓋到聊天室上、超出畫面頂部，或把剛翻好的字幕清掉。
- **廣告期間或離開頻道後繼續燒額度**：Twitch 插播數分鐘廣告時仍不停呼叫 STT／LLM，或使用者切去瀏覽目錄頁／別台後背景未停機。
- **影響既有 YouTube 功能或破壞商店合規**：不可在 YouTube 引入回歸問題，且須通過雙商店靜態安全掃描與打包測試。

---

## 3. 關鍵限制與技術事實（Constraints）

1. **Twitch 音訊擷取與 MSE 行為**：
   - `www.twitch.tv` 直播與 VOD 透過 MSE（`blob:https://www.twitch.tv/...`）同源載入音視訊，可沿用 `AudioContext.createMediaElementSource(video)`（搭配既有的 `WeakMap` 單次綁定、`sourceNode.connect(audioCtx.destination)` 防靜音，以及 CSP 限制時自動降級 `ScriptProcessorNode`）。
   - Twitch 播放器在廣告切換、開播狀態切換或畫質重設時可能銷毀並重建 `<video>`；因此不能假設一次啟動只會綁定同一個 `<video>` 節點。
2. **Twitch 多 `<video>` 與劇院模式 DOM 結構**：
   - Twitch 頁面可能同時存在首頁輪播、側邊預覽或迷你播放器等多個 `<video>`。主播放器容器通常為 `.video-player__container--theatre`、`.video-player__container`、`[data-a-target="video-player"]`、`.persistent-player` 或 `.video-player`。
   - 切換劇院模式或全螢幕時，容器尺寸與 DOM 階層可能變動（包含 React reparenting）；若直接銷毀重建覆蓋層會遺失目前字幕。
3. **Twitch React SPA 導覽特性**：
   - Twitch 不會觸發 YouTube 專屬的 `yt-navigate-finish` 事件，而是透過 History API 改變 `location.pathname`（例如 `/channelA` → `/channelB` 或 `/directory`）。
   - Content Script 運行於 Isolated World，無法直接 monkey-patch 頁面 `history.pushState`；須結合 `popstate` 與啟動期間的 URL 變化檢查。
4. **雙商店合規與零建置工具限制**：
   - Content Script 仍透過 [scripts/build-content-bundle.mjs](file:///c:/Users/Voca/.gemini/antigravity/scratch/firefox-live-bilingual-subtitles/scripts/build-content-bundle.mjs) 組裝為未混淆單檔 `content/content-bundle.js`，新增的 `shared/site-adapter.js` 必須加入 `CONTENT_MODULE_ORDER` 且零外部相依。
   - 嚴禁 `innerHTML`、`outerHTML`、`eval`、`new Function`、動態 `import()` 及裸用全域 `chrome.` / `browser.`。
   - `_locales/*/messages.json` 的 `extName` 不可超過 45 字元、`extDescription` 不可超過 132 字元。

---

## 4. 方案評估與選定（Approaches）

| 方案 | 架構 | 優點 | 取捨 | 結論 |
| :--- | :--- | :--- | :--- | :--- |
| **方案 1** | 抽離 `shared/site-adapter.js` ＋ `<video>` 無縫重綁 ＋ Twitch 廣告期間暫停送音 ＋ 覆蓋層無狀態遺失跨容器附著 | 跨 Firefox/Chrome 一致、無額外權限、廣告期間省額度且結束自動續翻、劇院／全螢幕不清空字幕；廣告標記若改名會優雅降級為純重綁 | 需維護少量 Twitch DOM 選擇器（具多層 fallback） | **採用** |
| **方案 2** | 同方案 1，但不偵測 Twitch 廣告標記（廣告期間照常辨識翻譯） | 不依賴廣告 DOM 標記，邏輯更少 | 廣告播放 30 秒～3 分鐘期間持續耗費 API 額度並顯示廣告台詞 | 未選用 |
| **方案 3** | 改用 `chrome.tabCapture` + Offscreen Document 擷取整個分頁音訊 | 不依賴頁面 `<video>` DOM | Firefox MV3 不相容、增加權限審核難度、破壞單一程式碼庫原則 | 排除 |

---

## 5. 詳細設計（Architecture & Module Changes）

### 5.1 站點適配層：`shared/site-adapter.js`（新增）
純函式模組，同時被 `popup/popup.js` 與 `content/index.js`（透過 bundle）引用，便於完整單元測試：

- `detectSite(urlString)`：
  - `https://www.youtube.com/*` → `'youtube'`
  - `https://www.twitch.tv/*` → `'twitch'`
  - 其他 → `null`
- `isSupportedSiteUrl(urlString)` → `Boolean(detectSite(urlString))`
- `getNavigationKey(urlString, site)`：
  - `'youtube'`：`${pathname}?v=${v || ''}`（供一致性比對；YouTube 仍保留 `yt-navigate-finish` 監聽）。
  - `'twitch'`：移除尾斜線並小寫化的 `pathname`（例如 `/shroud`、`/videos/123456`）；忽略 `?referrer=...` 或 `#...` 變動，確保同頻道／同 VOD 內網址參數改變不會誤停。
- `findPrimaryVideo(doc, site)`：
  - `'youtube'`：優先 `doc.querySelector('#movie_player video')`，fallback `doc.querySelector('video')`。
  - `'twitch'`：
    1. 依優先順序查詢候選容器內的 `<video>`：`.video-player__container--theatre video`、`[data-a-target="video-player"] video`、`.video-player__container video`、`.persistent-player video`、`.video-player video`，最後 fallback `doc.querySelectorAll('video')`。
    2. 若有多個候選 `<video>`，排除不可見元素（`display: none`、`visibility: hidden` 或寬高均為 0，若測試環境無 layout 則退回 `isConnected !== false`），優先選擇「未暫停且面積最大」者；若皆暫停則選面積最大者。
- `findPlayerContainer(doc, site, video)`：
  - 若 `doc.fullscreenElement` 存在，且 `video ? doc.fullscreenElement.contains(video) : true`，直接回傳 `doc.fullscreenElement`（確保全螢幕時覆蓋層始終位於全螢幕層內）。
  - `'twitch'`：優先從 `video?.closest(...)` 向上依序查找 `.video-player__container--theatre`、`.video-player__container`、`[data-a-target="video-player"]`、`.persistent-player`、`.video-player`；若未命中再以同序 `doc.querySelector(...)` 查找；最終 fallback `doc.body`。
  - `'youtube'`：優先 `video?.closest('#movie_player')` 或 `doc.querySelector('#movie_player')`；最終 fallback `doc.body`。
- `isAdPlaying(doc, site, playerContainer)`：
  - 僅對 `'twitch'` 啟用（維持 YouTube 既有行為不變）。
  - 在 `playerContainer || doc` 內檢查 Twitch 廣告標記選擇器：`[data-a-target="video-ad-label"]`、`[data-a-target="video-ad-countdown"]`、`[data-test-selector="ad-banner-default-text"]`；若存在且非隱藏（非 `display: none` / `visibility: hidden` / `hidden`）即回傳 `true`。

### 5.2 字幕覆蓋層跨容器附著：`content/subtitle-overlay.js`
為支援 Twitch 劇院模式與全螢幕切換時**不遺失既有字幕、外觀與高度位置**：

- 新增 `attachTo(nextContainer)` 方法：
  - 將內部 `host` 參照由 `const` 改為 `let`（拖曳高度夾限 `host.clientHeight` 隨之使用最新容器高度）。
  - 若 `nextContainer && (nextContainer !== host || !nextContainer.contains(root))`：
    - 若 `getComputedStyle(nextContainer).position === 'static'`，設為 `'relative'`。
    - 將既有 `root` 直接 `nextContainer.appendChild(root)`（DOM 搬移不重建，`entries`、`interimText`、`appearance`、`banner` 全部保留）。
    - 更新 `host = nextContainer`。
  - 無論容器是否更換，皆呼叫 `clampBottom()` 將目前 `root.style.bottom` 夾限在 `[24, Math.max(24, host.clientHeight - 80)]`（當 `host.clientHeight > 0` 時），避免從全螢幕／劇院切回小視窗時字幕跑出播放器頂部。

### 5.3 播放器監控、劇院跟隨與廣告自動續翻：`content/index.js`
將 `content/index.js` 中原本寫死的 `#movie_player` 與 `yt-navigate-finish` 全面接入 `site-adapter.js`，並加上**只在翻譯啟動期間運作**（停止時完整拆除，零閒置耗電）的協調機制 `reconcilePlayerState()`：

1. **狀態追蹤**：
   - `site = detectSite(location.href)`
   - `sessionNavKey`：啟動時記錄 `getNavigationKey(location.href, site)`。
   - `currentVadSilenceEndMs`：記錄當次會話的 VAD 參數，供 `<video>` 重綁時沿用。
   - `adPaused`：目前是否因廣告暫停送音。
   - `adDisconnectTimer`：廣告持續超過 30 秒時自動通知背景 `CLIENT_PAUSED { disconnectWs: true }` 並設 `wsPausedInBackground = true`（省連線與防閒置）。
   - `missingVideoSince`：播放器切換瞬間暫時找不到 `<video>` 的寬限計時起點（寬限期 **15 秒**，期間僅暫停送音不誤停；超過 15 秒仍無影片才自動停機回報）。
   - `rebindInFlight`：避免並發重複執行 `audioCapture.start()`。
   - `resumeInFlight`：長廣告／背景休眠送出 `CLIENT_RESUMED { resumeFromBackground: true }` 後、尚未收到背景 `START_SESSION` 前的防重入鎖（避免 1 秒巡檢重複發送恢復請求）。
2. **觸發來源（僅於 `sessionActive || userWantedActive` 掛載，停止時拆除）**：
   - `MutationObserver`（監聽 `document.body` 或播放器根容器之 `childList` + `subtree` + 廣告節點屬性變化，防抖 **150ms**）。
   - `fullscreenchange` 與 `resize`（即時呼叫 `ensureOverlay()` 同步容器與夾限高度）。
   - `popstate`（立即檢查 SPA 導覽鍵）。
   - 每 **1000ms** 輕量巡檢定時器（兜底 SPA `history.pushState` 換頁、Twitch 廣告標記消失但無 `play` 事件、以及 15 秒找不到影片超時）。
3. **前置廣告啟動保護**：
   - 若使用者按下「開始使用」時 Twitch 正播放前置廣告（`isAdPlaying(...) === true`），延後首次 `audioCapture.start(video)` 綁定，直接進入 `adPaused = true` 並啟動監控與 30 秒長廣告休眠計時；待廣告結束、實況 `<video>` 就緒時由 `reconcilePlayerState()` 自動綁定並開始翻譯，避免誤綁廣告 `<video>`。
4. **協調流程 `reconcilePlayerState()`**：
   - **步驟 A（SPA 換頁檢查）**：若 `site === 'twitch'` 且 `getNavigationKey(location.href, site) !== sessionNavKey` → 執行 `stopLocalCapture(true, true)` 並送 `MSG.STOP_SESSION`（原因：`overlayNavStopped`）。
   - **步驟 B（容器與劇院／全螢幕同步）**：取得目前 `candidateVideo = findPrimaryVideo(document, site)` 與 `player = findPlayerContainer(document, site, candidateVideo || activeVideo)`，透過 `ensureOverlay(player)` 呼叫 `overlay.attachTo(player)`。
   - **步驟 C（Twitch 廣告暫停與恢復）**：
     - 若 `isAdPlaying(document, site, player)` 為 `true`：
       - 若 `!adPaused`：設 `adPaused = true`、`audioCapture?.pause()`、顯示 info 橫幅 `overlayAdPaused`（「偵測到廣告，結束後將自動續翻」），並啟動 30 秒 `adDisconnectTimer`。
       - 直接返回，不送音訊。
     - 若 `adPaused` 為 `true` 且廣告已結束：
       - 清除 `adPaused = false` 與 `adDisconnectTimer`，繼續執行步驟 D 完成重綁／恢復並顯示簡短提示或無縫恢復字幕。
   - **步驟 D（`<video>` 遺失寬限與自動重綁）**：
     - 若 `!candidateVideo`：
       - 記錄 `missingVideoSince`（首次），呼叫 `audioCapture?.pause()`。
       - 若已超過 15 秒仍無 `<video>`：停機並顯示 `overlayNoVideo`。
       - 否則等待下次觸發。
     - 找到 `candidateVideo` 後清除 `missingVideoSince`：
       - 若背景已因長廣告／背景分頁進入休眠（`wsPausedInBackground || !port`）且未處於背景分頁隱藏、影片未暫停／未靜音：重連 Port 並送 `CLIENT_RESUMED { resumeFromBackground: true }`，由背景重新下發 `START_SESSION { preserveSubtitles: true }`（自然綁定新 `candidateVideo` 並保留既有字幕）。
       - 否則若 `candidateVideo !== activeVideo`（或舊 `activeVideo` 已 `!activeVideo.isConnected`）：
         - 在 `rebindInFlight` 保護下，移除舊 `activeVideo` 監聽、更新 `activeVideo = candidateVideo`、掛上影片事件監聽（含 `playing` / `loadeddata` 觸發 `reconcilePlayerState`），並呼叫 `await audioCapture.start(activeVideo, { silenceEndMs: currentVadSilenceEndMs })`，最後呼叫 `syncAudioPauseState()` 繼續送音，**全程不中斷背景 WebSocket、不清空字幕**。
       - 否則（同一 `<video>` 且剛離開廣告）：呼叫 `syncAudioPauseState()` 恢復送音。
4. **`syncAudioPauseState()` 調整**：
   - `shouldPause` 納入 `adPaused`（廣告期間即使影片在播也保持 `audioCapture.pause()`）。
   - 背景切回恢復邏輯使用 `findPrimaryVideo(document, site)`，且若 `adPaused` 為 `true` 則先不搶先恢復送音，等廣告結束由 `reconcilePlayerState()` 接手。
5. **可測試性**：
   - 將協調狀態機抽成具依賴注入的純工廠函式（例如 `createPlayerSessionGuard(...)` 或在 `content/index.js` 匯出可測核心函式並確保 `build-content-bundle.mjs` 正確剝離 `export`），讓單元測試可直接模擬 Twitch 廣告插入 → `<video>` 替換 → 劇院模式切換 → 廣告結束自動續翻的完整生命週期！

### 5.4 `content/audio-capture.js`
- 錯誤訊息從 `'找不到 YouTube 影片元素'` 調整為通用 `'找不到影片元素'`。
- 既有 `WeakMap` 機制天然支援切換新 `<video>` 時為新元素建立獨立 `AudioContext` + `MediaElementSource`，並在切換回曾綁定過的 `<video>` 時重用既有 `binding`（不重複呼叫 `createMediaElementSource` 導致拋錯）。
- **重要細節**：在 `audioCapture.start(newVideo)` 切換到不同 `videoElement` 時，既有 `disconnectProcessor()` 已先從舊 `currentBinding.sourceNode` 斷開 `processorNode`（同時保留舊 `sourceNode -> destination` 不影響播放），再掛載到新 `binding`；確認 `audioCtx` 若處於 `suspended` 狀態會呼叫 `audioCtx.resume()`。

### 5.5 Manifest、Popup、Background、多語系與文件
- [manifest.json](file:///c:/Users/Voca/.gemini/antigravity/scratch/firefox-live-bilingual-subtitles/manifest.json) 與 [package.json](file:///c:/Users/Voca/.gemini/antigravity/scratch/firefox-live-bilingual-subtitles/package.json)：
  - 版本升至 `1.5.0`。
  - `host_permissions`、`content_scripts[0].matches`、`web_accessible_resources[0].matches` 均加入 `"https://www.twitch.tv/*"`。
- [scripts/build-content-bundle.mjs](file:///c:/Users/Voca/.gemini/antigravity/scratch/firefox-live-bilingual-subtitles/scripts/build-content-bundle.mjs)：
  - `CONTENT_MODULE_ORDER` 新增 `'shared/site-adapter.js'`（位於 `shared/pcm-vad.js` 之後、`content/audio-capture.js` 之前）。
- [popup/popup.js](file:///c:/Users/Voca/.gemini/antigravity/scratch/firefox-live-bilingual-subtitles/popup/popup.js)：
  - 改用 `isSupportedSiteUrl(currentTab?.url)` 判斷目前分頁是否支援（取代 `startsWith('https://www.youtube.com/')`）。
- [shared/i18n.js](file:///c:/Users/Voca/.gemini/antigravity/scratch/firefox-live-bilingual-subtitles/shared/i18n.js)（同步全部 5 種語系：`zh-Hant` / `zh-Hans` / `en` / `ja` / `ko`）：
  - 更新 `btnNeedYouTube`、`msgStarted`、`overlayNoVideo`、`bgNeedYouTubeTab` 內容為涵蓋「YouTube 或 Twitch」（保留原 key 名稱避免破壞既有測試與呼叫點，或同時清楚對齊）。
  - 新增 `overlayAdPaused`（例如繁中：`'偵測到廣告播放中，廣告結束後將自動續翻'`）。
- `_locales/*/messages.json`（5 種語系）：
  - 擴展 `extName` 與 `extDescription` 涵蓋 YouTube & Twitch，並嚴格驗證 `extName <= 45` 字元、`extDescription <= 132` 字元。
- 文件同步更新：[README.md](file:///c:/Users/Voca/.gemini/antigravity/scratch/firefox-live-bilingual-subtitles/README.md)、[docs/README.en.md](file:///c:/Users/Voca/.gemini/antigravity/scratch/firefox-live-bilingual-subtitles/docs/README.en.md)、[docs/README.ja.md](file:///c:/Users/Voca/.gemini/antigravity/scratch/firefox-live-bilingual-subtitles/docs/README.ja.md)、[docs/STORE_LISTING.md](file:///c:/Users/Voca/.gemini/antigravity/scratch/firefox-live-bilingual-subtitles/docs/STORE_LISTING.md)、[PRIVACY.md](file:///c:/Users/Voca/.gemini/antigravity/scratch/firefox-live-bilingual-subtitles/PRIVACY.md)。

---

## 6. 留給實作階段的細節（Left to the Builder）
- `content/index.js` 與可測控制器模組的檔案切分方式（例如獨立 `content/player-guard.js` 並加入 `CONTENT_MODULE_ORDER` 與 `EXCLUDE_RUNTIME_FILES`，以維持 `content/index.js` 精簡且易於單元測試）。
- 5 語系 `_locales` 與 `shared/i18n.js` 精確字數微調（確保通過 `tests/i18n.test.js`）。
- 新增與擴充之單元測試用例設計（`tests/site-adapter.test.js`、`tests/manifest-and-ui.test.js`、覆蓋層 `attachTo` 與廣告續翻／劇院模式測試）。
