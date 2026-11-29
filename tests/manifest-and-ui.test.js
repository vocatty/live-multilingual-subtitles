import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { getExtensionApi } from '../shared/browser-api.js';
import { MODELS, ENDPOINTS, AUDIO_CONFIG, PRICING, DEFAULT_SETTINGS, MSG } from '../shared/constants.js';

test('manifest.json 符合 Firefox MV3 與 AMO data_collection_permissions 規範', () => {
  const manifest = JSON.parse(fs.readFileSync(new URL('../manifest.json', import.meta.url), 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.ok(manifest.browser_specific_settings?.gecko?.id);
  assert.equal(manifest.browser_specific_settings?.gecko?.strict_min_version, '140.0');
  assert.deepEqual(manifest.browser_specific_settings?.gecko?.data_collection_permissions?.required, ['websiteContent']);
  assert.deepEqual(manifest.background?.scripts, ['background/index.js']);
  assert.equal(manifest.background?.type, 'module');
  assert.deepEqual(manifest.permissions, ['storage']);
  assert.ok(manifest.host_permissions.includes('https://generativelanguage.googleapis.com/*'));
  assert.ok(manifest.host_permissions.includes('https://www.youtube.com/*'));
  assert.ok(manifest.web_accessible_resources?.[0]?.resources.includes('content/pcm-worklet.js'));
  assert.ok(manifest.web_accessible_resources?.[0]?.resources.includes('content/index.js'));
  for (const size of ['16', '32', '48', '128']) {
    assert.ok(manifest.icons?.[size]?.endsWith('.png'), `缺少 ${size}px PNG 圖示`);
    assert.ok(fs.existsSync(new URL(`../${manifest.icons[size]}`, import.meta.url)));
  }
  assert.ok(fs.existsSync(new URL('../icons/icon.svg', import.meta.url)));
});

test('getExtensionApi 同時相容 Firefox browser 與 Chrome chrome 命名空間', () => {
  const fakeBrowser = { runtime: { id: 'ff' } };
  const fakeChrome = { runtime: { id: 'ch' } };
  assert.equal(getExtensionApi({ browser: fakeBrowser, chrome: fakeChrome }), fakeBrowser);
  assert.equal(getExtensionApi({ chrome: fakeChrome }), fakeChrome);
  assert.equal(getExtensionApi({}), null);
});

test('constants 鎖定規格數值', () => {
  assert.equal(MODELS.TRANSCRIBE_LIVE, 'gemini-3.5-transcribe-live');
  assert.equal(MODELS.TRANSLATE_TEXT, 'gemini-3.5-flash-lite');
  assert.equal(ENDPOINTS.API_REVISION, '2026-05-20');
  assert.equal(AUDIO_CONFIG.TARGET_SAMPLE_RATE, 16000);
  assert.equal(AUDIO_CONFIG.SAMPLES_PER_CHUNK, 1600);
  assert.equal(PRICING.TRANSCRIBE_PER_MIN_USD, 0.009);
  assert.equal(PRICING.TRANSLATE_INPUT_PER_1M_USD, 0.30);
  assert.equal(PRICING.TRANSLATE_OUTPUT_PER_1M_USD, 2.50);
  assert.equal(DEFAULT_SETTINGS.mode, 'free');
  assert.equal(DEFAULT_SETTINGS.dailyMaxMinutes, 60);
  assert.equal(DEFAULT_SETTINGS.dailyMaxRequests, 800);
  assert.equal(DEFAULT_SETTINGS.dailyMaxUsd, 0.20);
  assert.ok(MSG.QUOTA_STOPPED && MSG.PORT_NAME && MSG.KEEPALIVE);
});
