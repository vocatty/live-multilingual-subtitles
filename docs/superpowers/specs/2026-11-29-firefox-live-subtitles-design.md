# Firefox 直播即時雙語字幕擴充套件 — 設計文件

> **定位**：純瀏覽器端 Firefox WebExtension（Manifest V3），針對 YouTube 直播自動偵測直播者語言並即時翻譯為繁體中文，疊加顯示「原文＋繁體中文」雙語字幕，並內建嚴格的額度熔斷保護，避免產生額外費用。

---

## 1. 意圖與核心目標（Intent & Why）

使用者在 Firefox 瀏覽器觀看外語 YouTube 直播（例如 `https://www.youtube.com/watch?v=shuX3AXh1W4`）時，許多直播未提供自動字幕或不支援多語自動偵測。本擴充套件讓使用者只需安裝單一 Firefox 插件、不需本機後端或虛擬音效卡，即可即時看到疊加於影片上的雙語字幕（原文＋繁體中文），並在 API 額度用盡或觸及自訂上限時**立即自動停機**，避免預期外費用。

---

## 2. 目標、非目標與反目標

### 目標（Goals）
- **Firefox 原生支援**：透過頁面 `<video>` 擷取即時音訊，不依賴 Chrome 專屬的 `tabCapture` API，且維持原本直播喇叭正常出聲。
- **自動語言偵測**：不需手動選擇來源語言，支援多語自動辨識與直播中切換語言。
- **雙語影片字幕**：於 YouTube 播放器內疊加清晰、不遮擋控制列、全螢幕時仍正常顯示的雙語字幕（上排原文、下排繁體中文）。
- **嚴格額度熔斷**：API 回報配額用盡（`429` / `RESOURCE_EXHAUSTED`）或觸及本地設定之每日上限時，**立刻停止串流與翻譯且不自動重試**，避免產生額外費用。
- **零本機後端（KISS）**：純原生 JavaScript（ES Modules）與瀏覽器原生 `WebSocket` / `fetch` 實作，無需編譯打包或安裝本機服務。

### 非目標（Non-Goals）
- 不提供即時中文語音配音（TTS / 語音覆蓋）。
- 不支援受 DRM（EME）加密保護的串流平台（如 Netflix、Disney+）。
- 不實作字幕檔匯出、逐字稿編輯器或雲端帳號同步。
- 首版以 YouTube（`https://www.youtube.com/*`）為主，不針對其他網站客製播放器 DOM 適配。

### 反目標（Anti-Goals — 即使技術上可行也視為失敗的情況）
- **靜默燒錢**：使用者暫停影片、把直播分頁切到背景看不見字幕、換影片／關分頁、同時開多分頁，或已觸發配額錯誤後，背景仍持續送出音訊或無限重試 API。
- **直播變無聲**：掛載 Web Audio API 擷取音訊後，導致 Firefox 原先的直播喇叭輸出被切斷靜音。
- **全螢幕字幕消失或擋住操作**：字幕無法跟著 YouTube 進入全螢幕，或攔截滑鼠點擊導致無法暫停／調整音量。

---

## 3. 關鍵限制與技術事實（Constraints）

1. **Firefox 音訊擷取限制**：
   - Firefox 無 `chrome.tabCapture`，`getDisplayMedia()` 亦不支援分頁音訊擷取。
   - 改由 Content Script 針對 YouTube `<video>` 元素，以 Web Audio API（`AudioContext.createMediaElementSource`）分流音訊，並**強制將 `sourceNode` 同時接回 `audioCtx.destination`** 以保持正常發聲。
   - 每個 `<video>` 生命週期僅能建立一次 `MediaElementSource`，模組必須以 `WeakMap` 快取已綁定的 `<video>` 與節點，避免重複綁定拋錯。
