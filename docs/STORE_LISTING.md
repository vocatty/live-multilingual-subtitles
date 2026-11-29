# Firefox AMO ＆ Chrome Web Store 三語上架文案包（繁體中文 / English / 日本語）

本文件整理了上架 **Firefox Add-ons (AMO)** 與 **Chrome Web Store** 所需的完整欄位文案、權限審查理由與送審檢查清單，打開後台直接複製貼上即可。

> **已就緒之專案資訊**：
> 1. GitHub 倉庫：`https://github.com/vocatty/live-multilingual-subtitles`
> 2. Firefox AMO ID：`live-multilingual-subtitles@vocatty.github.io`
> 3. 贊助連結（非台灣地區適用）：`https://ko-fi.com/Z1J32BHRUX`
> 4. 上傳套件（已由 `npm run package` 產出）：
>    - `dist/live-bilingual-subtitles-firefox-v1.4.0.zip`（上傳 Firefox AMO）
>    - `dist/live-bilingual-subtitles-chrome-v1.4.0.zip`（上傳 Chrome Web Store）

---

## 一、商店多語系簡介與詳細說明

### 繁體中文（zh-TW）
- **套件名稱**：直播即時多語翻譯字幕
- **簡短摘要（Summary）**：
  自動偵測 YouTube 直播語音語言並即時翻譯成指定語言，支援雙語／純翻譯／僅原文字幕切換、多款主流雲端與本機／區網 AI 模型，內建額度自動停機保護。
- **詳細說明（Description）**：
  觀看外語 YouTube 直播時沒有字幕，或直播主隨時切換語言嗎？本開源擴充套件直接從影片播放器擷取音訊（不依賴 YouTube 內建自動字幕），即時辨識語音並翻譯成你指定的語言，以全螢幕相容的覆蓋層直接顯示在影片上。

  【核心功能】
  • 三種字幕模式即時切換：雙語字幕（原文＋譯文）、僅顯示翻譯字幕、僅即時原文字幕（不翻譯，零翻譯成本）。
  • 可自由指定目標翻譯語言：繁體中文、簡體中文、英文、日文、韓文、西班牙文、法文、德文、泰文、越南文及任意自訂語言。
  • 三種延遲引擎模式：低延遲模式（400ms 斷句＋草稿搶跑預覽＋SSE 串流）、省額度標準模式、以及 Gemini Live Translate 極速同聲傳譯模式（約 1 秒延遲）。
  • 支援主流雲端與全本機／區網模型：語音辨識可選 Google Gemini（有免費額度）或本機／區網 Whisper（/v1/audio/transcriptions）；文字翻譯可選 Gemini、ChatGPT (OpenAI)、Claude (Anthropic) 或任何 OpenAI 相容端點（Ollama、LM Studio、vLLM、DeepSeek、Groq、OpenRouter）。
  • 三道額度保護避免額外費用：偵測 429／402／配額錯誤立即停機且零重試；內建本地每日上限；影片暫停、靜音、背景分頁與換頁自動暫停／停止。
  • 多語系 UI 介面：自動依系統語言顯示（繁中／簡中／英／日／韓），亦可隨時手動切換。

  【操作步驟】
  1. 開啟任意 YouTube 直播或影片分頁，點擊擴充套件圖示。
  2. 選擇語音辨識引擎（預設 Gemini 免費 API Key，或切換為本機／區網 Whisper）並按「測試」。
  3. 選擇字幕模式、目標語言與翻譯模型（選 Gemini 可共用同一把 Key）。
  4. 按下「▶ 開始使用」即可於播放器內看到即時字幕，拖曳字幕頂部橫條可上下調整高度。

  【隱私與開源】
  本套件為 MIT 開源專案（https://github.com/vocatty/live-multilingual-subtitles），無任何開發者後端伺服器。所有 API Key 與偏好設定僅儲存於本機瀏覽器，音訊與文字僅於您手動按下「開始使用」時直接傳送至您指定的 AI 端點。

  【支持開源開發（自願贊助）】
  本套件完全免費開源。若您位於非台灣地區並願意小額支持維護：https://ko-fi.com/Z1J32BHRUX（非台灣地區適用；台灣境內贊助方式將另行提供）。

---

### English (en-US)
- **Extension Name**: Live Multilingual Subtitles for YouTube
- **Short Summary**:
  Auto-detect livestream speech language and show real-time translated or original subtitles on YouTube. Supports bilingual/translation-only/source-only modes, cloud & local/LAN AI models, and automatic quota shutoff.
