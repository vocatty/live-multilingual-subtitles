# Firefox AMO ＆ Chrome Web Store 三語上架文案包（繁體中文 / English / 日本語）

本文件整理了上架 **Firefox Add-ons (AMO)** 與 **Chrome Web Store** 所需的完整欄位文案、權限審查理由與送審檢查清單，打開後台直接複製貼上即可。

> **已就緒之專案資訊**：
> 1. GitHub 倉庫：`https://github.com/vocatty/live-multilingual-subtitles`
> 2. Chrome Web Store（已上架）：`https://chromewebstore.google.com/detail/live-multilingual-subtitl/ogpfmbmnbiddklnfeojlcgdmgipfjnig`
> 3. Firefox AMO ID：`live-multilingual-subtitles@vocatty.github.io`（審核中）
> 4. 贊助連結：
>    - 台灣地區（綠界 ECPay）：`https://p.ecpay.com.tw/DAD8CD5`
>    - 非台灣地區（Ko-fi）：`https://ko-fi.com/Z1J32BHRUX`
> 5. 上傳套件（已由 `npm run package` 產出）：
>    - `dist/live-bilingual-subtitles-firefox-v1.5.0.zip`（上傳 Firefox AMO）
>    - `dist/live-bilingual-subtitles-chrome-v1.5.0.zip`（上傳 Chrome Web Store）

---

## 一、商店多語系簡介與詳細說明

### 繁體中文（zh-TW）
- **套件名稱**：直播即時多語翻譯字幕
- **簡短摘要（Summary）**：
  自動偵測 YouTube 與 Twitch 直播語音語言並即時翻譯成指定語言，支援劇院模式、廣告切換自動續翻、雙語／純翻譯／原文字幕切換、雲端與本機 AI 及額度保護。
- **詳細說明（Description）**：
  觀看外語 YouTube 或 Twitch 直播與 VOD 時沒有字幕，或直播主隨時切換語言嗎？本開源擴充套件直接從影片播放器擷取音訊（不依賴平台內建自動字幕），即時辨識語音並翻譯成你指定的語言，以支援劇院模式與全螢幕的覆蓋層顯示在影片上。

  【核心功能】
  • 同時支援 YouTube 與 Twitch 直播／VOD：劇院模式與全螢幕無縫跟隨不擋聊天室，Twitch 廣告期間自動暫停省額度、廣告結束後自動續翻。
  • 三種字幕模式即時切換：雙語字幕（原文＋譯文）、僅顯示翻譯字幕、僅即時原文字幕（零翻譯呼叫）。
  • 彈性語言設定：自動偵測直播語音語言，可自由選擇多種常用目標語言或自行輸入任意目標語言。
  • 三種延遲模式：低延遲串流模式（即時草稿預覽）、省額度標準模式，以及極速同聲傳譯模式。
  • 彈性 AI 引擎選擇：支援以自有 API 金鑰連線主流雲端語音與翻譯服務，亦可連線至本機或區域網路的自架相容伺服器。
  • 三道額度保護：遇速率限制或配額錯誤立即停機且零重試；內建本地每日上限；影片暫停、靜音、廣告插播、切換分頁或換台時自動暫停／停機。
  • 多語系介面：依瀏覽器語言自動切換介面語系，亦可隨時手動變更。

  【操作步驟】
  1. 開啟任意 YouTube 或 Twitch 直播／影片分頁，點擊擴充套件圖示。
  2. 設定語音辨識引擎並點擊「測試」確認連線。
  3. 選擇字幕模式、目標語言與翻譯引擎。
  4. 按下「▶ 開始使用」即可於播放器內顯示即時字幕，拖曳字幕頂部橫條可調整高度。

  【隱私與開源】
  本套件採 MIT 授權開源（https://github.com/vocatty/live-multilingual-subtitles），無任何開發者後端伺服器。所有金鑰與設定僅儲存於本機瀏覽器，音訊與文字僅於您手動點擊「開始使用」時直接傳送至您指定的端點。

---

### English (en-US)
- **Extension Name**: Live Subtitles for YouTube & Twitch
- **Short Summary**:
  Auto-detect livestream speech language and show real-time translated or original subtitles on YouTube & Twitch. Supports theatre mode, ad auto-resume, cloud & local/LAN AI models, and automatic quota shutoff.