2. **YouTube CSP 與音訊處理相容性**：
   - YouTube 頁面具嚴格 CSP；在 Firefox 內容腳本載入 `AudioWorklet` 時可能受限。
   - 採「優先嘗試透過 `web_accessible_resources` 載入 `AudioWorklet`；若失敗則自動優雅降級至 `ScriptProcessorNode`」策略，確保穩定輸出 16kHz 單聲道 16-bit Little-Endian PCM。
3. **Gemini API 無前端餘額查詢端點**：
   - Google Gemini API 不提供查詢帳戶剩餘美金或剩餘免費次數的 API。
   - 避免額外費用須透過「**帳號端使用未綁定計費的 Free Tier API Key（建議）＋ API 配額錯誤即時熔斷 ＋ 插件本地每日用量硬上限**」三道防線共同實現。
4. **Gemini Live WebSocket 連線限制**：
   - 單條 Live WebSocket 連線生命週期約 10 分鐘；須在收到 `goAway` 或達 9 分鐘時執行安全重連，且需避免在 Free Tier 開啟雙連線觸發並發配額限制。
5. **Firefox 擴充套件執行與安裝**：
   - 採用 Firefox Manifest V3，使用 `background.scripts`（Firefox 原生支援之 Event Page），串流期間透過與分頁的長連線 `browser.runtime.Port` 保持背景頁活躍。
   - API Key 僅存於 `browser.storage.local`，網路連線全由 Background Script 發起，不暴露於 YouTube 網頁環境。
   - 本機開發測試透過 `about:debugging` 載入；長期使用可透過 Mozilla AMO「非公開自我發佈（Unlisted）」免費自動簽章成 `.xpi` 安裝於正式版 Firefox。

---

## 4. 方案評估與選定（Approaches）

| 方案 | 架構 | 優點 | 取捨 | 結論 |
| :--- | :--- | :--- | :--- | :--- |
| **方案 1** | 純 Firefox 插件 + `gemini-3.5-live-translate-preview` | 單一連線、最低延遲（1–2 秒）、免翻譯佇列 | 付費層含語音輸出計費約 \$0.037／分（約 \$2.2／時） | 未選用 |
| **方案 2（已選定）** | **純 Firefox 插件 + `gemini-3.5-transcribe-live` ＋ `gemini-3.5-flash-lite`** | **免本機後端、純文字計費便宜約 4 倍（約 \$0.009／分）、支援 Free Tier、易控管繁體台灣用語** | 譯文較方案 1 略增 ~0.5–1 秒延遲；需管理翻譯佇列 | **採用** |
| **方案 3** | Firefox 插件 + 本機 Python / Whisper 後端 | 完全免費、離線隱私 | 需另跑本機程式且吃顯卡資源，非純瀏覽器插件 | 未選用 |

**選定理由**：使用者明確選擇方案 2，並要求「額度使用完後自動停止翻譯避免額外費用」。

---

## 5. 系統設計（Decided Design）

### 5.1 整體資料流

```mermaid
flowchart LR
    YT["YouTube 頁面 <video>"] -->|"Web Audio 分流<br/>(保留喇叭輸出)"| CAP["音訊擷取與客戶端 VAD<br/>(16kHz Int16 PCM / 100ms)"]
    CAP -->|"browser.runtime.Port<br/>(全域單例獨佔)"| BG["Background 控制器"]
    BG -->|"1. 檢查額度硬上限"| GUARD["額度監控與熔斷器<br/>(browser.storage.local)"]
    GUARD -->|"放行"| WS["Gemini Live Transcribe<br/>(gemini-3.5-transcribe-live)"]
    WS -->|"草稿 / 定稿原文"| BG
    BG -->|"定稿送翻 (帶近2句上下文)"| TR["Gemini 文字翻譯<br/>(gemini-3.5-flash-lite)"]
    TR -->|"繁體中文 + usage tokens"| GUARD
    BG -->|"雙語字幕事件 / 狀態通知"| UI["YouTube 播放器內<br/>雙語字幕覆蓋層"]
    GUARD -.->|"429 / 達上限：立即熔斷"| BG
```

