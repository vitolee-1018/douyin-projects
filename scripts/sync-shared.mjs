#!/usr/bin/env node
/**
 * 将 shared/ 中的公共 API、通用组件与公共素材按需同步到各个兴趣卡工程（^\d{2}-*）。
 * 用法：
 *   node scripts/sync-shared.mjs          # 执行同步
 *   node scripts/sync-shared.mjs --check  # 仅检查是否与 shared/ 一致（CI / 提交前可用）
 */
import { readdirSync, readFileSync, writeFileSync, copyFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const sharedDir = path.join(repoRoot, 'shared');
const sharedAssetsDir = path.join(sharedDir, 'assets');
const manifestPath = path.join(sharedAssetsDir, 'manifest.json');
const checkOnly = process.argv.includes('--check');

function normalizeEol(str) {
  return str.replace(/\r\n/g, '\n');
}

function isInsideDir(baseDir, targetPath) {
  const resolvedBase = path.resolve(baseDir) + path.sep;
  const resolvedTarget = path.resolve(targetPath);
  return resolvedTarget.startsWith(resolvedBase);
}

function bannerFor(relSrc, ext) {
  if (ext === '.css' || ext === '.scss') {
    return `/* AUTO-SYNCED FROM ${relSrc} — DO NOT EDIT DIRECTLY (run \`node scripts/sync-shared.mjs\`) */\n`;
  }
  return `// AUTO-SYNCED FROM ${relSrc} — DO NOT EDIT DIRECTLY (run \`node scripts/sync-shared.mjs\`)\n`;
}

function listCardDirs() {
  return readdirSync(repoRoot)
    .filter((name) => /^\d{2}-/.test(name))
    .map((name) => ({ name, dir: path.join(repoRoot, name) }))
    .filter((item) => existsSync(item.dir) && statSync(item.dir).isDirectory());
}

const cardDirs = listCardDirs();
const cardMap = new Map(cardDirs.map((c) => [c.name, c.dir]));

let outOfSync = 0;
let syncedCodeCount = 0;
let syncedAssetCount = 0;

if (existsSync(manifestPath)) {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

  // 1. 同步公共代码文件（shared/api/*、shared/components/*）
  // 支持：
  //   manifest.code.files: [{ src: "api/dy-bridge.ts", dest: "opencard/src/shared/dy-bridge.ts" }] -> 同步到所有卡片
  //   manifest.code.targets: { "01-exposure-lab": [{ src: "...", dest: "..." }] } -> 按卡片按需同步
  const globalCodeFiles = manifest.code?.files || [];
  const perCardCodeTargets = manifest.code?.targets || {};

  for (const [cardName, cardDir] of cardMap.entries()) {
    const entries = [...globalCodeFiles, ...(perCardCodeTargets[cardName] || [])];
    for (const entry of entries) {
      const srcPath = path.resolve(sharedDir, entry.src);
      const destPath = path.resolve(cardDir, entry.dest);
      if (!isInsideDir(sharedDir, srcPath)) {
        console.error(`INVALID CODE SRC (escapes shared/): ${entry.src}`);
        process.exit(1);
      }
      if (!isInsideDir(cardDir, destPath)) {
        console.error(`INVALID CODE DEST (escapes ${cardName}/): ${entry.dest}`);
        process.exit(1);
      }
      if (!existsSync(srcPath)) {
        console.error(`MISSING SHARED CODE: ${path.relative(repoRoot, srcPath)}`);
        process.exit(1);
      }
      const ext = path.extname(srcPath).toLowerCase();
      const expected = normalizeEol(bannerFor(`shared/${entry.src}`, ext) + readFileSync(srcPath, 'utf8'));
      const current = existsSync(destPath) ? normalizeEol(readFileSync(destPath, 'utf8')) : null;
      syncedCodeCount += 1;
      if (current === expected) continue;

      if (checkOnly) {
        outOfSync += 1;
        console.error(`OUT OF SYNC CODE: ${path.relative(repoRoot, destPath)}`);
      } else {
        mkdirSync(path.dirname(destPath), { recursive: true });
        writeFileSync(destPath, expected, 'utf8');
        console.log(`SYNCED CODE: ${path.relative(repoRoot, destPath)} <- shared/${entry.src}`);
      }
    }
  }

  // 2. 按需同步公共素材（零冗余，避免无关卡片包体膨胀）
  // manifest.assets.targets: { "01-exposure-lab": [{ src: "icons/camera.png", dest: "opencard/src/assets/shared/camera.png" }] }
  const assetTargets = manifest.assets?.targets || {};
  for (const [cardName, entries] of Object.entries(assetTargets)) {
    const cardDir = cardMap.get(cardName);
    if (!cardDir) continue;
    for (const entry of entries) {
      const srcPath = path.resolve(sharedAssetsDir, entry.src);
      const destPath = path.resolve(cardDir, entry.dest);
      if (!isInsideDir(sharedAssetsDir, srcPath)) {
        console.error(`INVALID ASSET SRC (escapes shared/assets/): ${entry.src}`);
        process.exit(1);
      }
      if (!isInsideDir(cardDir, destPath)) {
        console.error(`INVALID ASSET DEST (escapes ${cardName}/): ${entry.dest}`);
        process.exit(1);
      }
      if (!existsSync(srcPath)) {
        console.error(`MISSING SHARED ASSET: ${path.relative(repoRoot, srcPath)}`);
        process.exit(1);
      }
      const expectedBuf = readFileSync(srcPath);
      const currentBuf = existsSync(destPath) ? readFileSync(destPath) : null;
      syncedAssetCount += 1;
      if (currentBuf && currentBuf.equals(expectedBuf)) continue;

      if (checkOnly) {
        outOfSync += 1;
        console.error(`OUT OF SYNC ASSET: ${path.relative(repoRoot, destPath)}`);
      } else {
        mkdirSync(path.dirname(destPath), { recursive: true });
        copyFileSync(srcPath, destPath);
        console.log(`SYNCED ASSET: ${path.relative(repoRoot, destPath)} <- shared/assets/${entry.src}`);
      }
    }
  }
  // 3. 同步并校验各卡片内 opencard/card-data/types.ts (SSOT) -> server/src/card-data/card-data.types.ts
  for (const [, cardDir] of cardMap.entries()) {
    const ocTypesPath = path.join(cardDir, 'opencard', 'card-data', 'types.ts');
    const srvTypesPath = path.join(cardDir, 'server', 'src', 'card-data', 'card-data.types.ts');
    if (!existsSync(ocTypesPath)) continue;
    const expected = normalizeEol(
      bannerFor('opencard/card-data/types.ts', '.ts') + readFileSync(ocTypesPath, 'utf8'),
    );
    const current = existsSync(srvTypesPath) ? normalizeEol(readFileSync(srvTypesPath, 'utf8')) : null;
    syncedCodeCount += 1;
    if (current === expected) continue;

    if (checkOnly) {
      outOfSync += 1;
      console.error(`OUT OF SYNC CARD-DATA TYPES: ${path.relative(repoRoot, srvTypesPath)}`);
    } else {
      mkdirSync(path.dirname(srvTypesPath), { recursive: true });
      writeFileSync(srvTypesPath, expected, 'utf8');
      console.log(`SYNCED CARD-DATA TYPES: ${path.relative(repoRoot, srvTypesPath)} <- opencard/card-data/types.ts`);
    }
  }
}

if (checkOnly) {
  if (outOfSync > 0) {
    console.error(`\n${outOfSync} file(s) out of sync. Run: node scripts/sync-shared.mjs`);
    process.exit(1);
  }
  console.log(`OK: ${cardDirs.length} card(s), ${syncedCodeCount} code file(s), ${syncedAssetCount} asset(s) in sync with shared/`);
} else {
  console.log(`Done: checked ${cardDirs.length} card(s) (${syncedCodeCount} code file(s), ${syncedAssetCount} asset(s)).`);
}
