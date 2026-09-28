/* global __dirname */
// Run from frontend: node scripts/optimize-prayer-assets.cjs [--write]
// Uses image utilities already installed with Expo; no download or added dependency.
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const expoRequire = createRequire(require.resolve('@expo/image-utils'));
const Jimp = expoRequire('jimp-compact');
const { PNG } = require('pngjs');

const directory = path.resolve(__dirname, '../assets/images/prayer-cards');
const maxWidth = 448; // Four physical pixels per dp at the 112 dp maximum card width.
const names = ['subuh', 'zuhur', 'asar', 'magrib', 'isya'];
const write = process.argv.includes('--write');

async function main() {
  const prepared = [];
  for (const name of names.flatMap(name => [`${name}-card.png`, `${name}.png`])) {
    const filename = path.join(directory, name);
    const original = await fs.readFile(filename);
    const source = PNG.sync.read(original);
    let pixels = source;
    if (source.width > maxWidth) {
      const image = await Jimp.read(original);
      image.resize(maxWidth, Math.round(source.height * maxWidth / source.width), Jimp.RESIZE_BICUBIC);
      pixels = image.bitmap;
    }
    const encoded = PNG.sync.write(pixels, {
      colorType: 6, inputColorType: 6, bitDepth: 8,
      deflateLevel: 9, deflateStrategy: 3, filterType: -1,
    });
    // PNG encoding must preserve every resized RGBA pixel, including partial transparency.
    const decoded = PNG.sync.read(encoded);
    assert.equal(decoded.width, pixels.width);
    assert.equal(decoded.height, pixels.height);
    assert.ok(decoded.data.equals(pixels.data), `Pixel mismatch: ${name}`);
    const smaller = encoded.length < original.length;
    const optimized = smaller ? encoded : original;
    prepared.push({ name, filename, original, optimized });
    console.log(`${name}: ${source.width}x${source.height} -> ${smaller ? decoded.width : source.width}x${smaller ? decoded.height : source.height}; ${original.length} -> ${optimized.length} bytes`);
  }

  const changed = prepared.filter(item => item.optimized !== item.original);
  if (write && changed.length) {
    const backup = await fs.mkdtemp(path.join(os.tmpdir(), 'azam-prayer-png-backup-'));
    // Finish all backups before replacing any asset.
    for (const item of changed) await fs.writeFile(path.join(backup, item.name), item.original, { flag: 'wx' });
    console.log(`Original backup: ${backup}`);
    for (const item of changed) await fs.writeFile(item.filename, item.optimized);
  }
  const before = prepared.reduce((sum, item) => sum + item.original.length, 0);
  const after = prepared.reduce((sum, item) => sum + item.optimized.length, 0);
  console.log(`${write ? 'Saved' : 'Dry run'}: ${before} -> ${after} bytes (${((1 - after / before) * 100).toFixed(1)}% reduction); ${changed.length} files changed`);
}

main().catch(error => { console.error(error); process.exitCode = 1; });
