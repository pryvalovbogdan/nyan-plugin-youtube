import { BAR_KINDS, STORAGE_KEYS } from '../consts.js';

// Starting colours for each bar's gradient picker.
export const DEFAULT_GRADIENT = {
  played: ['#ff3cac', '#2b86c5'],
  loaded: ['#1a1a40', '#4b4b8f'],
};

const GRADIENT_WIDTH = 256;
const GRADIENT_HEIGHT = 16;
const FALLBACK_COLOR = '#ffffff';

/**
 * @param {string} value - `#rgb` or `#rrggbb`
 * @param {string} fallback - returned when value is not a hex colour
 * @returns {string} lowercase `#rrggbb`
 */
export function normalizeHex(value, fallback) {
  if (typeof value !== 'string') return fallback;

  const hex = value.trim().toLowerCase();

  if (/^#[0-9a-f]{6}$/.test(hex)) return hex;

  if (/^#[0-9a-f]{3}$/.test(hex)) return `#${[...hex.slice(1)].map(c => c + c).join('')}`;

  return fallback;
}

/**
 * @param {string[]} colors - start and end colour
 * @returns {{offset: number, color: string}[]} exactly two stops
 */
export function gradientStops(colors = []) {
  return [0, 1].map(offset => ({ offset, color: normalizeHex(colors[offset], FALLBACK_COLOR) }));
}

/**
 * Render a left-to-right gradient to a PNG data URL, so the content script can
 * treat it exactly like an uploaded bar image.
 *
 * @param {string[]} colors
 * @param {() => HTMLCanvasElement} createCanvas
 * @returns {string}
 */
export function renderGradientDataUrl(colors, createCanvas = () => document.createElement('canvas')) {
  const canvas = createCanvas();

  canvas.width = GRADIENT_WIDTH;
  canvas.height = GRADIENT_HEIGHT;

  const ctx = canvas.getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, GRADIENT_WIDTH, 0);

  gradientStops(colors).forEach(({ offset, color }) => gradient.addColorStop(offset, color));
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, GRADIENT_WIDTH, GRADIENT_HEIGHT);

  return canvas.toDataURL('image/png');
}

/** @returns {Promise<{played: string|null, loaded: string|null}>} */
export async function loadCustomBars() {
  const result = await chrome.storage.local.get([STORAGE_KEYS.CUSTOM_BARS]);
  const bars = result[STORAGE_KEYS.CUSTOM_BARS] || {};

  return { played: bars.played || null, loaded: bars.loaded || null };
}

// Storage writes are read-modify-write; chain them so two quick saves (e.g. an
// upload finishing while Reset is pending) can't overwrite each other.
let writeQueue = Promise.resolve();

const enqueue = task => {
  const run = writeQueue.then(task);

  writeQueue = run.catch(() => {});

  return run;
};

const assertKind = kind => {
  if (!BAR_KINDS.includes(kind)) throw new Error(`Unknown bar kind: ${kind}`);
};

/**
 * Store one bar's image (null = back to default), keeping the other bar.
 *
 * @param {'played'|'loaded'} kind
 * @param {string|null} dataUrl
 */
export async function saveCustomBar(kind, dataUrl) {
  assertKind(kind);

  return enqueue(async () => {
    const bars = await loadCustomBars();

    bars[kind] = dataUrl || null;
    await chrome.storage.local.set({ [STORAGE_KEYS.CUSTOM_BARS]: bars });
  });
}

/**
 * Replace both bars in one write (used by theme presets).
 *
 * @param {{played: string|null, loaded: string|null}} bars
 */
export async function saveCustomBars(bars) {
  return enqueue(() =>
    chrome.storage.local.set({
      [STORAGE_KEYS.CUSTOM_BARS]: Object.fromEntries(BAR_KINDS.map(kind => [kind, bars?.[kind] || null])),
    }),
  );
}

/** @returns {Promise<{played: string[], loaded: string[]}>} last applied gradient colours per bar */
export async function loadGradientColors() {
  const result = await chrome.storage.local.get([STORAGE_KEYS.CUSTOM_BAR_GRADIENTS]);
  const saved = result[STORAGE_KEYS.CUSTOM_BAR_GRADIENTS] || {};

  return Object.fromEntries(
    BAR_KINDS.map(kind => [kind, gradientStops(saved[kind] || DEFAULT_GRADIENT[kind]).map(stop => stop.color)]),
  );
}

/**
 * @param {'played'|'loaded'} kind
 * @param {string[]} colors
 */
export async function saveGradientColors(kind, colors) {
  assertKind(kind);

  return enqueue(async () => {
    const all = await loadGradientColors();

    all[kind] = gradientStops(colors).map(stop => stop.color);
    await chrome.storage.local.set({ [STORAGE_KEYS.CUSTOM_BAR_GRADIENTS]: all });
  });
}

/**
 * Save a bar and report the outcome, so the popup can tell the user when the
 * write fails (e.g. storage quota) instead of silently doing nothing.
 *
 * @param {'played'|'loaded'} kind
 * @param {string|null} dataUrl
 * @param {{save?: Function, onSaved: (v: string|null) => void, onError: (key: string) => void}} handlers
 */
export async function persistBar(kind, dataUrl, { save = saveCustomBar, onSaved, onError }) {
  try {
    await save(kind, dataUrl);
  } catch (err) {
    console.error('Saving bar style failed:', err);
    onError('barSaveError');

    return;
  }

  onSaved(dataUrl);
}

/**
 * @param {Blob} file
 * @param {typeof FileReader} Reader
 * @returns {Promise<string>}
 */
export function readFileAsDataUrl(file, Reader = FileReader) {
  return new Promise((resolve, reject) => {
    const reader = new Reader();

    reader.onload = e => resolve(e.target.result);
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}
