/* global setTimeout */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createChromeStub } from './helpers/chromeStub.js';

const showUploadError = vi.fn();

vi.mock('../src/js/popup/helpers.js', () => ({ showUploadError: (...args) => showUploadError(...args) }));

const { BarStyleModule, panelTop } = await import('../src/js/popup/BarStyleModule.js');

// Minimal element: records listeners and the attributes the module touches.
const fakeEl = () => {
  const listeners = {};

  return {
    hidden: false,
    value: '',
    src: '',
    attrs: {},
    style: {},
    dataset: {},
    focused: 0,
    focus() {
      this.focused += 1;
    },
    addEventListener: (type, fn) => (listeners[type] = fn),
    setAttribute(name, v) {
      this.attrs[name] = v;
    },
    fire: (type, event = {}) => listeners[type]?.(event),
  };
};

const ids = kind => [
  `barPreview-${kind}`,
  `barUpload-${kind}`,
  `barGradientBtn-${kind}`,
  `barGradientPanel-${kind}`,
  `barColorA-${kind}`,
  `barColorB-${kind}`,
  `barApply-${kind}`,
  `barReset-${kind}`,
];

const flush = () => new Promise(r => setTimeout(r, 0));

const THEME_IDS = ['classic', 'stars', 'candy'];

let stub;
let els;

const setup = async ({ local = {}, failWrites = false } = {}) => {
  stub = createChromeStub({ local });
  if (failWrites) stub.chrome.storage.local.set = () => Promise.reject(new Error('QUOTA_BYTES quota exceeded'));
  globalThis.chrome = stub.chrome;
  els = Object.fromEntries(['barStyleControls', ...ids('played'), ...ids('loaded')].map(id => [id, fakeEl()]));
  els.chips = THEME_IDS.map(theme => Object.assign(fakeEl(), { dataset: { barTheme: theme } }));
  els.barThemes = { querySelectorAll: () => els.chips };
  els['barGradientPanel-played'].hidden = true;
  els.barStyleControls.hidden = true;
  els.barStyleControls.offsetHeight = 180;
  els.openers = ['played', 'loaded'].map(kind => Object.assign(fakeEl(), { dataset: { barKind: kind } }));
  els.barStyleSummary = { querySelectorAll: () => els.openers, getBoundingClientRect: () => ({ top: 120, left: 14, width: 252 }) };
  els.barStyleBackdrop = Object.assign(fakeEl(), { hidden: true });
  els.barStyleClose = fakeEl();
  els['barSummary-played'] = fakeEl();
  els['barSummary-loaded'] = fakeEl();
  const docListeners = {};

  els.pressKey = key => docListeners.keydown?.({ key });
  globalThis.window = { innerHeight: 600 };
  globalThis.document = {
    addEventListener: (type, fn) => (docListeners[type] = fn),
    getElementById: id => els[id] || null,
    createElement: () => ({
      getContext: () => ({
        createLinearGradient: () => ({ addColorStop: () => {} }),
        fillRect: () => {},
      }),
      toDataURL: () => 'data:image/png;base64,GRAD',
    }),
  };
  new BarStyleModule().init();
  await flush();
};

afterEach(() => {
  delete globalThis.window;
  delete globalThis.chrome;
  delete globalThis.document;
});

