# 直播即時多語翻譯字幕（Live Subtitles for YouTube & Twitch）

**繁體中文** | [English](./docs/README.en.md) | [日本語](./docs/README.ja.md)

一款純原生 JavaScript（零外部套件、零混淆、零開發者伺服器）的開源 **Firefox & Chrome Manifest V3** 擴充套件。觀看外語 **YouTube** 或 **Twitch** 直播與影片（VOD）時，直接從影片音訊**自動偵測說話語言**，即時產生原文字幕或翻譯成你指定的目標語言，疊加於播放器內（**劇院模式與全螢幕自動跟隨**），支援 **Twitch 廣告期間自動暫停省額度、結束後自動續翻**，並內建嚴格的**三道額度熔斷保護**避免意外帳單。

## 安裝下載（瀏覽器商店）

- **Chrome / Edge / Brave（Chrome 線上應用程式商店）**：[立即安裝 Live Multilingual Subtitles](https://chromewebstore.google.com/detail/live-multilingual-subtitl/ogpfmbmnbiddklnfeojlcgdmgipfjnig)
- **Firefox（Firefox Add-ons / AMO）**：審核中，通過後將補上商店連結（目前可先參考下方[本機開發與試用](#本機開發測試與雙商店打包)於 `about:debugging` 載入）

---

## 主要用途與核心特色

- **支援 YouTube 與 Twitch 直播／VOD（不依賴平台自動字幕）**：直接透過 Web Audio API 分流頁面 `<video>` 音訊（並維持原聲正常播放），即使直播主未開啟自動字幕或多語混講也能即時辨識。
- **劇院模式、全螢幕與廣告切換自動續翻**：
  - 切換 Twitch 劇院模式（Theatre Mode）或全螢幕時，字幕無損跟隨播放器容器且不遮擋右側聊天室，並自動維持在可視高度內。
  - 偵測 Twitch 廣告播放期間自動暫停送音以節省額度；廣告結束或播放器重建 `<video>` 時自動重綁並無縫續翻（免手動重啟）。
- **中置人聲增強與可調人聲門檻（即時生效）**：可依實況遊戲音量即時開啟立體聲中置人聲強化（衰減側向 3D 遊戲 NPC 與背景音樂，搭配擷取支路 100Hz 高通濾波）並微調人聲音量門檻，不影響影片原聲播放。
- **三種字幕顯示模式（即時切換）**：
  - **雙語字幕（原文＋譯文）**
  - **僅顯示翻譯字幕**
  - **僅即時原文字幕（不翻譯）**：完全不呼叫文字翻譯 LLM，零翻譯成本與延遲。
- **可指定任意翻譯目標語言**：內建繁體中文（台灣）、簡體中文、英文、日文、韓文、西班牙文、法文、德文、泰文、越南文，並支援自訂任何語言名稱。
- **三種延遲與引擎模式**：
  - **低延遲模式（預設）**：400ms 快速斷句 VAD ＋ 草稿句中搶跑預覽 ＋ 全供應商 SSE 串流逐字輸出（體感約 1.0–1.8 秒）。
  - **省額度標準模式**：800ms 斷句，僅翻定稿句＋SSE 串流，最省請求次數。
  - **極速同聲傳譯模式（`gemini-3.5-live-translate-preview`）**：單條 WebSocket 邊聽邊譯（體感約 0.8–1.3 秒，無需額外文字翻譯模型）。
- **雲端多模型 ＋ 100% 全本機／區網離線皆支援**：
  - **語音辨識（STT）**：支援 Google Gemini Live Transcribe（有免費額度），或本機／區網／相容 Whisper（`/v1/audio/transcriptions`，如 Speaches / `faster-whisper-server` / `whisper.cpp` / LocalAI / Groq Whisper）。
  - **文字翻譯（LLM）**：支援 Google Gemini、OpenAI (ChatGPT)、Anthropic (Claude)，以及 OpenAI 相容自訂端點（本機與區網私有 IP 之 Ollama、LM Studio、vLLM、llama.cpp，或雲端 DeepSeek、Groq、OpenRouter）。
- **三道額度保護（避免額外費用）**：
  1. 任何供應商回報 HTTP `429`、`402`、餘額不足或 WebSocket `1008`，立即斷線停機且**零重試**。
  2. 本地每日硬上限（免費安全模式與自訂美元預算模式互斥，跨日自動歸零，達 80% 提醒、達 100% 自動熔斷）。
  3. 靜音 2 秒自動暫停送音、影片暫停／靜音／切背景分頁自動暫停、換影片自動停機、全瀏覽器單例獨佔。
- **多語系 UI 介面**：預設自動跟隨瀏覽器系統語言（繁中／簡中／English／日本語／한국어），亦可於右上角即時手動切換。

---

## 詳細操作教學

### 方式一：最快零安裝（使用 Google Gemini 免費額度）
1. 前往 [Google AI Studio](https://aistudio.google.com/) 建立一把**未綁定信用卡（Free Tier）**的 Gemini API Key。
2. 開啟任意 YouTube 或 Twitch 直播／影片分頁，點擊瀏覽器工具列的本插件圖示。
3. 在「① 語音辨識引擎」維持 `Google Gemini Live Transcribe`，貼上你的 Gemini API Key 並按「**測試**」。
4. 選擇你想要的「字幕模式」、「翻譯目標語言」與「延遲模式」（文字翻譯供應商選 Gemini 時留空即自動共用同一把 Key）。
5. 按下「**▶ 開始使用**」，雙語字幕即會疊加在播放器下方（可拖曳字幕頂部細條調整高度，劇院模式與全螢幕時自動跟隨）。

### 方式二：搭配 ChatGPT / Claude / Groq / DeepSeek 翻譯
1. 「① 語音辨識引擎」填入 Gemini 免費 Key（或自建 Whisper）。
2. 「② 文字翻譯供應商」選擇 **OpenAI (ChatGPT)**、**Anthropic (Claude)** 或 **OpenAI 相容自訂端點**，貼上對應 API Key（及自訂 Base URL 與模型名），按「**測試翻譯**」確認暢通。
3. 按下「**▶ 開始使用**」。

### 方式三：100% 全本機或區網離線（零雲端、零 API 費用）
1. 在本機或區網另一台電腦啟動 OpenAI 相容服務（例如 `faster-whisper-server` 於 `http://192.168.1.50:8000/v1`，Ollama 於 `http://192.168.1.50:11434/v1`；若 Ollama 回 403 請設 `OLLAMA_ORIGINS=*`）。
2. 「① 語音辨識引擎」切換為 **本機／區網／相容 Whisper**，填入 Base URL 與模型名（Key 留空）並按「**測試語音**」（依瀏覽器提示允許該單一區網主機連線）。
3. 「② 文字翻譯供應商」切換為 **OpenAI 相容自訂端點**，填入本機／區網 LLM 的 Base URL 與模型名（Key 留空）並按「**測試翻譯**」。
4. 按下「**▶ 開始使用**」（本機／區網端點將自動以 `$0` 估算費用）。

---

## 本機開發、測試與雙商店打包

```bash
# 執行全套單元測試與雙商店合規靜態掃描（零外部 npm 依賴，需 Node.js 20+）
npm test

# 同時產出 Firefox AMO 與 Chrome Web Store 上架用 .zip（位於 dist/）
npm run package
```

- **Firefox 本機試用**：前往 `about:debugging#/runtime/this-firefox` → 載入暫時附加元件 → 選擇根目錄 `manifest.json`。
- **Chrome / Edge 本機試用**：先執行 `npm run package` → 前往 `chrome://extensions/` → 開啟開發人員模式 → 載入未封裝項目 → 選擇 `dist/chrome`。
- **雙商店上架三語文案與送審指南**：請見 [docs/STORE_LISTING.md](./docs/STORE_LISTING.md) 與 [PRIVACY.md](./PRIVACY.md)。

---

## 支持開發（Donate）

本套件完全免費開源、無任何付費鎖定功能。若覺得這個工具對你有幫助，歡迎自願小額贊助支持維護：
- **台灣地區專用（綠界 ECPay）**：[https://p.ecpay.com.tw/DAD8CD5](https://p.ecpay.com.tw/DAD8CD5)
- **非台灣地區（Ko-fi）**：[https://ko-fi.com/Z1J32BHRUX](https://ko-fi.com/Z1J32BHRUX)
  *(註：受限於 PayPal 台灣境內轉帳規定，台灣地區使用者請使用綠界 ECPay，非台灣地區使用者可使用 Ko-fi。)*

---

## 授權條款

本專案採 [MIT License](./LICENSE) 開源釋出。
