# Firefox ＆ Chrome 直播即時雙語字幕擴充套件 — 實作計畫

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 建立一套可直接發佈於 GitHub 開源、並能同時公開上架至 **Firefox Add-ons (AMO)** 與 **Chrome Web Store** 的純原生 JavaScript Manifest V3 擴充套件：自動偵測 YouTube 直播語言並即時翻譯為繁體中文，於播放器內疊加雙語字幕，且於額度用盡時立即停機。

**Architecture:** 採一份程式碼雙瀏覽器共用的三層單向資料流（Content Script 音訊分流與雙語字幕層 ⇄ Background 單例控制器 ⇄ Gemini WebSocket / REST API）。透過 1 行跨瀏覽器適配層 `shared/browser-api.js`（`globalThis.browser ?? globalThis.chrome`）統一 Promise API；音訊擷取統一使用頁面 `<video>` Web Audio API（免申請敏感 `tabCapture` 權限、雙商店過審最快）；打包腳本依據同一份核心程式分別產出符合 Firefox AMO（`background.scripts` + `gecko.data_collection_permissions`）與 Chrome Web Store（`background.service_worker` + 純 PNG 圖示）的兩份乾淨 `.zip`。

**Tech Stack:** Manifest V3（Firefox 140+ Event Page ＆ Chrome Service Worker + Port Keepalive）、原生 JavaScript（ES Modules，零外部依賴、零混淆）、Web Audio API（`AudioWorklet` 優先 + `ScriptProcessorNode` 降級）、原生 `WebSocket` 與 `fetch`、`node:test`、跨平台純 Node.js 雙商店 `.zip` 打包腳本、GitHub Actions CI。

**Spec:** `docs/superpowers/specs/2026-11-29-firefox-live-subtitles-design.md`（並納入使用者追加之 GitHub 開源與 Firefox + Chrome 雙商店上架要求）

---

## Global Constraints

- **語言與語氣**：所有使用者可見介面文字、錯誤提示、說明文件與預設翻譯輸出皆使用繁體中文（台灣慣用語）；`PRIVACY.md` 提供繁中與英文雙語以利雙商店審核。
- **零外部相依與零混淆**：不使用任何 npm 套件、前端框架或打包混淆工具；`package.json` 僅宣告 `"type": "module"`、`test` 與 `package` 腳本。
- **Firefox AMO ＆ Chrome Web Store 雙商店合規**：
  - 統一透過 `shared/browser-api.js` 存取 `browser` / `chrome` API，不直接使用未適配的單一瀏覽器全域變數。
  - **Firefox Manifest（`manifest.json`）**：MV3、`background: { scripts: ["background/index.js"], type: "module" }`、`browser_specific_settings.gecko`（含 `strict_min_version: "140.0"`、`data_collection_permissions: { required: ["websiteContent"] }`）。
  - **Chrome Manifest（打包產出及 `manifests/chrome.override.json` 合併）**：MV3、`background: { service_worker: "background/index.js", type: "module" }`、不含 `browser_specific_settings`、`icons` 與 `action.default_icon` 全面採用 PNG（16/32/48/128）。
  - **Chrome Service Worker 保活**：Content Script 於串流啟動期間（含靜音暫停期）透過活躍 `Port` 每 20 秒發送一次 `KEEPALIVE` ping，確保 Chrome Service Worker 不會於 30 秒閒置時被回收切斷 WebSocket。
  - 最小權限原則：僅申請 `storage` 與 `host_permissions`（`https://www.youtube.com/*`、`https://generativelanguage.googleapis.com/*`）。
  - **嚴禁**任何 `innerHTML`、`outerHTML`、`document.write`、`eval`、`new Function` 或遠端載入執行程式碼（以靜態安全掃描測試鎖定）。
