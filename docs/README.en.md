# Live Subtitles for YouTube & Twitch (Firefox & Chrome)

[繁體中文](../README.md) | **English** | [日本語](./README.ja.md)

An open-source, zero-dependency, serverless **Manifest V3** browser extension for **Firefox & Chrome**. Watch foreign-language **YouTube** or **Twitch** livestreams and VODs with real-time speech recognition, automatic language detection, customizable target-language translation, and theatre/fullscreen-safe subtitles overlaid directly inside the player — with automatic Twitch ad-break pause & seamless auto-resume, protected by a strict 3-layer quota shutoff.

## Install

- **Chrome / Edge / Brave (Chrome Web Store)**: [Install from Chrome Web Store](https://chromewebstore.google.com/detail/live-multilingual-subtitl/ogpfmbmnbiddklnfeojlcgdmgipfjnig)
- **Firefox (Firefox Add-ons / AMO)**: Currently under review — link will be added once approved (meanwhile you can load it locally via [Development & Testing](#development-testing--store-packaging)).

---

## Key Features & Use Cases

- **Works on YouTube & Twitch Livestreams/VODs (No Auto-Captions Required)**: Captures audio directly from the `<video>` element via the Web Audio API (preserving normal speaker output), working even on livestreams without captions or with multilingual speakers.
- **Theatre Mode, Fullscreen & Ad-Break Auto-Resume**:
  - Losslessly follows Twitch Theatre Mode and Fullscreen containers without clearing existing subtitles or blocking chat, automatically clamping vertical height into view.
  - Automatically pauses audio capture during Twitch ads to save quota, then seamlessly rebinds the `<video>` element and resumes translation once the stream returns.
- **Center Voice Focus & Adjustable Voice Gate (Live Toggle)**: Optionally attenuate stereo game music / side-panned NPC voices with Mid/Side center extraction + 100Hz capture-branch highpass filter and tune the VAD threshold live without altering playback audio.
- **3 Instant Subtitle Modes**:
  - **Bilingual (Source + Translation)**
  - **Translation Only**
  - **Live Subtitles Only (No Translation)**: Pure real-time transcription with zero LLM translation calls or latency.
- **Customizable Target Language**: Built-in support for Traditional Chinese, Simplified Chinese, English, Japanese, Korean, Spanish, French, German, Thai, Vietnamese, plus any custom language name.
- **3 Latency & Engine Modes**:
  - **Low Latency (Default)**: 400ms fast-endpointing VAD + speculative mid-sentence draft translation + SSE streaming output (~1.0–1.8s perceived latency, works with all LLMs).
  - **Quota Saver**: 800ms endpointing, translates finalized segments only with SSE streaming.
  - **Ultra-Fast Live Translate (`gemini-3.5-live-translate-preview`)**: Single-WebSocket simultaneous interpretation (~0.8–1.3s latency, no separate LLM calls).
- **Cloud Multi-LLM + 100% Local / LAN Self-Hosted Support**:
  - **Speech Recognition (STT)**: Google Gemini Live Transcribe (Free Tier supported) or any Local / LAN / OpenAI-compatible Whisper endpoint (`/v1/audio/transcriptions`, e.g., Speaches / `faster-whisper-server`, `whisper.cpp`, LocalAI, or Groq Whisper).
  - **Text Translation (LLM)**: Google Gemini, OpenAI (ChatGPT), Anthropic (Claude), or any OpenAI-compatible endpoint (Ollama, LM Studio, vLLM, llama.cpp on `localhost` or private LAN IPs like `192.168.x.x`, plus DeepSeek, Groq, OpenRouter).
- **3-Layer Quota Protection (No Surprise Bills)**:
  1. Immediate zero-retry hard stop on HTTP `429` / `402`, quota/credit errors, or WebSocket `1008`.
  2. Local daily hard caps (mutually exclusive Free Safe Mode vs. Custom USD Budget Mode, auto-reset daily at local midnight, 80% warning, 100% shutoff).
  3. Automatic audio pause on 2s silence, video pause/mute, background tabs, video navigation, and single-tab exclusivity.
- **Auto / Manual Multi-Language UI**: Follows browser system language automatically (English, Traditional Chinese, Simplified Chinese, Japanese, Korean) or switches instantly from the top-right selector.

---

## Quick Start Guide

### Option 1: Fastest Cloud Setup (Gemini Free Tier)
1. Get an unbilled **Free Tier** Gemini API key from [Google AI Studio](https://aistudio.google.com/).
2. Open any YouTube or Twitch livestream/VOD tab and click the extension icon.
3. Keep Speech Recognition on `Google Gemini Live Transcribe`, paste your Gemini API key, and click **Test**.
4. Choose your **Subtitle Mode**, **Target Language**, and **Latency Mode** (when Translation Provider is Gemini, leave the translator key blank to reuse the key above).
5. Click **▶ Start**. Subtitles appear above the player control bar, stay visible in theatre mode and fullscreen, and can be dragged vertically by the top handle.

### Option 2: Use ChatGPT / Claude / Groq / DeepSeek for Translation
1. Set up Speech Recognition (Gemini Free Tier key or local Whisper).
2. Switch **Translation Provider** to **OpenAI (ChatGPT)**, **Anthropic (Claude)**, or **OpenAI-Compatible Endpoint**, enter the API key (and Base URL/model if custom), and click **Test LLM**.
3. Click **▶ Start**.

### Option 3: 100% Local or LAN Offline Setup (Zero Cloud, Zero Cost)
1. Run OpenAI-compatible services locally or on another machine in your LAN (e.g., `faster-whisper-server` at `http://192.168.1.50:8000/v1` and Ollama at `http://192.168.1.50:11434/v1`; set `OLLAMA_ORIGINS=*` if Ollama returns HTTP 403).
2. Switch **Speech Recognition Engine** to **Local / LAN / OpenAI-Compatible Whisper**, enter the Base URL & model (leave API key blank), and click **Test STT** (approve the single-host runtime permission prompt).
3. Switch **Translation Provider** to **OpenAI-Compatible Endpoint**, enter your local/LAN LLM Base URL & model (leave API key blank), and click **Test LLM**.
4. Click **▶ Start**.

---

## Development, Testing & Store Packaging

```bash
# Run all unit tests and store compliance static scans (Node.js 20+, zero npm dependencies)
npm test

# Build clean packages for Firefox AMO and Chrome Web Store into dist/
npm run package
```

- **Load in Firefox**: Open `about:debugging#/runtime/this-firefox` → *Load Temporary Add-on* → select `manifest.json`.
- **Load in Chrome / Edge**: Run `npm run package` → open `chrome://extensions/` → enable *Developer mode* → *Load unpacked* → select `dist/chrome`.
- **Store Listing Copy & Privacy Policy**: See [STORE_LISTING.md](./STORE_LISTING.md) and [PRIVACY.md](../PRIVACY.md).

---

## Support This Project (Donate)

This extension is 100% free and open source with no paywalled features. If you find it helpful, voluntary support is greatly appreciated:
- **Taiwan (ECPay)**: [https://p.ecpay.com.tw/DAD8CD5](https://p.ecpay.com.tw/DAD8CD5)
- **International / Outside Taiwan (Ko-fi)**: [https://ko-fi.com/Z1J32BHRUX](https://ko-fi.com/Z1J32BHRUX)
  *(Note: Due to regional PayPal transfer rules, supporters in Taiwan can use ECPay while international supporters outside Taiwan can use Ko-fi.)*

---

## License

Released under the [MIT License](../LICENSE).
