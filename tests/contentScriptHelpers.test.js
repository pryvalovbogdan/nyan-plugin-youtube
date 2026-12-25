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
const el = (classes = [], children = [], { tagName = 'DIV', isConnected = true } = {}) => ({
  nodeType: 1,
  tagName,
  isConnected,
  classList: { contains: c => classes.includes(c) },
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

  it('skips nodes detached again within the same frame', () => {
    const kept = el();
    const gone = el([], [], { isConnected: false });

    expect(helpers.addedElements([{ addedNodes: [gone, kept] }])).toEqual([kept]);
  });

  it("skips the extension's own inserted imgs but keeps other imgs", () => {
    const cat = el(['nyan-running'], [], { tagName: 'IMG' });
    const rainbow = el(['main-rainbow'], [], { tagName: 'IMG' });
    const ytImg = el(['yt-core-image'], [], { tagName: 'IMG' });
    const divWithOurClass = el(['rainbow']);

    expect(helpers.addedElements([{ addedNodes: [cat, rainbow, ytImg, divWithOurClass] }])).toEqual([
      ytImg,
      divWithOurClass,
    ]);
  });
});

describe('togglePreview', () => {
  it('queries only inside the given root', () => {
    const queried = [];
    const root = { querySelectorAll: sel => (queried.push(sel), []) };

    globalThis.document = { querySelectorAll: () => expect.fail('document-wide query') };
    helpers.togglePreview(root);

    expect(queried).toEqual([
      '.ytProgressBarPlayheadProgressBarPlayheadDot',
      '.ytProgressBarLineProgressBarPlayed',
      '.ytProgressBarLineProgressBarLoaded',
    ]);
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

describe('bar theme', () => {
  const base = 'chrome-extension://test/assets/';

  // Images keyed by the src they currently show; the stub matches `img[src="…"]`.
  const page = srcs => {
    const imgs = srcs.map(src => ({ src }));

    globalThis.document = {
      querySelectorAll: sel => imgs.filter(img => sel === `img[src="${img.src}"]`),
    };

    return imgs;
  };

  beforeEach(() => helpers.setBarTheme('default'));

  it('builds bar urls from the active theme', () => {
    page([]);
    expect(helpers.barAssetUrl('rainbow')).toBe(`${base}rainbow.png`);
    helpers.setBarTheme('winter');
    expect(helpers.barAssetUrl('rainbow')).toBe(`${base}winter-rainbow.png`);
    expect(helpers.barAssetUrl('nightSky')).toBe(`${base}winter-sky.gif`);
  });

  it('swaps bar images already on the page and leaves others alone', () => {
    const [rainbow, sky, cat] = page([`${base}rainbow.png`, `${base}night-sky.gif`, `${base}catty.gif`]);

    helpers.setBarTheme('winter');
    expect([rainbow.src, sky.src, cat.src]).toEqual([
      `${base}winter-rainbow.png`,
      `${base}winter-sky.gif`,
      `${base}catty.gif`,
    ]);

    helpers.setBarTheme('default');
    expect([rainbow.src, sky.src]).toEqual([`${base}rainbow.png`, `${base}night-sky.gif`]);
  });

  it('falls back to the default theme for unknown names', () => {
    page([]);
    helpers.setBarTheme('winter');
    helpers.setBarTheme('nope');
    expect(helpers.barAssetUrl('rainbow')).toBe(`${base}rainbow.png`);
    expect(helpers.getBarThemeCat('winter')).toBe('penguin-ice-cream.gif');
    expect(helpers.getBarThemeCat(undefined)).toBe('catty.gif');
  });
});

describe('pendingBanners', () => {
  const pending = prefs => helpers.pendingBanners(prefs).map(b => b.textKey);

  it('shows only the winter banner until it is dismissed', () => {
    expect(pending({})).toEqual(['winterBannerText']);
    expect(pending({ winterBannerDismissed: true })).toEqual([]);
  });

  it('no longer shows the custom cat banner', () => {
    expect(pending({ bannerDismissed: false })).toEqual(['winterBannerText']);
  });

  it('gives every banner its own storage key and element id', () => {
    const keys = helpers.BANNERS.map(b => b.storageKey);
    const ids = helpers.BANNERS.map(b => b.id);

    expect(new Set(keys).size).toBe(keys.length);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