### 5.2 分頁生命週期、單例原則與省額度策略
- **全域單例獨佔（Single Active Session）**：整個瀏覽器同一時間只允許**一個** YouTube 分頁處於翻譯中。若使用者在分頁 B 按下「開始翻譯」，Background 自動停止分頁 A 的會話並通知分頁 A 顯示「已在其他分頁啟動翻譯」，避免多分頁同時雙倍消耗額度。
- **音訊採樣與客戶端靜音偵測（RMS Hybrid VAD）**：
  - 採樣為 `16000 Hz`、單聲道、16-bit Little-Endian PCM，每 `100 ms`（3,200 bytes）送出一個 chunk。
  - 連續靜音超過 `800 ms`：發送 `audioStreamEnd: true` 加速斷句定稿。
  - 連續靜音超過 `2,000 ms`：**暫停送出音訊封包**直到再次偵測到人聲，避免靜默空燒額度。
- **播放器與分頁可見性連動**：
  - `<video>` 觸發 `pause`、`ended`、`emptied` 或 `video.muted === true`：立即暫停送音訊；恢復播放後自動續傳。
  - **瀏覽器切換至其他分頁（`document.visibilitychange` 且非子母畫面 PiP）**：因使用者看不到字幕，立即暫停送出音訊；背景停留超過 `30 秒` 時自動關閉 WebSocket 釋放連線；切回該分頁且影片仍在播放時自動重連恢復（前提為未觸發額度熔斷）。
  - **YouTube 站內換頁（`yt-navigate-finish`）或關閉分頁（`Port.onDisconnect`）**：自動停止該次翻譯會話，不於新影片自動啟動，避免忘記關閉導致無意間消耗額度。

### 5.3 轉錄、翻譯管線與長直播重連策略（Background Script）
- **語音轉錄連線**：
  - 端點：`wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=<API_KEY>`
  - 模型：`models/gemini-3.5-transcribe-live`
  - Setup 設定：`generationConfig: { responseModalities: ["TEXT"] }`、`inputAudioTranscription: { languageCodes: [], mode: "VERBATIM" }`（`languageCodes: []` 啟用自動多語偵測；採 `VERBATIM` 而非 `SMART` 以避免長直播累積整份文件造成 token 膨脹與字幕閃爍）。
  - 收到 `interimInputTranscription`：即時更新畫面上的「原文草稿」（半透明／斜體），不送翻譯。
  - 收到 `inputTranscription`（定稿）：固定為一條字幕項目並排入翻譯佇列。
- **繁體中文翻譯**：
  - 端點：`POST https://generativelanguage.googleapis.com/v1beta/interactions`（Header 帶 `x-goog-api-key`、`Content-Type: application/json`、`Api-Revision: 2026-05-20`）。
  - 模型：`gemini-3.5-flash-lite`，`generation_config: { thinking_level: "minimal" }`。
  - System Instruction：輸出自然流暢的台灣繁體中文翻譯，不加解釋、引號或前後綴；若原文已為繁體中文則原樣回傳。
  - 上下文與節流：附帶最近最多 2 句已完成翻譯的「原文→譯文」對照；若原句經啟發式檢查幾乎全為繁體中文則跳過呼叫省額度。同時最多 2 個並行翻譯請求，積壓超過 4 句時捨棄最舊待翻項以維持即時性。
