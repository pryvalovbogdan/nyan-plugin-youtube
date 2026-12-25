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
