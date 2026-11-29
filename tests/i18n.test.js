import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SUPPORTED_UI_LANGUAGES,
  UI_MESSAGES,
  resolveUiLanguage,
  t,
} from '../shared/i18n.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');

test('resolveUiLanguage 正確依系統語言自動映射，並尊重使用者手動選擇', () => {
  assert.equal(resolveUiLanguage('auto', 'zh-TW'), 'zh-Hant');
  assert.equal(resolveUiLanguage('auto', 'zh-HK'), 'zh-Hant');
  assert.equal(resolveUiLanguage('auto', 'zh-Hant-TW'), 'zh-Hant');
  assert.equal(resolveUiLanguage('auto', 'zh-CN'), 'zh-Hans');
  assert.equal(resolveUiLanguage('auto', 'zh-SG'), 'zh-Hans');
  assert.equal(resolveUiLanguage('auto', 'ja-JP'), 'ja');
  assert.equal(resolveUiLanguage('auto', 'ko-KR'), 'ko');
  assert.equal(resolveUiLanguage('auto', 'en-US'), 'en');
  assert.equal(resolveUiLanguage('auto', 'fr-FR'), 'en'); // 不支援系統語系退回 English

  // 手動指定優先於系統語言
  assert.equal(resolveUiLanguage('ja', 'zh-TW'), 'ja');
  assert.equal(resolveUiLanguage('en', 'zh-TW'), 'en');
  assert.equal(resolveUiLanguage('zh-Hant', 'en-US'), 'zh-Hant');
});

test('所有支援 UI 語系具備完整對齊的翻譯鍵與參數插值能力', () => {
  const baseKeys = Object.keys(UI_MESSAGES['zh-Hant']).sort();
  assert.ok(baseKeys.length >= 40);

  for (const lang of SUPPORTED_UI_LANGUAGES) {
    const keys = Object.keys(UI_MESSAGES[lang] || {}).sort();
    assert.deepEqual(keys, baseKeys, `語系 ${lang} 缺少或多了翻譯鍵`);
    for (const key of baseKeys) {
      assert.ok(UI_MESSAGES[lang][key].length > 0, `語系 ${lang}.${key} 不可為空`);
    }
  }

  assert.equal(t('en', 'costEstimate', { cost: '0.123' }).includes('$0.123'), true);
  assert.equal(t('zh-Hant', 'costEstimate', { cost: '0.123' }).includes('$0.123'), true);
  assert.equal(t('ja', 'costEstimate', { cost: '0.123' }).includes('$0.123'), true);
});

test('Manifest 與 _locales 符合雙商店標準國際化結構', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  assert.equal(manifest.default_locale, 'en');
  assert.equal(manifest.name, '__MSG_extName__');
  assert.equal(manifest.description, '__MSG_extDescription__');

  for (const localeDir of ['en', 'zh_TW', 'zh_CN', 'ja', 'ko']) {
    const file = path.join(ROOT, '_locales', localeDir, 'messages.json');
    assert.ok(fs.existsSync(file), `缺少 _locales/${localeDir}/messages.json`);
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.ok(data.extName?.message);
    assert.ok(data.extName.message.length <= 45, `_locales/${localeDir} extName 超過 45 字元`);
    assert.ok(data.extShortName?.message);
    assert.ok(data.extDescription?.message);
    assert.ok(
      data.extDescription.message.length <= 132,
      `_locales/${localeDir} extDescription (${data.extDescription.message.length}) 超過 Chrome Web Store 132 字元上限`,
    );
  }
});