- **API 規格鎖定**：
  - 即時轉錄：`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=<API_KEY>`，模型 `models/gemini-3.5-transcribe-live`，`responseModalities: ["TEXT"]`，`inputAudioTranscription: { languageCodes: [], mode: "VERBATIM" }`，音訊 `audio/pcm;rate=16000`（16-bit Little-Endian mono，100ms = 1600 samples）。
  - 文字翻譯：`POST https://generativelanguage.googleapis.com/v1beta/interactions`，Header `x-goog-api-key`、`Api-Revision: 2026-05-20`，模型 `gemini-3.5-flash-lite`，`generation_config: { thinking_level: "minimal" }`。
- **額度費率常數**：轉錄 `\$0.009/min`；翻譯輸入 `\$0.30/1M tokens`、輸出（含 thought tokens）`\$2.50/1M tokens`。
- **防線預設值**：免費安全模式預設每日 `60` 分鐘、`800` 次翻譯請求；自訂預算模式預設每日 `\$0.20` USD（與免費規則互斥）；達 80% 警告一次、達 100% 或收到 `429` / `RESOURCE_EXHAUSTED` / WebSocket `1008` / 配額字樣立即硬熔斷且零重試。
- **安全性**：API Key 僅存於 `storage.local`，所有 Gemini 連線皆由 Background 發起，絕不暴露於 YouTube 網頁環境。

## Review Focus

1. **VAD 靜音節流與復甦不丟頭字**：連續靜音 >800ms 須發送一次 `audioStreamEnd: true`、>2000ms 暫停傳送音訊，且偵測到人聲復甦時立即恢復傳送（於 Task 2 測試驗證）。
2. **Break-Before-Make 重連無雙連線與不丟語音**：達 9 分鐘或收到 `goAway` 時必先關閉舊 WebSocket 才建新連線，且將斷連期間 ≤2 秒 PCM 緩衝補送至新連線（於 Task 5 測試驗證）。
3. **跨日自動歸零與解鎖**：當本地日期由前一日切換至隔日，既有 `QUOTA_EXHAUSTED` 鎖定與用量計數須自動歸零並允許重新啟動（於 Task 3 測試驗證）。
4. **翻譯亂序回傳與積壓捨棄舊句**：後送出的短句先回傳時須依字幕 `id` 正確配對；待翻佇列積壓 >4 句時丟棄最舊待翻項優先翻最新句（於 Task 4 測試驗證）。
5. **雙瀏覽器相容與商店合規（Firefox AMO + Chrome Web Store）**：同一 `<video>` 重複啟停不斷音（Task 6 驗證）；靜態掃描零 `innerHTML`/`eval`、無裸用 `browser.`/`chrome.`、Firefox 與 Chrome 兩份打包 manifest 與 `.zip` 皆嚴格符合各自商店規範且不含測試/開發檔（Task 7 驗證）。

---

## 檔案結構總覽

```text
firefox-live-bilingual-subtitles/
├── .gitignore
├── .github/workflows/ci.yml
├── LICENSE
├── PRIVACY.md
├── README.md
├── package.json
├── manifest.json                         # Firefox MV3 主 manifest（可直接 about:debugging 載入）
├── icons/
│   ├── icon.svg
│   ├── icon-16.png
│   ├── icon-32.png
│   ├── icon-48.png
│   └── icon-128.png
├── shared/
│   ├── browser-api.js                    # 跨瀏覽器 API 適配層 (browser ?? chrome)
│   ├── constants.js
│   ├── pcm-vad.js
│   ├── budget-guard.js
│   └── translator-core.js
├── background/
│   ├── live-session.js
│   └── index.js
├── content/
│   ├── bootstrap.js
│   ├── pcm-worklet.js
│   ├── audio-capture.js
│   ├── subtitle-overlay.js
│   └── index.js
├── popup/
│   ├── popup.html
│   ├── popup.css
│   └── popup.js
├── scripts/
│   ├── generate-icons.mjs
│   └── package-extensions.mjs            # 同時產出 Firefox AMO .zip、Chrome Web Store .zip 與 dist/chrome/ 測試目錄
└── tests/
    ├── manifest-and-ui.test.js
    ├── pcm-vad.test.js
    ├── budget-guard.test.js
    ├── translator-core.test.js
    ├── live-session.test.js
    ├── background-controller.test.js
    └── store-compliance.test.js
```