- **長直播重連與錯誤分類策略**：
  - **9 分鐘／`goAway` 重連（Break-Before-Make）**：採「先送 `audioStreamEnd` 關閉舊 WebSocket → 記憶體環形緩衝區暫存最多 `2 秒` PCM → 立即建立新 WebSocket 並補送緩衝音訊」。此設計絕不同時開啟兩條連線，避免在 Free Tier 撞到並發連線上限而誤觸 `429` 熔斷。
  - **非配額異常斷線**：僅針對明確暫時性錯誤（網路瞬斷、`HTTP 500/503`、WebSocket 非政策類異常關閉如 `1006`/`1011`）進行最多 **2 次**指數退避重連（`1s`、`3s`）；重試 2 次仍失敗則停止並通知使用者手動重啟。凡屬 `HTTP 429`、WebSocket `1008`（Policy/Auth/Quota）或含配額字樣之錯誤，**零重試直接進入硬熔斷**。

### 5.4 額度監控與自動熔斷機制（核心防線）

設計三道互補防線落實「額度用完自動停止、避免額外費用」：

1. **防線一：API 配額錯誤即時硬熔斷（Zero-Retry Circuit Breaker）**
   - 偵測到任何 `HTTP 429`、`RESOURCE_EXHAUSTED`、WebSocket `1008`、或錯誤訊息含 `quota` / `rate limit` / `billing` / `exceeded` 時：
     - **立刻切斷 WebSocket**、停止音訊擷取、清空待翻譯佇列，**絕不自動重試**。
     - 將當日狀態鎖定為 `QUOTA_EXHAUSTED`，在影片字幕區顯示醒目橫幅與 Popup 紅燈提示：「已達 API 額度上限，已自動停止翻譯以避免額外費用」。
   - **解除鎖定規則**：
     - 隔日（本地 `00:00`）自動歸零解鎖。
     - 考量有時僅觸發短暫每分鐘 RPM 速率限制，Popup 提供「**手動解除鎖定**」（附二次確認）讓使用者自行恢復；若使用者在 Popup **更換新的 API Key**，亦自動解除 `QUOTA_EXHAUSTED` 鎖定（並提供一鍵「重設今日計數」按鈕由使用者決定是否歸零）。
2. **防線二：本地每日用量計量與互斥模式硬上限（Local Daily Budget Cap）**
   - 按本地日期 `YYYY-MM-DD` 持久化記錄於 `browser.storage.local`（跨日自動歸零）：
     - `audioSeconds`：實際送出至 Live API 的音訊秒數（靜音暫停、影片暫停、分頁背景暫停均不計入）。
     - `translateRequests`、`translateInputTokens`、`translateOutputTokens`、`translateThoughtTokens`（從 `gemini-3.5-flash-lite` 回應 `usage` 累加）。
     - `estimatedCostUsd`：`(audioSeconds / 60 * 0.009) + (translateInputTokens / 1e6 * 0.30) + ((translateOutputTokens + translateThoughtTokens) / 1e6 * 2.50)`。
   - **兩種保護模式（上限規則明確互斥，避免付費使用者調高預算卻被免費規則誤截斷）**：
     - **免費安全模式（預設）**：以 **每日音訊上限（預設 `60 分鐘`）** 與 **每日翻譯請求上限（預設 `800 次`）** 雙指標控管；進度條取兩者使用率較高者，任一達 100% 立即熔斷停止。
     - **自訂預算模式**：改以 **每日估算費用上限（預設 `\$0.20 USD`）** 單一預算控管（若使用者希望同時限制時間，可額外勾選自訂分鐘上限，預設不勾選）；進度條依美元預算計算，達 100% 立即熔斷停止。
   - 任一模式達 **80%** 時在字幕角落溫和提示一次；達 **100%** 時立刻熔斷停機。
3. **防線三：帳號端安全指引**
   - Popup 首次輸入 API Key 時明確提示：「建議於 Google AI Studio 使用**未綁定信用卡（Free Tier）**的專案 API Key，由 Google 端從根本確保絕不產生帳單」。

### 5.5 介面設計（雙語字幕覆蓋層 ＋ Popup 控制面板）

