/* global console, process */
// Downscale animated GIFs in assets/ in place. Cats are displayed at <=56px
// (x1.5 on hover) and ~80px popup tiles, but several sources are ~500px —
// the browser decodes every frame at full size, then scales on each repaint.
//
// Requires gifsicle (`brew install gifsicle`). Usage:
//   node scripts/resize-gifs.mjs          # resize
//   node scripts/resize-gifs.mjs --dry    # list what would change
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Resolve from the script's location so it works from any cwd.
const ASSETS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const CAT_MAX = 160;
// night-sky is stretched across the load bar at ~18px tall.
const OVERRIDES = { 'night-sky.gif': '260x48' };
const dry = process.argv.includes('--dry');

// Run gifsicle from a fixed install location rather than whatever PATH resolves.
const GIFSICLE_PATHS = ['/opt/homebrew/bin/gifsicle', '/usr/local/bin/gifsicle', '/usr/bin/gifsicle'];
const GIFSICLE = GIFSICLE_PATHS.find(p => existsSync(p));

if (!GIFSICLE) {
  console.error(`gifsicle not found in ${GIFSICLE_PATHS.join(', ')} (brew install gifsicle)`);
  process.exit(1);
}

const size = file => {
  const out = execFileSync(GIFSICLE, ['--sinfo', file], { encoding: 'utf8' });
  const [, w, h] = out.match(/logical screen (\d+)x(\d+)/);

  return [Number(w), Number(h)];
};

for (const name of readdirSync(ASSETS_DIR).filter(f => f.endsWith('.gif'))) {
  const file = join(ASSETS_DIR, name);
  const fit = OVERRIDES[name] || `${CAT_MAX}x${CAT_MAX}`;
  const [maxW, maxH] = fit.split('x').map(Number);
  const [w, h] = size(file);

  if (w <= maxW && h <= maxH) continue;

  const before = statSync(file).size;

  if (dry) {
    console.log(`${name}: ${w}x${h} -> fit ${fit}`);
    continue;
  }

  const tmp = `${file}.tmp`;

  execFileSync(GIFSICLE, ['-O3', '--resize-fit', fit, file, '-o', tmp]);
  const after = statSync(tmp).size;
  const [nw, nh] = size(tmp);

  // Resampling adds colours and can defeat frame-diff compression, so some GIFs
  // grow. Fewer pixels to decode still helps, but never ship a bigger file.
  if (after > before) {
    rmSync(tmp);
    console.log(`${name}: ${w}x${h} -> ${nw}x${nh} would grow ${before} -> ${after} bytes, kept original`);
    continue;
  }

  renameSync(tmp, file);
  console.log(`${name}: ${w}x${h} -> ${nw}x${nh}, ${before} -> ${after} bytes`);
}