- **Full Description**:
  Watching a foreign-language YouTube or Twitch livestream/VOD with no auto-captions or a multilingual host? This open-source extension captures audio directly from the `<video>` element (no platform CC required), transcribes speech in real time, and overlays customizable subtitles inside the player — in standard, theatre, and fullscreen modes.

  KEY FEATURES
  • YouTube & Twitch Livestreams/VODs: Losslessly follows Theatre Mode and Fullscreen without blocking chat; automatically pauses during Twitch ads to save quota and resumes translation seamlessly when the stream returns.
  • 3 Subtitle Modes (switch live anytime): Bilingual (Source + Translation), Translation Only, or Live Subtitles Only (no LLM translation calls).
  • Customizable Target Language: Built-in Traditional Chinese, Simplified Chinese, English, Japanese, Korean, Spanish, French, German, Thai, Vietnamese, plus custom language input.
  • 3 Latency Modes: Low Latency (400ms VAD + speculative draft preview + SSE streaming), Quota Saver, and Ultra-Fast Live Translate (~1s via Gemini Live Translate).
  • Cloud Multi-LLM + 100% Local / LAN Self-Hosted: Choose Google Gemini (Free Tier available) or local/LAN OpenAI-compatible Whisper (`/v1/audio/transcriptions`) for speech; choose Gemini, OpenAI (ChatGPT), Anthropic (Claude), or any OpenAI-compatible endpoint (Ollama, LM Studio, vLLM, DeepSeek, Groq, OpenRouter) on localhost or private LAN IPs.
  • 3-Layer Quota Protection: Instant zero-retry stop on HTTP 429/402 or quota errors, daily local caps (Free Safe Mode or Custom USD Budget Mode), and auto-pause on silence, video pause/mute, Twitch ads, background tabs, or video/channel changes.
  • Multi-Language UI: Follows your system language automatically (English, Traditional/Simplified Chinese, Japanese, Korean) or switch manually anytime.

  HOW TO USE
  1. Open any YouTube or Twitch livestream/VOD tab and click the extension icon.
  2. Pick your Speech Recognition Engine (default: Google Gemini API key, or local/LAN Whisper) and click Test.
  3. Choose Subtitle Mode, Target Language, and Translation Provider (Gemini reuses the key above automatically).
  4. Click "▶ Start" to display live subtitles inside the player. Drag the subtle top bar vertically to reposition.

  PRIVACY & OPEN SOURCE
  MIT-licensed (https://github.com/vocatty/live-multilingual-subtitles) with zero developer backend servers. API keys stay strictly in local browser storage, and audio/text are transmitted only when you explicitly start a session, directly to your chosen provider or local server.

  VOLUNTARY SUPPORT
  100% free and open source. If you would like to support development:
  - Taiwan (ECPay): https://p.ecpay.com.tw/DAD8CD5
  - International / Outside Taiwan (Ko-fi): https://ko-fi.com/Z1J32BHRUX

---

### 日本語 (ja)
- **拡張機能名**: YouTube・Twitch ライブ多言語翻訳字幕
- **短い概要（Summary）**：
  YouTube・Twitchライブ配信の音声言語を自動検出し指定言語へリアルタイム翻訳。シアターモード・広告後自動再開・二言語／原文切替・ローカルAI・課金防止の自動停止対応。
- **詳細説明（Description）**：
  自動字幕（CC）がない海外の YouTube や Twitch ライブ配信・VOD、複数言語が切り替わる配信をリアルタイムで理解するためのオープンソース拡張機能です。動画プレーヤーから直接音声を取得して文字起こし・翻訳し、シアターモードやフルスクリーンにも対応する字幕オーバーレイとして表示します。

  【主な機能】
  • YouTube・Twitch ライブ／VOD 両対応：シアターモードやフルスクリーンでも既存字幕を消さずに追従し、Twitch 広告再生中は自動で一時停止して枠を節約、終了後に自動再開します。
  • 3つの字幕モードを即時切替：二言語字幕（原文＋訳文）、翻訳字幕のみ、原文リアルタイム字幕のみ（翻訳リクエストなし）。
  • 柔軟な言語設定：配信音声の言語を自動検出し、主要な翻訳先言語や任意のカスタム言語を指定できます。
  • 3つの遅延モード：低遅延ストリーミングモード（途中プレビュー対応）、節約標準モード、超高速同時通訳モードを搭載。
  • 柔軟な AI エンジン構成：ご自身の API キーで主要クラウド音声・翻訳サービスを利用できるほか、ローカル／LAN 上の互換サーバーにも対応します。
  • 意図しない課金を防ぐ3重保護：レート制限や上限エラー検知時にリトライなしで即時停止、ローカル日次上限、無音・一時停止・広告再生・バックグラウンドタブ・動画／チャンネル切替での自動停止。
  • 多言語 UI：ブラウザの言語設定に自動追従し、いつでも手動で切り替えられます。

  【使い方】
  1. YouTube または Twitch のライブ配信／動画ページを開き、拡張機能アイコンをクリックします。
  2. 音声認識エンジンを設定し、「テスト」で接続を確認します。
  3. 字幕モード・翻訳先言語・翻訳エンジンを選択します。
  4. 「▶ 開始」を押すとプレーヤー上に字幕が表示されます。上部バーのドラッグで高さ調整が可能です。

  【プライバシーとオープンソース】
  MIT ライセンスのオープンソース（https://github.com/vocatty/live-multilingual-subtitles）であり、開発者サーバーは存在しません。API キーや設定はブラウザのローカルストレージのみに保存され、ユーザーが「開始」を押した間だけ指定先のエンドポイントへ直接送信されます。

---

## 二、雙商店審查表單必填說明（建議英文填寫以利全球審核員快速通過）

### 1. Single Purpose Description（Chrome Web Store 單一用途說明）
> Capture audio from user-selected YouTube or Twitch livestreams/VODs to provide real-time speech transcription and multilingual subtitle translation overlaid inside the video player.

### 2. Permission Justifications（權限理由）
- **`storage`**: Store user preferences (UI language, target language, subtitle mode, appearance), user-supplied API keys, and local daily usage counters for automatic quota shutoff.
- **`host_permissions`**:
  - `https://www.youtube.com/*` and `https://www.twitch.tv/*`: Capture `<video>` audio via Web Audio API only when the user clicks Start, and render the subtitle overlay inside the video player (including theatre and fullscreen modes).
  - `https://generativelanguage.googleapis.com/*`, `https://api.openai.com/*`, `https://api.anthropic.com/*`: Send audio/text directly from the extension background script to the user's chosen AI API using their own API key.
- **`optional_host_permissions` (`https://*/*`, `http://*/*`)**: Never requested at install time. Requested at runtime for a single specific origin only when the user configures a custom OpenAI-compatible LLM or Whisper endpoint (HTTPS for public APIs, or HTTP strictly validated in code for localhost / RFC1918 private LAN IPs only).

### 3. AMO 審核員備註（Notes to Reviewers — Firefox AMO）
> - Pure vanilla JavaScript with zero third-party npm packages and zero minification/obfuscation. All code (including the unminified classic `content/content-bundle.js`) is directly readable inside the uploaded ZIP.
> - Zero `innerHTML` / `outerHTML` / `eval` / `new Function` / dynamic `import()` / remote code execution.
> - `data_collection_permissions.required` declares `["websiteContent"]` because the extension transmits YouTube or Twitch `<video>` audio/transcripts directly to the user's chosen AI API (or local LAN server) strictly when the user clicks Start. No data is ever sent to the developer.
> - To test: load the extension on any YouTube or Twitch video/livestream, open the popup, enter a Google AI Studio Gemini API key (or a local OpenAI-compatible Whisper server URL), click Test, and click Start.

---

## 三、分類與商店圖片資產建議
- **建議分類**：Accessibility（無障礙工具）或 Productivity（生產力工具）
- **Chrome Web Store 額外需要上傳的展示圖**（需在商店後台上傳，不包含在 `.zip` 內）：
  - 商店圖示：`icons/icon-128.png`（專案已內建！）
  - 截圖（至少 1 張，`1280x800` 或 `640x400` PNG/JPEG）：建議開啟一場外語 YouTube 或 Twitch 直播，把雙語字幕與 Popup 設定面板一起截圖作為封面。
- **Firefox AMO**：上傳 `dist/live-bilingual-subtitles-firefox-v1.5.0.zip` 後，在「隱私權政策」貼上 [PRIVACY.md](../PRIVACY.md)，並在「支援／贊助連結（Contribution URL）」填入 `https://ko-fi.com/Z1J32BHRUX` 即可。
