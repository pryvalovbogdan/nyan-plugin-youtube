import { BAR_THEMES, DEFAULT_BAR_THEME, STORAGE_KEYS } from '../consts.js';
import { CatGridModule } from './CatGridModule.js';
import { handleCatSelection } from './helpers.js';
import { PopupModule } from './PopupModule.js';

// Open YouTube tabs swap the bar images from chrome.storage.onChanged; the
// theme's cat goes out through the usual cat-selection message.
const WINTER_CLASS = 'winter-theme';
const SNOWFLAKES = 28;

// Decorative snowfall over the popup; pointer-events are off so it never blocks clicks.
function createSnowfall() {
  const layer = document.createElement('div');

  layer.className = 'snowfall';
  layer.setAttribute('aria-hidden', 'true');

  for (let i = 0; i < SNOWFLAKES; i += 1) {
    const flake = document.createElement('span');
    const size = 3 + Math.random() * 5;

    if (i % 4 === 0) {
      flake.className = 'snowflake snowflake-glyph';
      flake.textContent = '\u2744';
    } else {
      flake.className = 'snowflake';
    }

    flake.style.setProperty('--x', `${Math.random() * 100}%`);
    flake.style.setProperty('--size', `${size.toFixed(1)}px`);
    flake.style.setProperty('--drift', `${(Math.random() * 40 - 20).toFixed(0)}px`);
    flake.style.setProperty('--duration', `${(6 + Math.random() * 6).toFixed(1)}s`);
    flake.style.setProperty('--delay', `${(-Math.random() * 12).toFixed(1)}s`);
    flake.style.setProperty('--opacity', (0.5 + Math.random() * 0.5).toFixed(2));
    layer.append(flake);
  }

  return layer;
}

function applyPopupTheme(theme) {
  const winter = theme === 'winter';

  document.body.classList.toggle(WINTER_CLASS, winter);

  const snow = document.querySelector('.snowfall');

  if (winter && !snow) document.body.append(createSnowfall());
  else if (!winter) snow?.remove();
}

export class BarThemeModule extends PopupModule {
  #options = [];

  #markActive(theme) {
    this.#options.forEach(btn => {
      const active = btn.dataset.barTheme === theme;

      btn.classList.toggle('active', active);
      btn.setAttribute('aria-checked', String(active));
    });
  }

  init() {
    this.#options = [...document.querySelectorAll('[data-bar-theme]')];

    chrome.storage.sync.get([STORAGE_KEYS.BAR_THEME], result => {
      const theme = result[STORAGE_KEYS.BAR_THEME] || DEFAULT_BAR_THEME;

      this.#markActive(theme);
      applyPopupTheme(theme);
    });

    this.#options.forEach(btn => {
      btn.addEventListener('click', async () => {
        const theme = btn.dataset.barTheme;

        if (!BAR_THEMES[theme] || btn.classList.contains('active')) return;

        this.#markActive(theme);
        applyPopupTheme(theme);
        await chrome.storage.sync.set({ [STORAGE_KEYS.BAR_THEME]: theme });
        await handleCatSelection(BAR_THEMES[theme].cat);
        CatGridModule.render();
      });
    });
  }
}
