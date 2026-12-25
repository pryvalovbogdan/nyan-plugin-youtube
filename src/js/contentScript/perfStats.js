// Debug-only load counters for the content script's observers and timers.
// Every branch is gated on `__NYAN_DEBUG__` directly (not via an imported
// const) so esbuild drops it all from production builds.
//
// Stats are published to <html data-nyan-stats> every 2s: the DOM is shared
// with the page's main world, so DevTools or automation can read them. Dispatch
// `document.dispatchEvent(new Event('nyan-stats-reset'))` to zero them.

let stats = {};
let startedAt = 0;

const entry = name => (stats[name] ??= { calls: 0, ms: 0, maxMs: 0 });

export function count(name, n = 1) {
  if (!__NYAN_DEBUG__) return;

  entry(name).calls += n;
}

// Wraps fn to record calls, total and max duration. Returns fn untouched in prod.
export function track(name, fn) {
  if (!__NYAN_DEBUG__) return fn;

  return (...args) => {
    const t = performance.now();

    try {
      return fn(...args);
    } finally {
      const d = performance.now() - t;
      const s = entry(name);

      s.calls++;
      s.ms += d;
      s.maxMs = Math.max(s.maxMs, d);
    }
  };
}

if (__NYAN_DEBUG__) {
  const reset = () => {
    // Long-lived counters (observers alive) survive a reset.
    const keep = stats.observersActive;

    stats = keep ? { observersActive: keep } : {};
    startedAt = performance.now();
  };

  reset();
  document.addEventListener('nyan-stats-reset', reset);

  setInterval(() => {
    const seconds = (performance.now() - startedAt) / 1000;
    const round = n => Math.round(n * 100) / 100;
    const out = {};

    Object.entries(stats).forEach(([name, s]) => {
      out[name] = { calls: s.calls, perSec: round(s.calls / seconds), ms: round(s.ms), maxMs: round(s.maxMs) };
    });

    document.documentElement.dataset.nyanStats = JSON.stringify({
      seconds: round(seconds),
      pluginImgs: document.querySelectorAll(
        'img.nyan-running, img.rainbow, img.night-sky, img.main-rainbow, img.main-rainbow-watched-segment',
      ).length,
      stats: out,
    });
  }, 2000);
}