---

### Task 1: 專案骨架、跨瀏覽器適配層、PNG/SVG 圖示與共用常數

**Files:**
- Create: `package.json`
- Create: `manifest.json`
- Create: `icons/icon.svg`
- Create: `icons/icon-16.png`, `icons/icon-32.png`, `icons/icon-48.png`, `icons/icon-128.png`
- Create: `scripts/generate-icons.mjs`
- Create: `shared/browser-api.js`
- Create: `shared/constants.js`
- Test: `tests/manifest-and-ui.test.js`

**Interfaces:**
- Consumes: 無
- Produces:
  - `shared/browser-api.js`: `getExtensionApi(root?: object) -> object | null`、`extApi`
  - `shared/constants.js`: `MODELS`, `ENDPOINTS`, `AUDIO_CONFIG`, `PRICING`, `DEFAULT_SETTINGS`, `MSG`（含 `KEEPALIVE` 供 Chrome Service Worker 保活）

- [ ] **Step 1: 撰寫失敗測試 `tests/manifest-and-ui.test.js`**

驗證：
- `manifest.json` 符合 Firefox MV3（`gecko.strict_min_version: "140.0"`、`data_collection_permissions.required: ["websiteContent"]`、`background.scripts` + `type: "module"`、`permissions: ["storage"]`、`host_permissions`、PNG 圖示全存在、`web_accessible_resources` 僅對 YouTube 開放 `content/*.js` 與 `shared/*.js`）。
- `getExtensionApi` 在仅有 `chrome`、僅有 `browser`、兩者並存時皆正確回傳對應 API。
- `constants.js` 鎖定所有模型、端點、費率與預設上限數值。

- [ ] **Step 2: 執行測試確認失敗**

Run: `node --test tests/manifest-and-ui.test.js`
Expected: FAIL（找不到模組或 manifest）

- [ ] **Step 3: 建立 `package.json`、`manifest.json`、`scripts/generate-icons.mjs`（執行產出 PNG 圖示）、`icons/icon.svg`、`shared/browser-api.js`、`shared/constants.js`**

- `package.json`：`"type": "module"`，`"scripts": { "test": "node --test tests/**/*.test.js", "package": "node scripts/package-extensions.mjs" }`。
- `manifest.json`：全尺寸 PNG `icons` (`16`, `32`, `48`, `128`) 與 `action.default_icon`（兼顧兩大商店標準），附 Firefox `gecko` 區塊。

- [ ] **Step 4: 執行測試確認通過**

Run: `node --test tests/manifest-and-ui.test.js`
Expected: PASS

- [ ] **Step 5: 初始化 Git 並 Commit**

```bash
git init
git add package.json manifest.json icons/ scripts/generate-icons.mjs shared/browser-api.js shared/constants.js tests/manifest-and-ui.test.js docs/
git commit -m "feat: scaffold dual-browser MV3 extension, icons, browser API adapter, and constants"
```

---

### Task 2: PCM 降採樣、環形緩衝區與客戶端 RMS Hybrid VAD

**Files:**
- Create: `shared/pcm-vad.js`
- Test: `tests/pcm-vad.test.js`

**Interfaces:**
- Consumes: `AUDIO_CONFIG` from `shared/constants.js`
- Produces (`shared/pcm-vad.js`): `downsampleToInt16`, `int16ToBase64`, `computeRms`, `createChunker`, `createRingBuffer`, `createHybridVad`

- [ ] **Step 1: 撰寫失敗測試 `tests/pcm-vad.test.js`**

驗證：48kHz→16kHz Int16 降採樣與 3200 bytes Base64、Chunker 1600 samples、RingBuffer 保留最新 20 塊並 `drain()` 清空、Hybrid VAD（800ms 觸發一次 `sendStreamEnd`、2000ms 暫停送音、人聲復甦立刻恢復）、`computeRms`。

- [ ] **Step 2: 執行測試確認失敗**

Run: `node --test tests/pcm-vad.test.js`
Expected: FAIL