describe('BarStyleModule', () => {
  beforeEach(() => showUploadError.mockClear());

  it('shows stored bars and defaults in the previews', async () => {
    await setup({ local: { customBars: { played: 'data:P', loaded: null } } });

    expect(els['barPreview-played'].src).toBe('data:P');
    expect(els['barPreview-loaded'].src).toBe('./assets/night-sky.gif');
  });

  it('presets the colour pickers with the remembered gradient', async () => {
    await setup({ local: { customBarGradients: { played: ['#111111', '#222222'] } } });

    expect([els['barColorA-played'].value, els['barColorB-played'].value]).toEqual(['#111111', '#222222']);
    expect([els['barColorA-loaded'].value, els['barColorB-loaded'].value]).toEqual(['#1a1a40', '#4b4b8f']);
  });

  it('rejects an invalid upload with an error and stores nothing', async () => {
    await setup();
    els['barUpload-played'].fire('change', { target: { files: [{ type: 'text/plain', size: 10 }], value: 'x' } });
    await flush();

    expect(showUploadError).toHaveBeenCalledWith('uploadErrorType', els.barStyleControls);
    expect(stub.localStore.customBars).toBeUndefined();
  });

  it('Apply stores the gradient image, remembers the colours and closes the panel', async () => {
    await setup();
    els['barGradientBtn-played'].fire('click');
    expect(els['barGradientPanel-played'].hidden).toBe(false);

    els['barColorA-played'].value = '#abcdef';
    els['barColorB-played'].value = '#123456';
    els['barApply-played'].fire('click');
    await flush();

    expect(stub.localStore.customBars).toEqual({ played: 'data:image/png;base64,GRAD', loaded: null });
    expect(stub.localStore.customBarGradients.played).toEqual(['#abcdef', '#123456']);
    expect(els['barPreview-played'].src).toBe('data:image/png;base64,GRAD');
    expect(els['barGradientPanel-played'].hidden).toBe(true);
  });

  it('Reset restores the default for that bar only', async () => {
    await setup({ local: { customBars: { played: 'data:P', loaded: 'data:L' } } });
    els['barReset-played'].fire('click');
    await flush();

    expect(stub.localStore.customBars).toEqual({ played: null, loaded: 'data:L' });
    expect(els['barPreview-played'].src).toBe('./assets/rainbow.png');
  });

  const pressed = () => Object.fromEntries(els.chips.map(c => [c.dataset.barTheme, c.attrs['aria-pressed']]));

  it('marks the stored theme as active on load', async () => {
    await setup({
      local: { customBars: { played: 'asset:bar-stars-played.gif', loaded: 'asset:bar-stars-loaded.gif' } },
    });

    expect(pressed()).toEqual({ classic: 'false', stars: 'true', candy: 'false' });
    expect(els['barPreview-played'].src).toBe('./assets/bar-stars-played.gif');
  });

  it('marks Classic when no custom bars are stored', async () => {
    await setup();

    expect(pressed()).toEqual({ classic: 'true', stars: 'false', candy: 'false' });
  });

  it('picking a theme stores both bars and updates previews and the active chip', async () => {
    await setup();
    els.chips[2].fire('click');
    await flush();

    expect(stub.localStore.customBars).toEqual({
      played: 'asset:bar-candy-played.gif',
      loaded: 'asset:bar-candy-loaded.gif',
    });
    expect(els['barPreview-loaded'].src).toBe('./assets/bar-candy-loaded.gif');
    expect(pressed()).toEqual({ classic: 'false', stars: 'false', candy: 'true' });
  });

  it('Classic clears both bars', async () => {
    await setup({ local: { customBars: { played: 'data:P', loaded: 'data:L' } } });
    expect(pressed().classic).toBe('false');

    els.chips[0].fire('click');
    await flush();

    expect(stub.localStore.customBars).toEqual({ played: null, loaded: null });
    expect(els['barPreview-played'].src).toBe('./assets/rainbow.png');
    expect(pressed().classic).toBe('true');
  });

  it('changing one bar after a theme deselects the theme', async () => {
    await setup({
      local: { customBars: { played: 'asset:bar-stars-played.gif', loaded: 'asset:bar-stars-loaded.gif' } },
    });
    els['barReset-loaded'].fire('click');
    await flush();

    expect(pressed()).toEqual({ classic: 'false', stars: 'false', candy: 'false' });
  });

  it('tells the user when saving a theme fails', async () => {
    await setup({ failWrites: true });
    els.chips[1].fire('click');
    await flush();

    expect(showUploadError).toHaveBeenCalledWith('barSaveError', els.barStyleControls);
    expect(pressed().stars).toBe('false');
  });

  describe('panelTop', () => {
    it('aligns with the strip when the panel fits below it', () => {
      expect(panelTop(120, 180, 600)).toBe(120);
    });

    it('moves up so the panel ends inside the popup', () => {
      expect(panelTop(500, 180, 600)).toBe(412);
    });

    it('never goes above the top margin', () => {
      expect(panelTop(500, 700, 600)).toBe(8);
    });
  });

  describe('floating panel', () => {
    const panel = () => els.barStyleControls;

    it('opens over the strip from the clicked bar and focuses Close', async () => {
      await setup();
      els.openers[1].fire('click');

      expect(panel().hidden).toBe(false);
      expect(panel().dataset.kind).toBe('loaded');
      expect(panel().style).toEqual({ left: '14px', width: '252px', top: '120px' });
      expect(els.barStyleBackdrop.hidden).toBe(false);
      expect(els.openers.map(b => b.attrs['aria-expanded'])).toEqual(['false', 'true']);
      expect(els.barStyleClose.focused).toBe(1);
    });

    it.each([
      ['the close button', () => els.barStyleClose.fire('click')],
      ['the backdrop', () => els.barStyleBackdrop.fire('click')],
      ['Escape', () => els.pressKey('Escape')],
    ])('closes with %s and returns focus to the opener', async (_, closeIt) => {
      await setup();
      els.openers[0].fire('click');
      closeIt();

      expect(panel().hidden).toBe(true);
      expect(els.barStyleBackdrop.hidden).toBe(true);
      expect(els.openers[0].attrs['aria-expanded']).toBe('false');
      expect(els.openers[0].focused).toBe(1);
    });

    it('ignores other keys', async () => {
      await setup();
      els.openers[0].fire('click');
      els.pressKey('Enter');

      expect(panel().hidden).toBe(false);
    });

    it('keeps the strip preview in sync with the panel preview', async () => {
      await setup();
      els.chips[1].fire('click');
      await flush();

      expect(els['barSummary-played'].src).toBe('./assets/bar-stars-played.gif');
      expect(els['barSummary-loaded'].src).toBe('./assets/bar-stars-loaded.gif');
    });
  });

  it('tells the user when saving fails', async () => {
    await setup({ failWrites: true });
    els['barReset-loaded'].fire('click');
    await flush();

    expect(showUploadError).toHaveBeenCalledWith('barSaveError', els.barStyleControls);
  });
});
