# 隱私權政策（Privacy Policy）

**最後更新日期 / Last Updated:** 2026-11-29

## 繁體中文

本擴充套件（「直播即時雙語字幕（繁體中文）」）為開源、無開發者伺服器之純瀏覽器擴充功能。我們重視您的隱私，說明如下：

1. **零開發者資料收集**：本擴充套件不架設任何開發者伺服器，不收集、不儲存、亦不出售任何個人識別資訊、瀏覽紀錄、Cookie 或分析遙測資料。
2. **頁面音訊與字幕資料流向（`websiteContent`）**：
   - 僅在您**主動點擊「開始翻譯目前直播」**後，擴充套件才會擷取當前作用中 YouTube 分頁的影片音訊（16kHz PCM），並透過您自行輸入的 Google Gemini API Key 直接傳送至 Google Gemini API（`generativelanguage.googleapis.com`）進行語音轉文字與繁體中文翻譯。
   - 停止翻譯、暫停播放、靜音、切換至其他分頁超過 30 秒、切換影片或關閉分頁時，擴充套件會立即停止傳送音訊。
3. **本機儲存資料**：您的 Gemini API Key、字幕外觀偏好、額度上限設定與每日估算用量，皆僅儲存在您瀏覽器本機的 `storage.local` 中，絕不外傳至第三方（除上述 Google Gemini API 驗證與呼叫外）。
4. **第三方服務條款**：音訊與轉錄文本傳送至 Google Gemini API 後，受 Google Gemini API 服務條款與隱私政策規範。

---

## English

**Live Bilingual Subtitles (Traditional Chinese)** is an open-source, serverless browser extension.

1. **No Developer Data Collection**: This extension does not operate any developer-controlled backend server and does not collect, track, store, or sell personally identifiable information, browsing history, cookies, or analytics telemetry.
2. **Website Content Processing (`websiteContent`)**:
   - Only when the user **explicitly clicks "Start Translation"** on a YouTube tab does the extension capture the playing `<video>` audio stream (16kHz PCM) and transmit it directly to the Google Gemini API (`generativelanguage.googleapis.com`) using the user's own Gemini API key for real-time speech transcription and Traditional Chinese translation.
   - Transmission stops immediately when the user stops translation, pauses/mutes the video, switches tabs, navigates to another video, or closes the tab.
3. **Local Storage Only**: Your Gemini API key, display preferences, daily budget caps, and local daily usage counters are stored exclusively in your browser's local extension storage (`storage.local`).
4. **Third-Party Terms**: Data sent to Google Gemini API is governed by Google's Gemini API Terms of Service and Privacy Policy.
