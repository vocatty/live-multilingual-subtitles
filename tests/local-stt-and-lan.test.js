import test from 'node:test';
import assert from 'node:assert/strict';
import { validateCustomEndpointUrl, isPrivateOrLocalHostname } from '../shared/network-policy.js';
import { encodePcm16ToWav, base64ToBytes, int16ToBase64 } from '../shared/pcm-vad.js';
import { createLocalSttSession } from '../background/local-stt-session.js';

test('區網與本機 URL 策略：放行 HTTPS、localhost、RFC1918 區網 IP 與 .local，拒絕公網明文 HTTP', () => {
  assert.equal(isPrivateOrLocalHostname('localhost'), true);
  assert.equal(isPrivateOrLocalHostname('127.0.0.1'), true);
  assert.equal(isPrivateOrLocalHostname('192.168.1.50'), true);
  assert.equal(isPrivateOrLocalHostname('10.0.0.8'), true);
  assert.equal(isPrivateOrLocalHostname('172.16.5.2'), true);
  assert.equal(isPrivateOrLocalHostname('172.31.255.1'), true);
  assert.equal(isPrivateOrLocalHostname('172.32.0.1'), false);
  assert.equal(isPrivateOrLocalHostname('llm-box.local'), true);
  assert.equal(isPrivateOrLocalHostname('example.com'), false);

  const lan = validateCustomEndpointUrl('http://192.168.1.50:11434/v1');
  assert.equal(lan.ok, true);
  assert.equal(lan.originPattern, 'http://192.168.1.50:11434/*');
  assert.equal(lan.isPrivateOrLocal, true);

  const httpsApi = validateCustomEndpointUrl('https://api.deepseek.com/v1');
  assert.equal(httpsApi.ok, true);
  assert.equal(httpsApi.isPrivateOrLocal, false);

  const publicHttp = validateCustomEndpointUrl('http://example.com/v1');
  assert.equal(publicHttp.ok, false);

  const badUrl = validateCustomEndpointUrl('not-a-url');
  assert.equal(badUrl.ok, false);
});

test('encodePcm16ToWav 產生合法 44-byte RIFF/WAVE 標頭與正確 PCM 資料長度', () => {
  const pcm = new Int16Array(1600).fill(1000);
  const b64 = int16ToBase64(pcm);
  const bytes = base64ToBytes(b64);
  const wav = encodePcm16ToWav(bytes, 16000);

  assert.equal(wav.byteLength, 44 + 3200);
  assert.equal(String.fromCharCode(...wav.subarray(0, 4)), 'RIFF');
  assert.equal(String.fromCharCode(...wav.subarray(8, 12)), 'WAVE');
  assert.equal(String.fromCharCode(...wav.subarray(12, 16)), 'fmt ');
  assert.equal(String.fromCharCode(...wav.subarray(36, 40)), 'data');
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  assert.equal(view.getUint32(24, true), 16000); // sample rate
  assert.equal(view.getUint32(40, true), 3200);  // data chunk size
});

test('createLocalSttSession 累積 16kHz PCM 並在 audioStreamEnd 送出 WAV 至 /audio/transcriptions', async () => {
  const finals = [];
  let capturedUrl = '';
  let capturedAuth = '';
  let capturedFormData = null;

  const session = createLocalSttSession({
    baseUrl: 'http://192.168.1.50:8000/v1',
    apiKey: '',
    model: 'Systran/faster-whisper-small',
    minSegmentMs: 300,
    maxSegmentMs: 4000,
    fetchImpl: async (url, opts) => {
      capturedUrl = url;
      capturedAuth = opts.headers?.Authorization || '';
      capturedFormData = opts.body;
      return {
        ok: true,
        status: 200,
        json: async () => ({ text: '大家好，這是區網本機語音辨識', language: 'zh' }),
      };
    },
    onFinal: (x) => finals.push(x),
    onQuotaError: () => {},
    onFatalError: () => {},
  });

  session.connect();
  assert.equal(session.isOpen(), true);

  const chunkB64 = int16ToBase64(new Int16Array(1600).fill(500));
  for (let i = 0; i < 4; i++) {
    assert.equal(session.sendAudioChunk(chunkB64), true);
  }
  session.sendAudioStreamEnd();
  await new Promise((r) => setTimeout(r, 25));

  assert.equal(capturedUrl, 'http://192.168.1.50:8000/v1/audio/transcriptions');
  assert.equal(capturedAuth, '');
  assert.ok(capturedFormData instanceof FormData);
  assert.equal(capturedFormData.get('model'), 'Systran/faster-whisper-small');
  assert.equal(capturedFormData.get('response_format'), 'verbose_json');
  assert.deepEqual(finals, [{ text: '大家好，這是區網本機語音辨識', languageCode: 'zh' }]);
  session.close();
});