- [ ] **Step 3: 實作 `shared/pcm-vad.js`**

實作以上 6 個純函式。

- [ ] **Step 4: 執行測試確認通過**

Run: `node --test tests/pcm-vad.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add shared/pcm-vad.js tests/pcm-vad.test.js
git commit -m "feat: add 16kHz PCM downsampler, ring buffer, and hybrid VAD"
```

---

### Task 3: 額度監控、互斥模式預算上限與配額錯誤熔斷器

**Files:**
- Create: `shared/budget-guard.js`
- Test: `tests/budget-guard.test.js`

**Interfaces:**
- Consumes: `PRICING`, `DEFAULT_SETTINGS` from `shared/constants.js`
- Produces (`shared/budget-guard.js`): `getLocalDateKey`, `createEmptyUsage`, `calculateEstimatedCostUsd`, `isQuotaOrAuthError`, `createBudgetGuard`

- [ ] **Step 1: 撰寫失敗測試 `tests/budget-guard.test.js`**

驗證：免費模式 80% 單次警告與 100% 熔斷、自訂預算模式與免費模式互斥、`429`/`1008`/`RESOURCE_EXHAUSTED` 硬熔斷而 `503` 不硬熔斷、跨日自動歸零解鎖、更換 API Key 自動解鎖、`calculateEstimatedCostUsd` 費率計算。

- [ ] **Step 2: 執行測試確認失敗**

Run: `node --test tests/budget-guard.test.js`
Expected: FAIL

- [ ] **Step 3: 實作 `shared/budget-guard.js`**

實作每日自動歸零、互斥上限比率計算與熔斷解鎖邏輯。

- [ ] **Step 4: 執行測試確認通過**

Run: `node --test tests/budget-guard.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add shared/budget-guard.js tests/budget-guard.test.js
git commit -m "feat: implement daily budget guard and zero-retry quota circuit breaker"
```

---

### Task 4: 繁中跳過判斷、Gemini 3.5 Flash-Lite 翻譯器與佇列控制

**Files:**
- Create: `shared/translator-core.js`
- Test: `tests/translator-core.test.js`

**Interfaces:**
- Consumes: `MODELS`, `ENDPOINTS` from `shared/constants.js`
- Produces (`shared/translator-core.js`): `isLikelyTraditionalChinese`, `buildTranslationRequest`, `parseInteractionResponse`, `createTranslationQueue`

- [ ] **Step 1: 撰寫失敗測試 `tests/translator-core.test.js`**

驗證：繁中跳過啟發式、Interactions API 請求組裝（`gemini-3.5-flash-lite` + `thinking_level: "minimal"`）與 `steps`/`usage` 解析、佇列最多 2 並行、亂序回傳依 `id` 對齊、積壓 >4 句捨棄最舊待翻項、繁中免呼叫 API。

- [ ] **Step 2: 執行測試確認失敗**

Run: `node --test tests/translator-core.test.js`
Expected: FAIL

- [ ] **Step 3: 實作 `shared/translator-core.js`**

實作保守繁中過濾、帶近 2 句（≤200 字）上下文翻譯組裝與有界並行佇列。

- [ ] **Step 4: 執行測試確認通過**

Run: `node --test tests/translator-core.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add shared/translator-core.js tests/translator-core.test.js
git commit -m "feat: add Gemini 3.5 Flash-Lite translator core and bounded queue"
```

---

### Task 5: Gemini Live Transcribe WebSocket 會話管理與 Background 單例總控

**Files:**
- Create: `background/live-session.js`
- Create: `background/index.js`
- Test: `tests/live-session.test.js`
- Test: `tests/background-controller.test.js`

**Interfaces:**
- Consumes: `shared/browser-api.js`, `shared/constants.js`, `shared/pcm-vad.js`, `shared/budget-guard.js`, `shared/translator-core.js`
- Produces:
  - `background/live-session.js`: `createLiveTranscribeSession`
  - `background/index.js`: `createBackgroundController`（相容 Firefox Event Page 與 Chrome Service Worker；收到 `MSG.KEEPALIVE` 直接安全忽略保持連線活躍）

