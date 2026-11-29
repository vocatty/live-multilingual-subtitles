import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  transformManifestForChrome,
  buildStorePackages,
} from '../scripts/package-extensions.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');

test('雙商店安全靜態掃描：原始碼零 innerHTML / outerHTML / eval / new Function / document.write', () => {
  const dirs = ['shared', 'background', 'content', 'popup'];
  const forbidden = /\b(innerHTML|outerHTML|eval\s*\(|new\s+Function|document\.write)\b/;
  for (const dir of dirs) {
    for (const file of fs.readdirSync(path.join(ROOT, dir))) {
      if (!file.endsWith('.js')) continue;
      const src = fs.readFileSync(path.join(ROOT, dir, file), 'utf8');
      assert.equal(forbidden.test(src), false, `違反商店安全規範於 ${dir}/${file}`);
    }
  }
});

test('跨瀏覽器隔離掃描：除 browser-api.js 與 bootstrap.js 外不裸用全域 chrome. / browser.', () => {
  const dirs = ['shared', 'background', 'content', 'popup'];
  const allowList = new Set(['shared/browser-api.js', 'content/bootstrap.js']);
  const bareApi = /(?<![.\w])(chrome|browser)\.(runtime|storage|tabs)\b/;
  for (const dir of dirs) {
    for (const file of fs.readdirSync(path.join(ROOT, dir))) {
      if (!file.endsWith('.js')) continue;
      const rel = `${dir}/${file}`;
      if (allowList.has(rel)) continue;
      const src = fs.readFileSync(path.join(ROOT, dir, file), 'utf8');
      assert.equal(bareApi.test(src), false, `請改用 shared/browser-api.js 的 extApi：${rel}`);
    }
  }
});

test('GitHub 開源與雙商店上架必備檔案皆存在', () => {
  for (const f of ['LICENSE', 'PRIVACY.md', 'README.md', '.gitignore', '.github/workflows/ci.yml']) {
    assert.ok(fs.existsSync(path.join(ROOT, f)), `缺少必要檔案: ${f}`);
  }
});

test('transformManifestForChrome 產出嚴格符合 Chrome Web Store MV3 規範之 manifest', () => {
  const ffManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
  const chromeManifest = transformManifestForChrome(ffManifest);

  assert.equal(chromeManifest.manifest_version, 3);
  assert.deepEqual(chromeManifest.background, {
    service_worker: 'background/index.js',
    type: 'module',
  });
  assert.equal(chromeManifest.browser_specific_settings, undefined);
  for (const size of ['16', '32', '48', '128']) {
    assert.ok(chromeManifest.icons[size].endsWith('.png'));
    assert.ok(chromeManifest.action.default_icon[size].endsWith('.png'));
  }
});

test('buildStorePackages 同時產出 Firefox AMO zip、Chrome Web Store zip 與 dist/chrome 解壓目錄且排除開發檔', () => {
  const outDir = path.join(ROOT, 'dist');
  const res = buildStorePackages({ rootDir: ROOT, outDir });

  assert.ok(fs.existsSync(res.firefoxZip));
  assert.ok(fs.existsSync(res.chromeZip));
  assert.ok(fs.existsSync(path.join(res.chromeUnpackedDir, 'manifest.json')));

  const unpackedChromeManifest = JSON.parse(
    fs.readFileSync(path.join(res.chromeUnpackedDir, 'manifest.json'), 'utf8'),
  );
  assert.equal(unpackedChromeManifest.background.service_worker, 'background/index.js');
  assert.equal(unpackedChromeManifest.browser_specific_settings, undefined);

  for (const entries of [res.firefoxEntries, res.chromeEntries]) {
    assert.ok(entries.includes('manifest.json'));
    assert.ok(entries.includes('background/index.js'));
    assert.ok(entries.includes('content/bootstrap.js'));
    assert.ok(entries.includes('popup/popup.html'));
    assert.ok(entries.includes('icons/icon-128.png'));
    assert.ok(entries.includes('LICENSE'));
    assert.ok(entries.includes('PRIVACY.md'));
    assert.equal(
      entries.some((e) => e.startsWith('tests/') || e.startsWith('docs/') || e.startsWith('scripts/') || e.startsWith('.git')),
      false,
    );
  }
});

test('雙商店打包包含 _locales 標準國際化語系檔', () => {
  const outDir = path.join(ROOT, 'dist');
  const res = buildStorePackages({ rootDir: ROOT, outDir });
  for (const entries of [res.firefoxEntries, res.chromeEntries]) {
    assert.ok(entries.includes('_locales/en/messages.json'));
    assert.ok(entries.includes('_locales/zh_TW/messages.json'));
    assert.ok(entries.includes('_locales/ja/messages.json'));
  }
});