#### A. YouTube 播放器內雙語字幕覆蓋層
- 掛載於 YouTube 播放器容器（`#movie_player`）內，進入／退出**全螢幕**或劇院模式皆自動跟隨。
- 位於控制列上方，預設 `pointer-events: none` 不干擾影片操作；滑鼠移近頂部細微把手時啟用拖曳，可垂直調整位置。
- 同時最多顯示最新 **2 組**雙語對話（上原文、下繁體中文），無新語音超過 8 秒自動淡出。

```text
┌──────────────────────────────────────────────────────────┐
│                 [ YouTube 直播畫面 ]                      │
│                                                          │
│   ┌──────────────────────────────────────────────────┐   │
│   │  [JA] みなさん、こんにちは！                       │   │
│   │  大家好！                                         │   │
│   │  ──────────────────────────────────────────────  │   │
│   │  今日は新しいゲームをプレイします... (辨識中)       │   │
│   │  今天我們來玩一款新遊戲...                        │   │
│   └──────────────────────────────────────────────────┘   │
│  [▶] [🔊]  ● LIVE                          [CC] [⚙] [⛶] │
└──────────────────────────────────────────────────────────┘
```

#### B. 擴充套件 Popup 控制面板

```text
┌────────────────────────────────────┐
│  直播雙語字幕 (Firefox)    [● 就緒] │
├────────────────────────────────────┤
│  [  ▶ 開始翻譯目前直播  ]            │
│                                    │
│  今日用量：12.5 / 60 分｜142 / 800次│
│  [████░░░░░░░░░░░░░░░░] 21%        │
│  估算費用：約 $0.11 (僅供參考)       │
│  [重設今日計數]  (熔斷時顯示[解除鎖定])│
├────────────────────────────────────┤
│  ▸ 額度保護設定                     │
│    模式：(●) 免費安全  ( ) 自訂預算  │
│    [免費模式顯示]                   │
│      每日時間：[ 60 ] 分鐘          │
│      每日請求：[ 800 ] 次           │
│    [自訂預算顯示]                   │
│      每日預算：$ [ 0.20 ] USD       │
│  ▸ 字幕外觀                         │
│    字體大小：[ 中 ▾ ] 透明度：[80%] │
│  ▸ API Key 設定                     │
│    Gemini Key：[ •••••••• ] [測試]  │
│    ℹ 建議用未綁定計費之免費專案 Key  │
└────────────────────────────────────┘
```

---

## 6. 留給實作者決定的細節（What's Left to the Builder）

- 確切的檔案目錄與模組拆分（維持扁平清晰的原生 ES Modules，零建置打包依賴）。
- 字幕字型族、描邊陰影與過渡動畫細節。
- 純邏輯模組（PCM 降採樣、RMS VAD、額度計算與熔斷器、繁中跳過判斷、翻譯佇列）的單元測試實作（建議使用 Node.js 內建 `node:test`）。
- 「測試連線」按鈕的輕量驗證實作（送一則極短文本至 `gemini-3.5-flash-lite` 確認 Key 有效且未受限）。

---

## 7. 我預先替你做的預設決定（請於審核時確認或修改）

1. **分頁切換與多分頁行為**：將直播分頁切到背景（非子母畫面）時暫停送音訊以省額度，切回時自動恢復；全瀏覽器同一時間只翻譯一個分頁（開新分頁翻譯會自動停掉舊分頁）。
2. **觸發配額熔斷後**：嚴禁自動重試，隔日自動恢復；同時在 Popup 提供需確認的「手動解除鎖定」按鈕（以免僅因短暫 RPM 限速被鎖死整天），更換 API Key 時也會自動解鎖。
3. **保護模式預設值**：預設啟用「免費安全模式（每日 60 分鐘／800 次請求）」；切換「自訂預算模式」後改以每日美元預算（預設 \$0.20）單獨控管，不被免費分鐘上限卡死。
4. **支援範圍與換頁行為**：首版專注於 YouTube；切換到不同影片或關閉分頁時自動停止翻譯，避免忘記關而消耗額度。
