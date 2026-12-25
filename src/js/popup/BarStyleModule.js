import { ASSETS, BAR_KINDS } from '../consts.js';
import {
  loadCustomBars,
  loadGradientColors,
  persistBar,
  readFileAsDataUrl,
  renderGradientDataUrl,
  saveCustomBars,
  saveGradientColors,
} from '../utils/barStyles.js';
import { activeBarTheme, resolveBarSrc, themeBars } from '../utils/barThemes.js';
import { validateUploadFile } from '../utils/uploadValidation.js';
import { showUploadError } from './helpers.js';
import { PopupModule } from './PopupModule.js';

const PANEL_MARGIN = 8;

/**
 * Viewport top for the fixed bar-style panel: aligned with the strip that
 * opened it, nudged up so it never runs past the bottom of the popup.
 *
 * @param {number} stripTop
 * @param {number} panelHeight
 * @param {number} viewportHeight
 * @returns {number}
 */
export function panelTop(stripTop, panelHeight, viewportHeight) {
  const lowest = viewportHeight - panelHeight - PANEL_MARGIN;

  return Math.round(Math.max(PANEL_MARGIN, Math.min(stripTop, lowest)));
}

const DEFAULT_PREVIEW = { played: `./assets/${ASSETS.RAINBOW}`, loaded: `./assets/${ASSETS.NIGHT_SKY}` };

// Open YouTube tabs pick changes up from chrome.storage.onChanged (local area).
export class BarStyleModule extends PopupModule {
  // Mirror of stored customBars, so theme chips can show which preset is active.
  #bars = { played: null, loaded: null };

  init() {
    const section = document.getElementById('barStyleControls');

    if (!section) return;

    loadCustomBars().then(bars => {
      this.#bars = bars;
      BAR_KINDS.forEach(kind => this.#setPreview(kind, bars[kind]));
      this.#markActiveTheme();
    });
    loadGradientColors().then(colors =>
      BAR_KINDS.forEach(kind => {
        [document.getElementById(`barColorA-${kind}`).value, document.getElementById(`barColorB-${kind}`).value] =
          colors[kind];
      }),
    );
    BAR_KINDS.forEach(kind => this.#bindRow(kind, section));
    this.#bindThemes(section);
    this.#bindPanel(section);
  }

  #setPreview(kind, value) {
    const src = resolveBarSrc(value, './assets/') || DEFAULT_PREVIEW[kind];

    // Same image in the page strip and in the floating panel.
    [`barPreview-${kind}`, `barSummary-${kind}`].forEach(id => {
      const preview = document.getElementById(id);

      if (preview) preview.src = src;
    });
  }

  // The full controls live in a floating panel opened from the Played/Loaded
  // previews in the page strip; ✕, Esc or a backdrop click closes it.
  #bindPanel(panel) {
    const strip = document.getElementById('barStyleSummary');
    const backdrop = document.getElementById('barStyleBackdrop');
    const openers = strip ? [...strip.querySelectorAll('[data-bar-kind]')] : [];
    let opener = null;

    const close = () => {
      if (panel.hidden) return;

      panel.hidden = true;

      if (backdrop) backdrop.hidden = true;

      openers.forEach(btn => btn.setAttribute('aria-expanded', 'false'));
      opener?.focus();
      opener = null;
    };

    const open = btn => {
      opener = btn;
      panel.dataset.kind = btn.dataset.barKind;
      const rect = strip.getBoundingClientRect();

      // Cover the strip exactly (same left/width), so the panel lines up with
      // the popup body even when the window is wider than it.
      panel.style.left = `${Math.round(rect.left)}px`;
      panel.style.width = `${Math.round(rect.width)}px`;
      panel.hidden = false;
      // Measure after un-hiding: sit over the strip, but stay inside the popup.
      panel.style.top = `${panelTop(rect.top, panel.offsetHeight, window.innerHeight)}px`;

      if (backdrop) backdrop.hidden = false;

      openers.forEach(b => b.setAttribute('aria-expanded', String(b === btn)));
      document.getElementById('barStyleClose')?.focus();
    };

    openers.forEach(btn => btn.addEventListener('click', () => open(btn)));
    document.getElementById('barStyleClose')?.addEventListener('click', close);
    backdrop?.addEventListener('click', close);
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') close();
    });
  }

  #themeChips() {
    return document.getElementById('barThemes')?.querySelectorAll('[data-bar-theme]') || [];
  }

  #markActiveTheme() {
    const active = activeBarTheme(this.#bars);

    this.#themeChips().forEach(chip => chip.setAttribute('aria-pressed', String(chip.dataset.barTheme === active)));
  }

  #onBarsSaved(bars) {
    this.#bars = { ...this.#bars, ...bars };
    Object.entries(bars).forEach(([kind, value]) => this.#setPreview(kind, value));
    this.#markActiveTheme();
  }

  #save(kind, dataUrl) {
    const section = document.getElementById('barStyleControls');

    return persistBar(kind, dataUrl, {
      onSaved: value => this.#onBarsSaved({ [kind]: value }),
      onError: key => showUploadError(key, section),
    });
  }

  #bindThemes(section) {
    this.#themeChips().forEach(chip =>
      chip.addEventListener('click', () => {
        const bars = themeBars(chip.dataset.barTheme);

        saveCustomBars(bars).then(
          () => this.#onBarsSaved(bars),
          err => {
            console.error('Saving bar theme failed:', err);
            showUploadError('barSaveError', section);
          },
        );
      }),
    );
  }

  #bindRow(kind, section) {
    const upload = document.getElementById(`barUpload-${kind}`);
    const gradientBtn = document.getElementById(`barGradientBtn-${kind}`);
    const panel = document.getElementById(`barGradientPanel-${kind}`);
    const colorA = document.getElementById(`barColorA-${kind}`);
    const colorB = document.getElementById(`barColorB-${kind}`);

    upload.addEventListener('change', event => {
      const file = event.target.files[0];

      // Allow re-selecting the same file after a failed attempt
      event.target.value = '';

      if (!file) return;

      const error = validateUploadFile(file);

      if (error) {
        showUploadError(error, section);

        return;
      }

      readFileAsDataUrl(file).then(
        dataUrl => this.#save(kind, dataUrl),
        () => showUploadError('barSaveError', section),
      );
    });

    gradientBtn.addEventListener('click', () => {
      panel.hidden = !panel.hidden;
      gradientBtn.setAttribute('aria-expanded', String(!panel.hidden));
    });

    document.getElementById(`barApply-${kind}`).addEventListener('click', () => {
      const colors = [colorA.value, colorB.value];

      this.#save(kind, renderGradientDataUrl(colors));
      saveGradientColors(kind, colors).catch(err => console.error('Saving gradient colours failed:', err));
      panel.hidden = true;
      gradientBtn.setAttribute('aria-expanded', 'false');
    });

    document.getElementById(`barReset-${kind}`).addEventListener('click', () => this.#save(kind, null));
  }
}