- [ ] **Step 1: 撰寫失敗測試 `tests/live-session.test.js` 與 `tests/background-controller.test.js`**

驗證：
- `live-session`：`setup`（`VERBATIM` + `languageCodes: []`）、草稿與定稿回調、Break-Before-Make（先關舊連線才建新連線，並補送 RingBuffer PCM）、`1008`/`quota` 零重試熔斷、`1006` 最多重試 2 次。
- `background-controller`：全域單例獨佔（分頁 2 啟動自動停掉分頁 1）、用量累計與持久化、`429` 或達 100% 立即停機並廣播 `QUOTA_STOPPED`、`KEEPALIVE` 不計入音訊用量、`TEST_API_KEY` 測試連線。

- [ ] **Step 2: 執行測試確認失敗**

Run: `node --test tests/live-session.test.js tests/background-controller.test.js`
Expected: FAIL

- [ ] **Step 3: 實作 `background/live-session.js` 與 `background/index.js`**

全數透過 `extApi`（`shared/browser-api.js`）存取 `storage`、`tabs`、`runtime`，完美相容 Firefox Event Page 與 Chrome Service Worker。

- [ ] **Step 4: 執行測試確認通過**

Run: `node --test tests/live-session.test.js tests/background-controller.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add background/live-session.js background/index.js tests/live-session.test.js tests/background-controller.test.js
git commit -m "feat: add Break-Before-Make live session and dual-browser background controller"
```

---

### Task 6: YouTube 音訊擷取、雙語字幕覆蓋層與 Popup 介面

**Files:**
- Create: `content/bootstrap.js`
- Create: `content/pcm-worklet.js`
- Create: `content/audio-capture.js`
- Create: `content/subtitle-overlay.js`
- Create: `content/index.js`
- Create: `popup/popup.html`
- Create: `popup/popup.css`
- Create: `popup/popup.js`
- Modify: `tests/manifest-and-ui.test.js`

**Interfaces:**
- Consumes: `shared/browser-api.js`, `shared/constants.js`, `shared/pcm-vad.js`
- Produces:
  - `content/audio-capture.js`: `createVideoAudioCapture`（`WeakMap` 快取 `<video>` 防重複綁定、強制接回 `destination` 保原聲、`AudioWorklet` 優先 + `ScriptProcessorNode` 降級）
  - `content/subtitle-overlay.js`: `createSubtitleOverlay`（掛載 `#movie_player` 隨全螢幕顯示、最多 2 組雙語字幕、8 秒淡出、頂部把手可垂直拖曳、零 `innerHTML`）
  - `content/index.js`: 整合 `<video>` 事件、`visibilitychange`/PiP 30 秒暫停與切回自動續傳、`yt-navigate-finish` 自動停機、每 20 秒 `KEEPALIVE` 保活 Chrome Service Worker。
  - `popup/popup.html`, `popup/popup.css`, `popup/popup.js`: 完整控制面板、互斥模式切換、API Key 與測試連線、解除鎖定二次確認（零 `innerHTML`）。

- [ ] **Step 1: 在 `tests/manifest-and-ui.test.js` 補上 `AudioCapture` WeakMap 防重複與原聲保底測試**

驗證同一 `<video>` 重複 `start()`/`stop()` 僅建立一次 `MediaElementSource`、CSP 阻擋 `AudioWorklet` 時自動降級 `ScriptProcessorNode`，且始終連接 `destination`。

- [ ] **Step 2: 執行測試確認失敗**

Run: `node --test tests/manifest-and-ui.test.js`
Expected: FAIL

- [ ] **Step 3: 實作 Content Script 與 Popup 介面**

全數透過 `extApi` 與 `document.createElement`/`textContent` 實作，零 `innerHTML`、零瀏覽器專屬硬編碼。

- [ ] **Step 4: 執行測試確認通過**

Run: `node --test tests/manifest-and-ui.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add content/ popup/ tests/manifest-and-ui.test.js
git commit -m "feat: add cross-browser YouTube audio capture, bilingual overlay, and popup UI"
```

