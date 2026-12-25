/* global setTimeout */
import { afterEach, describe, expect, it } from 'vitest';

import { BarVisibilityModule } from '../src/js/popup/BarVisibilityModule.js';
import { createChromeStub } from './helpers/chromeStub.js';

const fakeButton = () => {
  const listeners = {};

  return {
    attrs: {},
    setAttribute(name, v) {
      this.attrs[name] = v;
    },
    getAttribute(name) {
      return this.attrs[name] ?? null;
    },
    addEventListener: (type, fn) => (listeners[type] = fn),
    click: () => listeners.click?.(),
  };
};

const flush = () => new Promise(r => setTimeout(r, 0));

let stub;
let els;

const setup = async sync => {
  stub = createChromeStub({ sync });
  // The module reads with a callback, as the popup did before.
  const { get } = stub.chrome.storage.sync;

  stub.chrome.storage.sync.get = (keys, cb) => (cb ? get(keys).then(cb) : get(keys));
  globalThis.chrome = stub.chrome;
  els = { 'barHide-played': fakeButton(), 'barHide-loaded': fakeButton() };
  globalThis.document = { getElementById: id => els[id] || null };
  new BarVisibilityModule().init();
  await flush();
};

afterEach(() => {
  delete globalThis.chrome;
  delete globalThis.document;
});

describe('BarVisibilityModule (per-bar Hide toggles)', () => {
  it('reflects the saved hide settings on each bar toggle', async () => {
    await setup({ hideRainbow: true });

    expect(els['barHide-played'].attrs['aria-pressed']).toBe('true');
    expect(els['barHide-loaded'].attrs['aria-pressed']).toBe('false');
  });

  it('clicking Hide toggles that bar only and saves it to sync storage', async () => {
    await setup({});

    els['barHide-loaded'].click();
    await flush();
    expect(stub.syncStore.hideNightSky).toBe(true);
    expect(stub.syncStore.hideRainbow).toBeUndefined();
    expect(els['barHide-loaded'].attrs['aria-pressed']).toBe('true');

    els['barHide-loaded'].click();
    await flush();
    expect(stub.syncStore.hideNightSky).toBe(false);
    expect(els['barHide-loaded'].attrs['aria-pressed']).toBe('false');
  });
});
