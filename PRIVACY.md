# 隱私權政策（Privacy Policy）

**最後更新日期 / Last Updated:** 2026-11-29

## 繁體中文

本擴充套件（「直播即時多語翻譯字幕」）為開源、無開發者伺服器之純瀏覽器擴充功能。我們重視您的隱私，說明如下：

1. **零開發者資料收集**：本擴充套件不架設任何開發者伺服器，不收集、不儲存、亦不出售任何個人識別資訊、瀏覽紀錄、Cookie 或分析遙測資料。
2. **頁面音訊與字幕資料流向（`websiteContent`）**：
   - 僅在您**主動點擊「開始使用」**後，擴充套件才會擷取當前作用中 YouTube（`https://www.youtube.com/*`）或 Twitch（`https://www.twitch.tv/*`）分頁的影片音訊（16kHz PCM），並傳送至**您自行選定的語音辨識引擎**：Google Gemini API（`generativelanguage.googleapis.com`），或您於本機／區網自建並額外授權之 OpenAI 相容 Whisper 語音伺服器（例如 Speaches / faster-whisper / whisper.cpp，資料完全留於本機或區網內）。
   - 轉錄完成的字幕文本會傳送至**您自行選定的文字翻譯模型供應商**進行翻譯：Google Gemini、OpenAI / ChatGPT、Anthropic / Claude，或您於設定中手動填寫並額外授權連線權限的自訂／本機／區網 OpenAI 相容端點（如 Ollama、LM Studio、vLLM、DeepSeek、Groq、OpenRouter）。若選擇「僅即時原文字幕（不翻譯）」，則完全不呼叫任何文字翻譯模型。
   - 停止翻譯、暫停播放、靜音、廣告插播期間、切換至其他分頁超過 30 秒、切換影片／頻道或關閉分頁時，擴充套件會立即暫停或停止傳送音訊。
3. **本機儲存資料**：您的 API Keys、目標語言與翻譯模型偏好、字幕外觀、額度上限設定與每日估算用量，皆僅儲存在您瀏覽器本機的 `storage.local` 中，絕不外傳至開發者或任何未經您選擇的第三方。
4. **第三方服務條款**：音訊與轉錄文本傳送至您所選 AI 供應商後，受該供應商之 API 服務條款與隱私權政策規範。

---

## English

**Live Multilingual Subtitles** is an open-source, serverless browser extension.

1. **No Developer Data Collection**: This extension does not operate any developer-controlled backend server and does not collect, track, store, or sell personally identifiable information, browsing history, cookies, or analytics telemetry.
2. **Website Content Processing (`websiteContent`)**:
   - Only when the user **explicitly clicks "Start"** on a YouTube (`https://www.youtube.com/*`) or Twitch (`https://www.twitch.tv/*`) tab does the extension capture the playing `<video>` audio stream (16kHz PCM) and transmit it directly to the user's chosen speech recognition engine (Google Gemini API or a user-configured local/LAN OpenAI-compatible Whisper server).
   - Transcribed text segments are then sent directly to the **translation LLM provider chosen by the user**: Google Gemini (`generativelanguage.googleapis.com`), OpenAI (`api.openai.com`), Anthropic Claude (`api.anthropic.com`), or a user-configured OpenAI-compatible endpoint (such as DeepSeek, Groq, OpenRouter, or local Ollama) after explicit runtime host permission approval.
   - Transmission pauses or stops immediately when the user stops translation, pauses/mutes the video, during Twitch ad breaks, switches tabs, navigates to another video/channel, or closes the tab.
3. **Local Storage Only**: Your API keys, provider/language settings, subtitle appearance preferences, daily budget caps, and local usage counters are stored exclusively in your browser's local extension storage (`storage.local`).
4. **Third-Party Terms**: Data sent to your chosen AI API provider(s) is governed by their respective API Terms of Service and Privacy Policies.
