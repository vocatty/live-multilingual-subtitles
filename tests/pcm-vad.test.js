import test from 'node:test';
import assert from 'node:assert/strict';
import {
  downsampleToInt16,
  int16ToBase64,
  computeRms,
  extractCenterVoice,
  createChunker,
  createRingBuffer,
  createHybridVad,
} from '../shared/pcm-vad.js';

test('48kHz 降採樣為 16kHz Int16 並正確進行 Base64 編碼', () => {
  const input = new Float32Array(4800).fill(0.5);
  const pcm = downsampleToInt16(input, 48000, 16000);
  assert.equal(pcm.length, 1600);
  assert.ok(pcm[0] > 16000 && pcm[0] < 17000);
  const b64 = int16ToBase64(pcm);
  assert.equal(Buffer.from(b64, 'base64').byteLength, 3200);
});

test('downsampleToInt16 正確限制超出 [-1, 1] 的極值避免溢位', () => {
  const input = new Float32Array([2.5, -2.5]);
  const pcm = downsampleToInt16(input, 16000, 16000);
  assert.equal(pcm[0], 32767);
  assert.equal(pcm[1], -32768);
});

test('Chunker 固定切出 1600 samples (100ms) 區塊並支援 flush 與 reset', () => {
  const chunker = createChunker(1600);
  assert.equal(chunker.push(new Int16Array(1000)).length, 0);
  const out = chunker.push(new Int16Array(2300));
  assert.equal(out.length, 2);
  assert.equal(out[0].length, 1600);
  assert.equal(out[1].length, 1600);
  const tail = chunker.flush();
  assert.equal(tail.length, 100);
  assert.equal(chunker.flush(), null);
  chunker.push(new Int16Array(50));
  chunker.reset();
  assert.equal(chunker.flush(), null);
});

test('RingBuffer 最多保留 20 個 100ms 區塊 (2 秒) 並在 drain 後清空', () => {
  const rb = createRingBuffer(20);
  for (let i = 0; i < 25; i++) rb.push(`c${i}`);
  assert.equal(rb.size(), 20);
  const drained = rb.drain();
  assert.equal(drained.length, 20);
  assert.equal(drained[0], 'c5');
  assert.equal(drained[19], 'c24');
  assert.equal(rb.size(), 0);
});

test('Hybrid VAD：800ms 靜音觸發一次 audioStreamEnd，2000ms 暫停送音，人聲復甦立即恢復', () => {
  const vad = createHybridVad({ rmsThreshold: 0.01, chunkMs: 100, silenceEndMs: 800, silencePauseMs: 2000 });
  assert.deepEqual(vad.process(0.05), { sendAudio: true, sendStreamEnd: false, paused: false });
  for (let i = 0; i < 7; i++) {
    const r = vad.process(0.001);
    assert.equal(r.sendAudio, true);
    assert.equal(r.sendStreamEnd, false);
  }
  const at800 = vad.process(0.001);
  assert.equal(at800.sendStreamEnd, true);
  assert.equal(at800.paused, false);
  for (let i = 0; i < 11; i++) {
    const r = vad.process(0.001);
    assert.equal(r.sendStreamEnd, false);
    assert.equal(r.paused, false);
  }
  const at2000 = vad.process(0.001);
  assert.equal(at2000.sendAudio, false);
  assert.equal(at2000.paused, true);
  assert.deepEqual(vad.process(0.04), { sendAudio: true, sendStreamEnd: false, paused: false });
});

test('computeRms 正確計算均方根音量', () => {
  assert.equal(computeRms(new Float32Array([0, 0, 0, 0])), 0);
  assert.ok(Math.abs(computeRms(new Float32Array([0.5, -0.5, 0.5, -0.5])) - 0.5) < 1e-6);
});

test('有狀態重採樣器：連續輸入 375 個 128-sample 區塊 (48kHz = 1秒) 精準產出 16000 樣本零遺失', async () => {
  const { createResampler } = await import('../shared/pcm-vad.js');
  const resampler = createResampler(48000, 16000);
  let totalOut = 0;
  for (let i = 0; i < 375; i++) {
    const out = resampler.push(new Float32Array(128).fill(0.25));
    totalOut += out.length;
  }
  assert.equal(totalOut, 16000);

  // 44.1kHz 連續 128-sample 區塊 (44100 samples ≈ 344.53 塊 -> 345 塊 = 44160 samples -> 應得約 16021 samples)
  const r441 = createResampler(44100, 16000);
  let out441 = 0;
  for (let i = 0; i < 345; i++) {
    out441 += r441.push(new Float32Array(128).fill(0.1)).length;
  }
  assert.ok(Math.abs(out441 - Math.floor(44160 * 16000 / 44100)) <= 2, `44.1kHz 輸出應無漂移，實際 ${out441}`);
});

test('extractCenterVoice 保留正中置人聲、大幅衰減偏側立體聲與反相背景音，並相容單聲道輸入', () => {
  const N = 256;
  const centerL = new Float32Array(N).fill(0.4);
  const centerR = new Float32Array(N).fill(0.4);
  const keptCenter = extractCenterVoice(centerL, centerR, { enabled: true });
  assert.ok(Math.abs(computeRms(keptCenter) - 0.4) < 1e-4, '正中置主播麥克風應幾乎 100% 保留');

  // 偏左 3D 遊戲語音（L=0.4, R=0）在開啟中置強化時應顯著衰減
  const pannedL = new Float32Array(N).fill(0.4);
  const pannedR = new Float32Array(N).fill(0);
  const offPanned = extractCenterVoice(pannedL, pannedR, { enabled: false });
  const onPanned = extractCenterVoice(pannedL, pannedR, { enabled: true });
  assert.ok(Math.abs(computeRms(offPanned) - 0.2) < 1e-4);
  assert.ok(computeRms(onPanned) < 0.08, `偏側立體聲應大幅衰減，實際 ${computeRms(onPanned)}`);

  // 反相立體聲殘響（L=0.4, R=-0.4）應完全消除
  const antiL = new Float32Array(N).fill(0.4);
  const antiR = new Float32Array(N).fill(-0.4);
  const outAnti = extractCenterVoice(antiL, antiR, { enabled: true });
  assert.equal(computeRms(outAnti), 0);

  // 單聲道輸入直接原樣回傳
  const monoOut = extractCenterVoice(centerL, null, { enabled: true });
  assert.equal(monoOut, centerL);
});

test('Hybrid VAD 支援執行期動態調整 rmsThreshold 並夾限合法範圍', () => {
  const vad = createHybridVad({ rmsThreshold: 0.008, chunkMs: 100, silenceEndMs: 400, silencePauseMs: 800 });
  assert.equal(vad.process(0.02).sendAudio, true);

  // 調高門檻至 0.03 後，0.02 應被視為低音量遊戲背景音並在 800ms 後暫停送音
  vad.setRmsThreshold(0.03);
  let lastRes = null;
  for (let i = 0; i < 8; i++) {
    lastRes = vad.process(0.02);
  }
  assert.equal(lastRes.paused, true);
  assert.equal(lastRes.sendAudio, false);

  // 高於門檻的主播人聲（0.04）立即喚醒恢復
  const awake = vad.process(0.04);
  assert.equal(awake.paused, false);
  assert.equal(awake.sendAudio, true);

  // 極端值自動夾限至 [0.004, 0.06]
  vad.setRmsThreshold(99);
  assert.equal(vad.getRmsThreshold(), 0.06);
  vad.setRmsThreshold(-1);
  assert.equal(vad.getRmsThreshold(), 0.004);
});
