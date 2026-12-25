import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  gradientStops,
  loadCustomBars,
  loadGradientColors,
  saveGradientColors,
  persistBar,
  readFileAsDataUrl,
  normalizeHex,
  renderGradientDataUrl,
  saveCustomBar,
} from '../src/js/utils/barStyles.js';
import { createChromeStub } from './helpers/chromeStub.js';

describe('normalizeHex', () => {
  it('expands short hex, lowercases, and falls back on junk', () => {
    expect(normalizeHex('#ABC', '#000000')).toBe('#aabbcc');
    expect(normalizeHex('#12AB34', '#000000')).toBe('#12ab34');
    expect(normalizeHex('red', '#000000')).toBe('#000000');
    expect(normalizeHex(undefined, '#000000')).toBe('#000000');
  });
});

describe('gradientStops', () => {
  it('always returns two valid stops', () => {
    expect(gradientStops(['#f00', 'nope'])).toEqual([
      { offset: 0, color: '#ff0000' },
      { offset: 1, color: '#ffffff' },
    ]);
    expect(gradientStops(['#123456', '#123456'])).toHaveLength(2);
    expect(gradientStops([])).toHaveLength(2);
  });
});

describe('renderGradientDataUrl', () => {
  it('draws a 256x16 horizontal gradient', () => {
    const calls = { stops: [] };
    const canvas = {
      getContext: () => ({
        createLinearGradient: (...args) => {
          calls.gradient = args;

          return { addColorStop: (offset, color) => calls.stops.push([offset, color]) };
        },
        fillRect: (...args) => (calls.fillRect = args),
        set fillStyle(v) {
          calls.fillStyle = v;
        },
      }),
      toDataURL: type => `data:${type};base64,X`,
    };

    const result = renderGradientDataUrl(['#ff0000', '#0000ff'], () => canvas);

    expect([canvas.width, canvas.height]).toEqual([256, 16]);
    expect(calls.gradient).toEqual([0, 0, 256, 0]);
    expect(calls.stops).toEqual([
      [0, '#ff0000'],
      [1, '#0000ff'],
    ]);
    expect(calls.fillRect).toEqual([0, 0, 256, 16]);
    expect(result).toBe('data:image/png;base64,X');
  });
});

describe('custom bar storage', () => {
  let stub;

  beforeEach(() => {
    stub = createChromeStub();
    globalThis.chrome = stub.chrome;
  });

  afterEach(() => {
    delete globalThis.chrome;
  });

  it('loadCustomBars defaults to nulls', async () => {
    expect(await loadCustomBars()).toEqual({ played: null, loaded: null });
  });

  it('saveCustomBar merges and keeps the other kind', async () => {
    stub.localStore.customBars = { played: 'data:P', loaded: 'data:L' };

    await saveCustomBar('loaded', null);

    expect(await loadCustomBars()).toEqual({ played: 'data:P', loaded: null });
  });

  it('concurrent saves for both bars keep both changes', async () => {
    await Promise.all([saveCustomBar('played', 'data:P'), saveCustomBar('loaded', 'data:L')]);

    expect(await loadCustomBars()).toEqual({ played: 'data:P', loaded: 'data:L' });
  });

  it('gradient colours default per bar and are remembered per bar', async () => {
    expect(await loadGradientColors()).toEqual({
      played: ['#ff3cac', '#2b86c5'],
      loaded: ['#1a1a40', '#4b4b8f'],
    });

    await saveGradientColors('loaded', ['#111111', '#222222']);

    expect(await loadGradientColors()).toEqual({
      played: ['#ff3cac', '#2b86c5'],
      loaded: ['#111111', '#222222'],
    });
  });

  it('saveCustomBar rejects unknown kinds without writing', async () => {
    await expect(saveCustomBar('cat', 'x')).rejects.toThrow();
    expect(stub.localStore.customBars).toBeUndefined();
  });
});

describe('persistBar', () => {
  it('reports barSaveError and skips onSaved when storage rejects', async () => {
    const calls = [];

    await persistBar('played', 'data:P', {
      save: () => Promise.reject(new Error('QUOTA_BYTES quota exceeded')),
      onSaved: () => calls.push('saved'),
      onError: key => calls.push(key),
    });

    expect(calls).toEqual(['barSaveError']);
  });

  it('calls onSaved with the stored value on success', async () => {
    const calls = [];

    await persistBar('loaded', null, {
      save: () => Promise.resolve(),
      onSaved: v => calls.push(['saved', v]),
      onError: key => calls.push(key),
    });

    expect(calls).toEqual([['saved', null]]);
  });
});

describe('readFileAsDataUrl', () => {
  const fakeReader = outcome =>
    class {
      readAsDataURL() {
        if (outcome === 'ok') this.onload({ target: { result: 'data:X' } });
        else this.onerror(new Error('read failed'));
      }
    };

  it('resolves with the data URL', async () => {
    await expect(readFileAsDataUrl({}, fakeReader('ok'))).resolves.toBe('data:X');
  });

  it('rejects when the reader fails', async () => {
    await expect(readFileAsDataUrl({}, fakeReader('fail'))).rejects.toThrow();
  });
});
