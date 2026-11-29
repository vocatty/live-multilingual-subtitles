import fs from 'node:fs';
import path from 'node:path';

const CONTENT_MODULE_ORDER = [
  'shared/browser-api.js',
  'shared/constants.js',
  'shared/i18n.js',
  'shared/pcm-vad.js',
  'shared/site-adapter.js',
  'content/audio-capture.js',
  'content/subtitle-overlay.js',
  'content/player-guard.js',
  'content/index.js',
];

function stripModuleSyntax(source) {
  return source
    // 移除多行或單行靜態 import 敘述
    .replace(/^import\s+[\s\S]*?from\s+['"][^'"]+['"];\s*$/gm, '')
    // 移除 export 關鍵字但保留原始宣告（未壓縮、未混淆，維持 AMO 審核可讀性）
    .replace(/^export\s+(?=(?:async\s+)?(?:function|const|let|var|class)\b)/gm, '');
}

export function buildContentBundle(rootDir) {
  const sections = [
    '// Auto-generated unminified classic content script bundle for Firefox AMO & Chrome Web Store.',
    '// Source modules: ' + CONTENT_MODULE_ORDER.join(', '),
    '(function () {',
    "  'use strict';",
    '',
  ];

  for (const relPath of CONTENT_MODULE_ORDER) {
    const absPath = path.join(rootDir, relPath);
    const raw = fs.readFileSync(absPath, 'utf8');
    const body = stripModuleSyntax(raw).trim();
    sections.push(`  // ===== ${relPath} =====`);
    sections.push(body);
    sections.push('');
  }

  sections.push('})();');
  sections.push('');

  const output = sections.join('\n');
  const outPath = path.join(rootDir, 'content', 'content-bundle.js');
  fs.writeFileSync(outPath, output, 'utf8');
  return outPath;
}

const isDirectRun = process.argv[1]
  && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));

if (isDirectRun) {
  const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
  const outPath = buildContentBundle(rootDir);
  console.log('Built unminified content bundle:', outPath);
}
