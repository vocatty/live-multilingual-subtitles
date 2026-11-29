# YouTube・Twitch ライブ多言語翻訳字幕（Firefox & Chrome 対応）

[繁體中文](../README.md) | [English](./README.en.md) | **日本語**

外部ライブラリ不使用・難読化なし・開発者サーバー不要のオープンソース **Firefox & Chrome（Manifest V3）** 拡張機能です。海外の **YouTube** や **Twitch** ライブ配信・アーカイブ（VOD）を視聴しながら、動画音声から**話者の言語を自動検出**し、指定した言語へリアルタイム翻訳してプレーヤー内に字幕を重ねて表示します（**シアターモード・フルスクリーン追従、Twitch 広告再生中の一時停止＆終了後自動再開**対応）。意図しない課金を防ぐ**3重の自動停止保護**も標準搭載しています。

## インストール（ブラウザストア）

- **Chrome / Edge / Brave（Chrome ウェブストア）**：[Chrome ウェブストアからインストール](https://chromewebstore.google.com/detail/live-multilingual-subtitl/ogpfmbmnbiddklnfeojlcgdmgipfjnig)
- **Firefox（Firefox Add-ons / AMO）**：現在審査中（承認後にストアリンクを追加します。ローカルでの検証手順は下の[開発・テスト](#開発テストストア向けパッケージ生成)をご参照ください）

---

## 主な用途と特徴

- **YouTube・Twitch ライブ／VOD 対応（自動字幕不要）**：Web Audio API で `<video>` の音声を直接分岐取得（元のスピーカー音声はそのまま再生）するため、自動字幕が無効なライブ配信や複数言語が混ざる配信でも動作します。
- **シアターモード・フルスクリーン追従＆広告後の自動再開**：
  - Twitch のシアターモードやフルスクリーンへ切り替えても既存字幕を消さずにプレーヤー内へ追従し、チャット欄を妨げず表示位置を自動調整します。
  - Twitch 広告再生中は自動で送信を一時停止して枠を節約し、広告終了後（`<video>` 切替含む）に自動で再接続・翻訳を再開します。
- **センター音声強調＆音声検出しきい値調整（即時反映）**：Mid/Side 処理＋取得経路の 100Hz ハイパスフィルタによりステレオのゲームBGMや横方向の NPC 音声を抑え、再生音声を変えずに配信者の声を拾いやすく調整できます。
- **3つの字幕表示モード（リアルタイム切替）**：
  - **二言語字幕（原文＋訳文）**
  - **翻訳字幕のみ表示**
  - **原文リアルタイム字幕のみ（翻訳なし）**：翻訳用 LLM を一切呼び出さないため、翻訳コスト・翻訳遅延ゼロで文字起こし字幕を表示できます。
- **翻訳先言語を自由に指定**：日本語、繁体字中国語、簡体字中国語、英語、韓国語、スペイン語、フランス語、ドイツ語、タイ語、ベトナム語に加え、任意のカスタム言語名にも対応。
- **3つの遅延・翻訳エンジンモード**：
  - **低遅延モード（既定）**：400ms 高速区切り VAD ＋ 発話途中の先行プレビュー翻訳 ＋ SSE ストリーミング出力（体感約 1.0〜1.8 秒、全モデル対応）。
  - **節約標準モード**：800ms 区切り・確定文のみ SSE ストリーミング翻訳でリクエスト回数を節約。
  - **超高速同時通訳（`gemini-3.5-live-translate-preview`）**：単一 WebSocket で聞きながら同時翻訳（体感約 0.8〜1.3 秒、追加テキスト LLM 不要）。
- **主要クラウド LLM ＋ 100% ローカル／LAN 完結に対応**：
  - **音声認識（STT）**：Google Gemini Live Transcribe（無料枠あり）またはローカル／LAN／OpenAI互換 Whisper（`/v1/audio/transcriptions`：Speaches・`faster-whisper-server`・`whisper.cpp`・LocalAI・Groq Whisper）。
  - **テキスト翻訳（LLM）**：Google Gemini、OpenAI (ChatGPT)、Anthropic (Claude)、および OpenAI 互換エンドポイント（`localhost` や LAN 内プライベート IP `192.168.x.x` の Ollama・LM Studio・vLLM・llama.cpp、または DeepSeek・Groq・OpenRouter）。
- **課金トラブルを防ぐ3重保護**：
  1. HTTP `429` / `402`・上限超過・WebSocket `1008` を検知したら即座に切断し**リトライせず停止**。
  2. ローカル日次上限（無料安全モード／カスタム予算モード切替、日付変更で自動リセット、80% 警告・100% 自動停止）。
  3. 無音2秒で送信一時停止、一時停止／ミュート／バックグラウンドタブ切替で自動停止、動画遷移で自動終了、複数タブ同時実行を防止。
- **多言語 UI**：システム言語を自動検出（日本語・繁體中文・简体中文・English・한국어）し、右上の切替メニューからいつでも即時変更可能。

---

## 詳しい使い方

### パターン 1：最短クラウド構成（Gemini 無料枠）
1. [Google AI Studio](https://aistudio.google.com/) で課金未設定の無料枠（Free Tier）Gemini API キーを作成します。
2. 任意の YouTube または Twitch ライブ配信／動画を開き、ツールバーの本拡張アイコンをクリックします。
3. 「① 音声認識エンジン」は `Google Gemini Live Transcribe` のまま API キーを貼り付け、「**テスト**」を押します。
4. 「字幕モード」「翻訳先の言語」「遅延モード」を選択します（翻訳プロバイダーが Gemini の場合、翻訳キーは空欄で上のキーを共用できます）。
5. 「**▶ 開始**」を押すとプレーヤー上に字幕が表示されます（上部のバーを上下にドラッグして高さ調整可能・シアターモード＆フルスクリーン追従）。

### パターン 2：ChatGPT / Claude / Groq / DeepSeek で翻訳
1. 音声認識エンジンを設定します（Gemini 無料枠キー、またはローカル Whisper）。
2. 「② テキスト翻訳プロバイダー」で **OpenAI (ChatGPT)**、**Anthropic (Claude)**、または **OpenAI互換カスタム** を選び、キー（必要に応じて Base URL・モデル名）を入力して「**翻訳テスト**」を実行します。
3. 「**▶ 開始**」を押します。

### パターン 3：100% ローカルまたは LAN 内サーバー完結（完全無料・クラウド送信なし）
1. 自PCまたは LAN 内別マシンで OpenAI 互換サーバーを起動します（例：`faster-whisper-server` を `http://192.168.1.50:8000/v1`、Ollama を `http://192.168.1.50:11434/v1`；Ollama が 403 を返す場合は `OLLAMA_ORIGINS=*` を設定）。
2. 「① 音声認識エンジン」を **ローカル／LAN／Whisper互換** に切り替え、Base URL・モデル名を入力（API キー空欄）して「**音声テスト**」を押し、表示される単一ホスト接続権限を許可します。
3. 「② テキスト翻訳プロバイダー」を **OpenAI互換カスタム** に切り替え、ローカル／LAN の LLM の Base URL・モデル名を入力（API キー空欄）して「**翻訳テスト**」を押します。
4. 「**▶ 開始**」を押すと、すべての処理がローカル／LAN 内で完結します（推定費用は自動で `$0` 計上）。

---

## 開発・テスト・ストア向けパッケージ生成

```bash
# 全自動テストとストア規約の静的チェックを実行（Node.js 20+、npm 外部依存ゼロ）
npm test

# Firefox AMO および Chrome Web Store 提出用 .zip を dist/ に生成
npm run package
```

- **Firefox でのローカル検証**：`about:debugging#/runtime/this-firefox` を開き、「一時的なアドオンを読み込む」から `manifest.json` を選択。
- **Chrome / Edge でのローカル検証**：`npm run package` を実行 → `chrome://extensions/` → デベロッパーモードを有効化 →「パッケージ化されていない拡張機能を読み込む」から `dist/chrome` を選択。
- **ストア提出用テキスト＆審査ガイド**：[STORE_LISTING.md](./STORE_LISTING.md) と [PRIVACY.md](../PRIVACY.md) を参照してください。

---

## 開発を支援する（Donate）

本拡張機能は完全無料・オープンソースであり、有料ロック機能はありません。役に立ったと感じていただけましたら、任意の応援・ご支援をいただけますと励みになります：
- **台湾国内向け（ECPay）**：[https://p.ecpay.com.tw/DAD8CD5](https://p.ecpay.com.tw/DAD8CD5)
- **台湾以外の方向け（Ko-fi）**：[https://ko-fi.com/Z1J32BHRUX](https://ko-fi.com/Z1J32BHRUX)
  *(※ PayPal の地域仕様により、台湾国内からは ECPay、台湾以外の地域からは Ko-fi をご利用いただけます。)*

---

## ライセンス

[MIT License](../LICENSE) の下で公開されています。
