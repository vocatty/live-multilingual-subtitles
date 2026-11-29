# 直播即時多語翻譯字幕 — Firefox & Chrome 開源擴充套件

一款純原生 JavaScript（零外部套件、零本機後端）的 **Firefox + Chrome 雙平台 Manifest V3** 瀏覽器擴充套件：在觀看外語 YouTube 直播或影片時，**自動偵測說話語言**並即時翻譯成**任意指定目標語言**，支援**雙語字幕／純翻譯字幕切換**、**多款主流 AI 翻譯模型（Gemini / ChatGPT / Claude / DeepSeek / Groq / OpenRouter / Ollama）**，並內建**三道額度熔斷防線**避免產生額外費用。

## 核心特色

- **跨瀏覽器一份程式碼**：同時支援 **Firefox（140+）** 與 **Chrome（MV3）**，免裝虛擬音效卡或本機 Python 後端。
- **不依賴 YouTube 內建 CC**：直接從頁面 `<video>` 以 Web Audio API 分流音訊（保持原聲正常播放），沒開自動字幕的直播也能即時翻譯。
- **可指定目標翻譯語言**：內建繁體中文（台灣）、簡體中文、英文、日文、韓文、西班牙文、法文、德文、泰文、越南文，並支援自訂任何其他語言名稱；原文已屬目標語言時自動跳過省額度。
- **多語系 UI 介面**：預設依使用者系統／瀏覽器語言自動顯示（支援繁體中文、簡體中文、English、日本語、한국어），亦可於彈窗右上角隨時手動切換並即時生效；同時內建雙商店標準 `_locales/` 語系檔。
- **三種字幕顯示模式即時切換**：
  - **雙語字幕（原文＋譯文）**
  - **僅顯示翻譯字幕**
  - **僅即時原文字幕（不翻譯）**：完全不呼叫文字翻譯 LLM，零翻譯費用與零翻譯延遲，只靠即時語音轉錄即可顯示字幕。
- **三種延遲與翻譯引擎模式**：
  - **低延遲模式（預設）**：400ms 快速斷句 VAD ＋ 草稿句中搶跑預覽翻譯 ＋ 全供應商 SSE 串流逐字輸出，體感約 1.0–1.8 秒且支援所有翻譯模型。
  - **省額度標準模式**：800ms 斷句，只翻譯定稿句＋SSE 串流，最節省翻譯請求次數。
  - **極速同聲傳譯模式（`gemini-3.5-live-translate-preview`）**：單條 WebSocket 邊聽邊譯，體感約 0.8–1.3 秒（不需額外文字翻譯模型，付費層參考費率約 \$0.0368/分，Free Tier 免費）。
- **多供應商語音辨識與翻譯引擎（支援 100% 全本機／區網離線零費用！）**：
  - **語音辨識（聽直播）可選**：
    - **Google Gemini Live Transcribe**（預設，支援 80+ 語言自動偵測與免費額度）
    - **本機／區網／相容 Whisper（`/v1/audio/transcriptions`）**：直接連本機或區網內另一台機器的 Speaches（`faster-whisper-server`）、`whisper.cpp`、LocalAI（例如 `http://192.168.1.50:8000/v1`，免 API Key），或雲端 Groq Whisper。
  - **文字翻譯（自由選用）**：
    - **Google Gemini**（預設 `gemini-3.5-flash-lite`，可直接共用同一把 Gemini Key）
    - **OpenAI / ChatGPT**（預設 `gpt-4o-mini`，可自填 `gpt-4.1-mini` 等）
    - **Anthropic / Claude**（預設 `claude-haiku-4-5`，可自填 `claude-sonnet-4-5` 等）
    - **OpenAI 相容自訂端點**（支援本機與區網私有 IP 如 `http://192.168.1.50:11434/v1`，涵蓋 Ollama、LM Studio、vLLM、llama.cpp、DeepSeek、Groq、OpenRouter；採單一網域按需動態授權，明文 HTTP 僅限本機與私有區網，公網強制 HTTPS）。
- **三道額度熔斷保護**：
  1. **API 配額即時硬熔斷**：任何供應商回傳 HTTP `429`、`402`、`RESOURCE_EXHAUSTED`、`insufficient_quota`、餘額不足或 WebSocket `1008`，立即斷線停機且**零重試**。
  2. **本地每日硬上限**：預設「免費安全模式」（每日 60 分鐘 / 800 次翻譯）；亦可切換「自訂預算模式」（依所選供應商參考費率設定每日美元上限），跨日自動歸零。
  3. **省額度連動**：靜音 2 秒暫停送音、影片暫停／靜音／切背景分頁自動暫停、換影片自動停止、全域單例獨佔。

---

## 本機安裝試用

### 在 Firefox 試用
1. 前往 `about:debugging#/runtime/this-firefox`。
2. 點選 **載入暫時附加元件…**，選取根目錄下的 `manifest.json`。
3. 開啟 YouTube 直播頁面，點工具列圖示填入 Gemini 語音 Key（並可選擇翻譯目標語言、雙語／純翻譯模式及翻譯模型）→ 按「測試」→ 按「▶ 開始翻譯目前直播」。

### 在 Chrome / Edge 試用
1. 執行打包產生 Chrome 專用解壓目錄（需 Node.js 20+）：
   ```bash
   npm run package
   ```
2. 前往 `chrome://extensions/` → 開啟 **開發人員模式** → 點 **載入未封裝項目**，選擇 `dist/chrome`。

---

## 測試與雙商店打包

```bash
npm test
npm run package
```

執行 `npm run package` 後會在 `dist/` 產出：
- `dist/live-bilingual-subtitles-firefox-v1.4.0.zip`（上傳 Firefox AMO）
- `dist/live-bilingual-subtitles-chrome-v1.4.0.zip`（上傳 Chrome Web Store）
- `dist/chrome/`（Chrome 本地試用目錄）

---

## 上架至 Firefox AMO 與 Chrome Web Store 注意事項

> 發佈前請先將 `manifest.json` 的 `homepage_url` 與 `browser_specific_settings.gecko.id` 替換為你自己的 GitHub 倉庫與專屬 ID。

- **Firefox AMO**：上傳 `dist/live-bilingual-subtitles-firefox-v1.1.0.zip`，隱私權政策貼上 [PRIVACY.md](./PRIVACY.md)；`manifest.json` 已內建 `data_collection_permissions: { "required": ["websiteContent"] }` 與 `optional_host_permissions`。
- **Chrome Web Store**：上傳 `dist/live-bilingual-subtitles-chrome-v1.1.0.zip`；權限理由填寫 `storage`（本地儲存設定與每日防呆計數）、`host_permissions`（YouTube 字幕與主流 AI API 端點）、`optional_host_permissions`（僅於使用者選用自訂 OpenAI 相容端點時動態請求該單一網域權限）。

---

## 授權條款

本專案採 [MIT License](./LICENSE) 開源釋出。