- **Full Description**:
  Watching a foreign-language YouTube livestream with no auto-captions or a multilingual host? This open-source extension captures audio directly from the YouTube `<video>` element (no YouTube CC required), transcribes speech in real time, and overlays customizable subtitles inside the player — even in fullscreen mode.

  KEY FEATURES
  • 3 Subtitle Modes (switch live anytime): Bilingual (Source + Translation), Translation Only, or Live Subtitles Only (no LLM translation calls).
  • Customizable Target Language: Built-in Traditional Chinese, Simplified Chinese, English, Japanese, Korean, Spanish, French, German, Thai, Vietnamese, plus custom language input.
  • 3 Latency Modes: Low Latency (400ms VAD + speculative draft preview + SSE streaming), Quota Saver, and Ultra-Fast Live Translate (~1s via Gemini Live Translate).
  • Cloud Multi-LLM + 100% Local / LAN Self-Hosted: Choose Google Gemini (Free Tier available) or local/LAN OpenAI-compatible Whisper (`/v1/audio/transcriptions`) for speech; choose Gemini, OpenAI (ChatGPT), Anthropic (Claude), or any OpenAI-compatible endpoint (Ollama, LM Studio, vLLM, DeepSeek, Groq, OpenRouter) on localhost or private LAN IPs.
  • 3-Layer Quota Protection: Instant zero-retry stop on HTTP 429/402 or quota errors, daily local caps (Free Safe Mode or Custom USD Budget Mode), and auto-pause on silence, video pause/mute, background tabs, or video changes.
  • Multi-Language UI: Follows your system language automatically (English, Traditional/Simplified Chinese, Japanese, Korean) or switch manually anytime.

  HOW TO USE
  1. Open any YouTube livestream or video tab and click the extension icon.
  2. Pick your Speech Recognition Engine (default: Google Gemini API key, or local/LAN Whisper) and click Test.
  3. Choose Subtitle Mode, Target Language, and Translation Provider (Gemini reuses the key above automatically).
  4. Click "▶ Start" to display live subtitles inside the player. Drag the subtle top bar vertically to reposition.

  PRIVACY & OPEN SOURCE
  MIT-licensed (https://github.com/vocatty/live-multilingual-subtitles) with zero developer backend servers. API keys stay strictly in local browser storage, and audio/text are transmitted only when you explicitly start a session, directly to your chosen provider or local server.

  VOLUNTARY SUPPORT
  100% free and open source. If you are outside Taiwan and would like to support development: https://ko-fi.com/Z1J32BHRUX (for supporters outside Taiwan; a Taiwan domestic option will be added later).

---

### 日本語 (ja)
- **拡張機能名**: YouTube ライブ多言語リアルタイム翻訳字幕
- **短い概要（Summary）**：
  YouTubeライブ配信の音声言語を自動検出し指定言語へリアルタイム翻訳。二言語・翻訳のみ・原文のみ切替、主要クラウド＆ローカル/LAN AI対応、課金防止の自動停止機能付き。
- **詳細説明（Description）**：
  自動字幕（CC）がない海外の YouTube ライブ配信や、複数言語が飛び交う配信をリアルタイムで理解したい方のためのオープンソース拡張機能です。YouTube の `<video>` から直接音声を取得して文字起こし・翻訳し、フルスクリーンにも対応した字幕をプレーヤー内に表示します。

  【主な機能】
  • 3つの字幕モードを即時切替：二言語字幕（原文＋訳文）、翻訳字幕のみ、原文リアルタイム字幕のみ（翻訳なし・翻訳コストゼロ）。
  • 翻訳先言語を自由に選択：日本語・繁體中文・简体中文・英語・韓国語・スペイン語・フランス語・ドイツ語・タイ語・ベトナム語・カスタム言語に対応。
  • 3つの遅延モード：低遅延モード（400ms VAD＋発話途中プレビュー＋SSE ストリーミング）、節約標準モード、超高速同時通訳モード（Gemini Live Translate・約1秒遅延）。
  • クラウド多モデル＋100% ローカル／LAN 完結対応：音声認識は Google Gemini（無料枠対応）またはローカル／LAN Whisper（/v1/audio/transcriptions）を選択可能。翻訳は Gemini、ChatGPT (OpenAI)、Claude (Anthropic)、Ollama・LM Studio・vLLM・DeepSeek・Groq・OpenRouter などの OpenAI 互換エンドポイントに対応。
  • 意図しない課金を防ぐ3重保護：429／402／上限エラー検知時に即座にリトライなしで停止、日次ローカル上限、無音・一時停止・バックグラウンドタブ・動画移動での自動停止。
  • 多言語UI：ブラウザのシステム言語に自動追従（日本語・繁體中文・简体中文・English・한국어）、いつでも手動切替可能。

  【使い方】
  1. YouTube のライブ配信または動画ページを開き、ツールバーの拡張アイコンをクリックします。
  2. 音声認識エンジン（既定は Gemini 無料枠 API キー、またはローカル／LAN Whisper）を設定して「テスト」を押します。
  3. 字幕モード・翻訳先言語・翻訳モデルを選びます（Gemini 同士なら上のキーを共用可能）。
  4. 「▶ 開始」を押すとプレーヤー上に字幕が表示されます。上部のハンドルを上下ドラッグして高さ調整が可能です。

  【プライバシーとオープンソース】
  MIT ライセンスのオープンソース（https://github.com/vocatty/live-multilingual-subtitles）であり、開発者サーバーは一切存在しません。API キーや設定はブラウザのローカルストレージのみに保存され、ユーザーが明示的に「開始」を押した間だけ、指定した AI エンドポイントへ直接送信されます。

  【開発支援（任意）】
  完全無料・オープンソースです。台湾以外の地域から応援いただける場合：https://ko-fi.com/Z1J32BHRUX（台湾以外の方向け）。

---

## 二、雙商店審查表單必填說明（建議英文填寫以利全球審核員快速通過）

### 1. Single Purpose Description（Chrome Web Store 單一用途說明）
> Capture audio from user-selected YouTube livestreams/videos to provide real-time speech transcription and multilingual subtitle translation overlaid inside the YouTube player.

### 2. Permission Justifications（權限理由）
- **`storage`**: Store user preferences (UI language, target language, subtitle mode, appearance), user-supplied API keys, and local daily usage counters for automatic quota shutoff.
- **`host_permissions`**:
  - `https://www.youtube.com/*`: Capture `<video>` audio via Web Audio API only when the user clicks Start, and render the subtitle overlay inside `#movie_player`.
  - `https://generativelanguage.googleapis.com/*`, `https://api.openai.com/*`, `https://api.anthropic.com/*`: Send audio/text directly from the extension background script to the user's chosen AI API using their own API key.
- **`optional_host_permissions` (`https://*/*`, `http://*/*`)**: Never requested at install time. Requested at runtime for a single specific origin only when the user configures a custom OpenAI-compatible LLM or Whisper endpoint (HTTPS for public APIs, or HTTP strictly validated in code for localhost / RFC1918 private LAN IPs only).

### 3. AMO 審核員備註（Notes to Reviewers — Firefox AMO）
> - Pure vanilla ES Modules with zero third-party npm packages, zero bundling, and zero minification/obfuscation. All code is directly readable inside the uploaded ZIP.
> - Zero `innerHTML` / `outerHTML` / `eval` / `new Function` / remote code execution.
> - `data_collection_permissions.required` declares `["websiteContent"]` because the extension transmits YouTube `<video>` audio/transcripts directly to the user's chosen AI API (or local LAN server) strictly when the user clicks Start. No data is ever sent to the developer.
> - To test: load the extension on any YouTube video/livestream, open the popup, enter a Google AI Studio Gemini API key (or a local OpenAI-compatible Whisper server URL), click Test, and click Start.

---

## 三、分類與商店圖片資產建議
- **建議分類**：Accessibility（無障礙工具）或 Productivity（生產力工具）
- **Chrome Web Store 額外需要上傳的展示圖**（需在商店後台上傳，不包含在 `.zip` 內）：
  - 商店圖示：`icons/icon-128.png`（專案已內建！）
  - 截圖（至少 1 張，`1280x800` 或 `640x400` PNG/JPEG）：建議開啟一場外語 YouTube 直播，把雙語字幕與 Popup 設定面板一起截圖作為封面。
- **Firefox AMO**：上傳 `dist/live-bilingual-subtitles-firefox-v1.4.0.zip` 後，在「隱私權政策」貼上 [PRIVACY.md](../PRIVACY.md)，並在「支援／贊助連結（Contribution URL）」填入 `https://ko-fi.com/Z1J32BHRUX` 即可。
