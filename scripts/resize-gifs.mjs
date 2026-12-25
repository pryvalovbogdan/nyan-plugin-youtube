/* global console, process */
// Downscale animated GIFs in assets/ in place. Cats are displayed at <=56px
// (x1.5 on hover) and ~80px popup tiles, but several sources are ~500px —
// the browser decodes every frame at full size, then scales on each repaint.
//
// Requires gifsicle on PATH (`brew install gifsicle`). Usage:
//   node scripts/resize-gifs.mjs          # resize
//   node scripts/resize-gifs.mjs --dry    # list what would change
import { execFileSync } from 'node:child_process';
import { readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Resolve from the script's location so it works from any cwd.
const ASSETS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets');
const CAT_MAX = 160;
// night-sky is stretched across the load bar at ~18px tall.
const OVERRIDES = { 'night-sky.gif': '260x48' };
const dry = process.argv.includes('--dry');

const size = file => {
  const out = execFileSync('gifsicle', ['--sinfo', file], { encoding: 'utf8' });
  const [, w, h] = out.match(/logical screen (\d+)x(\d+)/);

  return [Number(w), Number(h)];
};

// Bar theme strips (bar-<theme>-<kind>.gif) are already sized for the bar;
// they come from scripts/generate-bar-themes.py.
const isBarTheme = name => name.startsWith('bar-');

for (const name of readdirSync(ASSETS_DIR).filter(f => f.endsWith('.gif') && !isBarTheme(f))) {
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

  execFileSync('gifsicle', ['-O3', '--resize-fit', fit, file, '-o', tmp]);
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
