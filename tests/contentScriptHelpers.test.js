import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

let helpers;
let rafQueue;

beforeAll(async () => {
  globalThis.chrome = { runtime: { getURL: p => `chrome-extension://test/${p}` } };
  globalThis.Node = { ELEMENT_NODE: 1 };
  if (!globalThis.navigator) globalThis.navigator = { userAgent: 'node' };
  rafQueue = [];
  globalThis.requestAnimationFrame = cb => rafQueue.push(cb);
  helpers = await import('../src/js/contentScript/helpers.js');
});

const flushFrame = () => rafQueue.splice(0).forEach(cb => cb());

// Minimal element stand-in: `classes` decides what `matches` returns,
// `children` is what `querySelectorAll` returns for a matching selector.
const el = (classes = [], children = []) => ({
  nodeType: 1,
  matches: sel => classes.includes(sel),
  querySelectorAll: sel => children.filter(c => c.matches(sel)),
});

describe('rafCoalesce', () => {
  it('fires once per frame with mutations from every batch', () => {
    const fn = vi.fn();
    const coalesced = helpers.rafCoalesce(fn);

    coalesced([{ id: 1 }]);
    coalesced([{ id: 2 }, { id: 3 }]);
    expect(fn).not.toHaveBeenCalled();

    flushFrame();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn.mock.calls[0][0].map(m => m.id)).toEqual([1, 2, 3]);

    coalesced([{ id: 4 }]);
    flushFrame();
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn.mock.calls[1][0].map(m => m.id)).toEqual([4]);
  });

  it('passes an empty array when called without mutations', () => {
    const fn = vi.fn();

    helpers.rafCoalesce(fn)();
    flushFrame();
    expect(fn).toHaveBeenCalledWith([]);
  });
});

describe('addedElements', () => {
  it('keeps only element nodes', () => {
    const a = el();
    const b = el();
    const text = { nodeType: 3 };

    expect(helpers.addedElements([{ addedNodes: [a, text] }, { addedNodes: [b] }])).toEqual([a, b]);
    expect(helpers.addedElements(null)).toEqual([]);
  });
});

describe('findInAdded', () => {
  it('matches roots and their descendants', () => {
    const inner = el(['.bar']);
    const rootMatch = el(['.bar']);
    const rootWithChild = el([], [inner, el(['.other'])]);

    expect(helpers.findInAdded([rootMatch, rootWithChild], '.bar')).toEqual([rootMatch, inner]);
  });
});

describe('custom bars', () => {
  const RAINBOW = 'chrome-extension://test/assets/rainbow.png';
  const NIGHT_SKY = 'chrome-extension://test/assets/night-sky.gif';

  // Root whose querySelectorAll returns the loaded imgs for the night-sky
  // selector and the played imgs for anything else.
  const barRoot = (played, loaded) => ({
    querySelectorAll: sel => (sel.includes('night-sky') ? loaded : played),
  });

  beforeEach(() => {
    helpers.setCustomBars(undefined);
  });

  it('defaults to bundled assets', () => {
    expect(helpers.getBarSrc('played')).toBe(RAINBOW);
    expect(helpers.getBarSrc('loaded')).toBe(NIGHT_SKY);
  });

  it('uses custom data URLs per kind', () => {
    helpers.setCustomBars({ played: 'data:image/png;base64,AAA' });

    expect(helpers.getBarSrc('played')).toBe('data:image/png;base64,AAA');
    expect(helpers.getBarSrc('loaded')).toBe(NIGHT_SKY);
  });

  it('resolves bundled theme references against the extension assets', () => {
    helpers.setCustomBars({ played: 'asset:bar-stars-played.gif', loaded: 'asset:bar-stars-loaded.gif' });

    expect(helpers.getBarSrc('played')).toBe('chrome-extension://test/assets/bar-stars-played.gif');
    expect(helpers.getBarSrc('loaded')).toBe('chrome-extension://test/assets/bar-stars-loaded.gif');
  });

  it('falls back to the default for a malformed theme reference', () => {
    helpers.setCustomBars({ played: 'asset:../../evil.js' });

    expect(helpers.getBarSrc('played')).toBe(RAINBOW);
  });

  it('updateActiveBarElements swaps played and loaded imgs separately', () => {
    const played = [{ src: 'x' }, { src: 'x' }];
    const loaded = [{ src: 'x' }];

    helpers.setCustomBars({ played: 'data:P', loaded: null });
    helpers.updateActiveBarElements(barRoot(played, loaded));

    expect(played.map(i => i.src)).toEqual(['data:P', 'data:P']);
    expect(loaded[0].src).toBe(NIGHT_SKY);
  });

  it('only targets our own <img> bars, not any element with a generic class', () => {
    const selectors = [];

    helpers.updateActiveBarElements({ querySelectorAll: sel => (selectors.push(sel), []) });

    selectors
      .flatMap(sel => sel.split(','))
      .forEach(part => expect(part.trim()).toMatch(/^img\./));
  });

  it('reset to null restores defaults on existing bars', () => {
    const played = [{ src: 'x' }];
    const root = barRoot(played, []);

    helpers.setCustomBars({ played: 'data:P' });
    helpers.updateActiveBarElements(root);
    helpers.setCustomBars({ played: null });
    helpers.updateActiveBarElements(root);

    expect(played[0].src).toBe(RAINBOW);
  });

  it('applyCustomBarsChange ignores sync area and unrelated keys', () => {
    helpers.setCustomBars({ played: 'data:P' });

    expect(helpers.applyCustomBarsChange({ customBars: { newValue: {} } }, 'sync')).toBe(false);
    expect(helpers.applyCustomBarsChange({ customUserCat: { newValue: 'x' } }, 'local')).toBe(false);
    expect(helpers.getBarSrc('played')).toBe('data:P');
  });

  it('applyCustomBarsChange applies a removed key as defaults', () => {
    const played = [{ src: 'data:P' }];

    globalThis.document = barRoot(played, []);
    helpers.setCustomBars({ played: 'data:P' });

    expect(helpers.applyCustomBarsChange({ customBars: { newValue: undefined } }, 'local')).toBe(true);
    expect(helpers.getBarSrc('played')).toBe(RAINBOW);
    expect(played[0].src).toBe(RAINBOW);
    delete globalThis.document;
  });

  it('bars created after setCustomBars use the custom src', () => {
    const appended = [];
    const item = {
      classList: { add: () => {} },
      querySelector: () => null,
      append: img => appended.push(img),
    };
    const parent = { querySelectorAll: sel => (sel === '.ytp-play-progress' ? [item] : []) };

    globalThis.document = { createElement: () => ({}) };
    helpers.setCustomBars({ played: 'data:P' });
    helpers.toggleToolBars(parent);

    expect(appended).toHaveLength(1);
    expect(appended[0].src).toBe('data:P');
    delete globalThis.document;
  });
});
