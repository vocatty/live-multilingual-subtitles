# 直播即時雙語字幕（繁體中文）— Firefox & Chrome 開源擴充套件

一款純原生 JavaScript（零外部套件、零本機後端）的 **Firefox + Chrome 雙平台 Manifest V3** 瀏覽器擴充套件：在觀看外語 YouTube 直播或影片時，**自動偵測說話語言**並即時翻譯為台灣繁體中文，直接在影片播放器內疊加雙語字幕（全螢幕自動跟隨），且內建**三道額度熔斷防線**避免產生額外費用。

## 核心特色

- **跨瀏覽器一份程式碼**：同時支援 **Firefox（140+）** 與 **Chrome（MV3）**，免裝虛擬音效卡或本機 Python 後端。
- **不依賴 YouTube 內建 CC**：直接從頁面 `<video>` 以 Web Audio API 分流音訊（並保持原本喇叭正常發聲），就算直播沒開字幕也能即時翻譯。
- **自動多語偵測 + 雙語疊加字幕**：由 `gemini-3.5-transcribe-live` 自動偵測 80+ 種語言（支援多語混講），再由 `gemini-3.5-flash-lite` 譯為自然台灣繁體中文。
- **三道額度熔斷保護（避免意外帳單）**：
  1. **API 配額即時硬熔斷**：偵測到 HTTP `429`、`RESOURCE_EXHAUSTED`、WebSocket `1008` 等配額錯誤，立即斷線停機且**零重試**。
  2. **本地每日硬上限**：預設「免費安全模式」（每日上限 60 分鐘 / 800 次翻譯，跨日自動歸零）；亦可切換「自訂預算模式」（自訂每日估算美元上限），兩者互斥，達 80% 提示、達 100% 立即停機。
  3. **省額度連動**：客戶端靜音偵測（靜音 2 秒暫停送音）、影片暫停／靜音／切背景分頁自動暫停、換影片自動停止、全域單例獨佔（避免多分頁同時雙倍消耗）。

---

## 第一步：取得「免費不扣款」的 Gemini API Key

1. 前往 [Google AI Studio](https://aistudio.google.com/) 登入 Google 帳號。
2. 點選 **Get API Key → Create API key**，建立一個**未綁定 Google Cloud 信用卡計費（Free Tier）**的專案金鑰。
3. 如此即使達到免費額度上限，Google 端會直接回傳 `429` 並由本插件立即停機，從根源確保**零額外費用**。

---

## 本機安裝試用

### 在 Firefox 試用
1. 開啟網址 `about:debugging#/runtime/this-firefox`。
2. 點選 **載入暫時附加元件…（Load Temporary Add-on…）**。
3. 選擇本專案根目錄下的 `manifest.json`。
4. 開啟任意 YouTube 直播頁面，點工具列圖示填入 API Key → 按「測試」→ 按「開始翻譯目前直播」。

### 在 Chrome / Edge 試用
1. 先執行打包產生 Chrome 專用解壓目錄（需 Node.js 20+）：
   ```bash
   npm run package
   ```
2. 開啟 `chrome://extensions/`，打開右上角 **開發人員模式**。
3. 點選 **載入未封裝項目（Load unpacked）**，選擇產生的 `dist/chrome` 資料夾即可。

---

## 測試與雙商店打包

```bash
# 執行全套單元測試與雙商店合規靜態掃描（零外部 npm 依賴）
npm test

# 同時產出 Firefox AMO 與 Chrome Web Store 上架用 .zip
npm run package
```

執行 `npm run package` 後會在 `dist/` 產生：
- `dist/live-bilingual-subtitles-firefox-v1.0.0.zip`（直接上傳 Firefox AMO）
- `dist/live-bilingual-subtitles-chrome-v1.0.0.zip`（直接上傳 Chrome Web Store）
- `dist/chrome/`（Chrome 本地載入測試用解壓目錄）

---

## 上架至 Firefox Add-ons (AMO) 與 Chrome Web Store 清單

> 發佈前建議先將 `manifest.json` 中的 `homepage_url` 與 `browser_specific_settings.gecko.id` 改成你自己的 GitHub 倉庫與專屬 ID。

### Firefox Add-ons (addons.mozilla.org)
1. 登入 [AMO Developer Hub](https://addons.mozilla.org/developers/)，選擇「提交新的附加元件」。
2. 上傳 `dist/live-bilingual-subtitles-firefox-v1.0.0.zip`（本專案為未混淆之純原生 JS，無需另附原始碼壓縮包）。
3. `manifest.json` 已內建 2025/11 起強制要求的 `data_collection_permissions: { "required": ["websiteContent"] }` 與 `strict_min_version: "140.0"`。
4. 隱私權政策欄位直接貼上本專案 [PRIVACY.md](./PRIVACY.md) 內容即可。

### Chrome Web Store
1. 登入 [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole)。
2. 上傳 `dist/live-bilingual-subtitles-chrome-v1.0.0.zip`（已自動轉為 `service_worker` 並使用全尺寸 PNG 圖示）。
3. 權限理由填寫：
   - `storage`：於本機儲存使用者的 Gemini API Key、字幕外觀偏好與每日額度防呆計數。
   - `host_permissions`：`youtube.com` 用於擷取使用者主動啟動之影片音訊並疊加雙語字幕；`generativelanguage.googleapis.com` 用於連線使用者自備金鑰之 Gemini 轉錄與翻譯 API。
4. 隱私權分頁勾選僅處理使用者主動觸發之網站內容且不傳輸予開發者，並附上 GitHub 上的 `PRIVACY.md` 連結。

---

## 授權條款

本專案採 [MIT License](./LICENSE) 開源釋出。
