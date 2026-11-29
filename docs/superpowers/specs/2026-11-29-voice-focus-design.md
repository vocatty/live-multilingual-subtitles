# 方案 A：中置人聲增強與可調人聲門檻（簡短設計）

- **意圖**：降低實況中偏側向 3D 遊戲 NPC 語音、立體聲配樂、爆炸低頻與低音量背景對話誤觸發語音辨識。
- **採用方案**：零依賴純前端 Web Audio + Mid/Side 中置人聲提取 + 擷取支路 100Hz 高通濾波 + 可調 VAD RMS 門檻（`0.004`–`0.060`，預設 `0.008`），並支援直播中即時調整套用（不中斷 WebSocket，不動接回喇叭的原音輸出）。
- **為何排除其他方案**：不引入數百 MB 本機聲紋分離模型以維持零外部套件與雙商店審核相容性。
- **核心介面**：
  - `shared/constants.js`：`DEFAULT_SETTINGS` 新增 `voiceFocusMode: false`、`vadRmsThreshold: 0.008`；`AUDIO_CONFIG` 新增 `MIN_RMS_THRESHOLD: 0.004`、`MAX_RMS_THRESHOLD: 0.06`、`CENTER_VOICE_STRENGTH: 2.0`、`HIGHPASS_HZ: 100`。
  - `shared/pcm-vad.js`：新增 `extractCenterVoice(left, right, { enabled, strength })` 與 `createHybridVad()` 的 `setRmsThreshold(threshold)`。
  - `content/pcm-worklet.js`：改為雙聲道輸入並回傳 `{ left, right }`（單聲道時 `right: null`），同時向下相容舊單聲道 `Float32Array` payload。
  - `content/audio-capture.js`：支援雙聲道 `ScriptProcessorNode(4096, 2, 1)`、`voiceFocusMode` 開啟時於擷取支路串接 `BiquadFilterNode` (`highpass` @ `100Hz`)、新增 `updateAudioFilter({ voiceFocusMode, vadRmsThreshold })` 即時生效。
  - `background/index.js` / `content/index.js` / `popup/*` / `shared/i18n.js`：透過 `START_SESSION` 與 `APPEARANCE_UPDATE` 同步 `audioFilter`，於 Popup 新增核取方塊與滑桿並補齊 5 語系。
