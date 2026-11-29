import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { buildContentBundle } from './build-content-bundle.mjs';

const INCLUDE_DIRS = ['_locales', 'icons', 'shared', 'background', 'content', 'popup'];
const EXCLUDE_RUNTIME_FILES = new Set([
  'content/bootstrap.js',
  'content/audio-capture.js',
  'content/subtitle-overlay.js',
  'content/player-guard.js',
  'content/index.js',
]);
const INCLUDE_ROOT_FILES = ['LICENSE', 'PRIVACY.md'];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function createZipBuffer(files) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { name, content } of files) {
    const nameBuf = Buffer.from(name, 'utf8');
    const uncompressed = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    const compressed = zlib.deflateRawSync(uncompressed);
    const crc = crc32(uncompressed);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 flag
    localHeader.writeUInt16LE(8, 8); // deflate
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(uncompressed.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(8, 10); // deflate
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(uncompressed.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function collectDirFiles(absDir, relPrefix, files) {
  for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
    const absPath = path.join(absDir, entry.name);
    const relPath = `${relPrefix}/${entry.name}`;
    if (entry.isDirectory()) {
      collectDirFiles(absPath, relPath, files);
    } else if (entry.isFile()) {
      if (EXCLUDE_RUNTIME_FILES.has(relPath)) continue;
      files.push({
        name: relPath,
        content: fs.readFileSync(absPath),
      });
    }
  }
}

function collectRuntimeFiles(rootDir) {
  const files = [];

  for (const dir of INCLUDE_DIRS) {
    const absDir = path.join(rootDir, dir);
    if (!fs.existsSync(absDir)) continue;
    collectDirFiles(absDir, dir, files);
  }

  for (const rootFile of INCLUDE_ROOT_FILES) {
    const absFile = path.join(rootDir, rootFile);
    if (fs.existsSync(absFile)) {
      files.push({
        name: rootFile,
        content: fs.readFileSync(absFile),
      });
    }
  }

  return files;
}

export function transformManifestForChrome(firefoxManifest) {
  const chromeManifest = structuredClone(firefoxManifest);
  delete chromeManifest.browser_specific_settings;
  chromeManifest.background = {
    service_worker: 'background/index.js',
    type: 'module',
  };
  return chromeManifest;
}

export function buildStorePackages({ rootDir, outDir }) {
  buildContentBundle(rootDir);
  const ffManifestPath = path.join(rootDir, 'manifest.json');
  const ffManifest = JSON.parse(fs.readFileSync(ffManifestPath, 'utf8'));
  const chromeManifest = transformManifestForChrome(ffManifest);
  const version = ffManifest.version || '1.0.0';

  const baseFiles = collectRuntimeFiles(rootDir);
  const firefoxFiles = [
    { name: 'manifest.json', content: Buffer.from(`${JSON.stringify(ffManifest, null, 2)}\n`, 'utf8') },
    ...baseFiles,
  ];
  const chromeFiles = [
    { name: 'manifest.json', content: Buffer.from(`${JSON.stringify(chromeManifest, null, 2)}\n`, 'utf8') },
    ...baseFiles,
  ];

  fs.mkdirSync(outDir, { recursive: true });
  const firefoxZip = path.join(outDir, `live-bilingual-subtitles-firefox-v${version}.zip`);
  const chromeZip = path.join(outDir, `live-bilingual-subtitles-chrome-v${version}.zip`);
  const chromeUnpackedDir = path.join(outDir, 'chrome');

  fs.writeFileSync(firefoxZip, createZipBuffer(firefoxFiles));
  fs.writeFileSync(chromeZip, createZipBuffer(chromeFiles));

  fs.rmSync(chromeUnpackedDir, { recursive: true, force: true });
  for (const { name, content } of chromeFiles) {
    const dest = path.join(chromeUnpackedDir, name);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, content);
  }

  return {
    firefoxZip,
    chromeZip,
    chromeUnpackedDir,
    firefoxEntries: firefoxFiles.map((f) => f.name),
    chromeEntries: chromeFiles.map((f) => f.name),
  };
}

const isDirectRun = process.argv[1]
  && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));

if (isDirectRun) {
  const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
  const outDir = path.join(rootDir, 'dist');
  const result = buildStorePackages({ rootDir, outDir });
  console.log('Packaged Firefox AMO:', result.firefoxZip);
  console.log('Packaged Chrome Web Store:', result.chromeZip);
  console.log('Unpacked Chrome dev folder:', result.chromeUnpackedDir);
}