---

### Task 7: GitHub 開源資產、Firefox AMO ＆ Chrome Web Store 雙商店打包與合規驗證

**Files:**
- Create: `LICENSE`
- Create: `PRIVACY.md`
- Create: `README.md`
- Create: `.gitignore`
- Create: `.github/workflows/ci.yml`
- Create: `scripts/package-extensions.mjs`
- Test: `tests/store-compliance.test.js`

**Interfaces:**
- Consumes: 專案所有擴充套件檔案與 `manifest.json`
- Produces (`scripts/package-extensions.mjs`):
  - `transformManifestForChrome(firefoxManifest: object) -> object`（轉換 `background` 為 `service_worker`、移除 `browser_specific_settings`，保留全 PNG 圖示）
  - `buildStorePackages({ rootDir, outDir }) -> { firefoxZip, chromeZip, chromeUnpackedDir, firefoxEntries, chromeEntries }`（純 Node.js `zlib.deflateRawSync` + CRC32 跨平台 ZIP 產生器，僅收入執行檔與 `LICENSE`/`PRIVACY.md`，排除 `tests/`、`docs/`、`scripts/`、`.git/`、`.github/`、`dist/`）

- [ ] **Step 1: 撰寫失敗測試 `tests/store-compliance.test.js`**

驗證：
- 安全靜態掃描：`shared/`、`background/`、`content/`、`popup/` 所有 `.js` 零 `innerHTML`/`outerHTML`/`eval`/`new Function`/`document.write`。
- 跨瀏覽器隔離掃描：除 `shared/browser-api.js` 與 `content/bootstrap.js` 外，不出現裸用全域 `chrome.` 或 `browser.`。
- GitHub 與雙商店必備文件存在（`LICENSE`、`PRIVACY.md`、`README.md`、`.gitignore`、`.github/workflows/ci.yml`）。
- `transformManifestForChrome` 產出之 Chrome manifest 具備 `background.service_worker: "background/index.js"` + `type: "module"`、不含 `background.scripts` 與 `browser_specific_settings`、所有 `icons` 與 `action.default_icon` 皆為 `.png`。
- `buildStorePackages` 同時產出 Firefox AMO `.zip`、Chrome Web Store `.zip` 與可直接載入測試的 `dist/chrome/` 解壓目錄，且兩份套件皆排除 `tests/`、`docs/`、`scripts/`、`.git`。

- [ ] **Step 2: 執行測試確認失敗**

Run: `node --test tests/store-compliance.test.js`
Expected: FAIL

- [ ] **Step 3: 實作開源文件、GitHub CI 與雙商店打包腳本**

- `LICENSE`（MIT）、`PRIVACY.md`（繁中＋英文雙語，適用於 AMO 與 Chrome Web Store 隱私分頁）、`.gitignore`、`.github/workflows/ci.yml`（自動執行 `npm test` + `npm run package` 並可上傳雙商店 zip 為 build artifact）。
- `README.md`：包含專案介紹、免費申請無綁卡 Gemini API Key 步驟、Firefox 本機試用（`about:debugging`）、Chrome 本機試用（`chrome://extensions` 載入 `dist/chrome/`）、以及同時上架 Firefox AMO 與 Chrome Web Store 的完整提交流程清單。
- `scripts/package-extensions.mjs`：實作 `transformManifestForChrome` 與 `buildStorePackages`。

- [ ] **Step 4: 執行全套測試與雙商店打包驗證**

Run: `npm test && npm run package`
Expected: PASS（全部 7 份測試通過，且成功產出 `dist/live-bilingual-subtitles-firefox-v1.0.0.zip`、`dist/live-bilingual-subtitles-chrome-v1.0.0.zip` 與 `dist/chrome/`）

- [ ] **Step 5: Commit**

```bash
git add LICENSE PRIVACY.md README.md .gitignore .github/ scripts/package-extensions.mjs tests/store-compliance.test.js
git commit -m "chore: add GitHub open-source docs, CI workflow, and Firefox+Chrome store packaging"
```
