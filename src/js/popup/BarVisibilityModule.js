import { STORAGE_KEYS } from '../consts.js';
import { PopupModule } from './PopupModule.js';

// Per-bar "Hide" toggle buttons in the Progress bar style rows. Settings stay in
// sync storage under the original keys, so existing hide choices carry over.
// Open YouTube tabs pick the change up from chrome.storage.onChanged, so no message is sent.
const TOGGLES = {
  played: STORAGE_KEYS.HIDE_RAINBOW,
  loaded: STORAGE_KEYS.HIDE_NIGHT_SKY,
};

const setPressed = (button, pressed) => button.setAttribute('aria-pressed', String(pressed));

export class BarVisibilityModule extends PopupModule {
  init() {
    chrome.storage.sync.get(Object.values(TOGGLES), result => {
      Object.entries(TOGGLES).forEach(([kind, key]) => {
        const button = document.getElementById(`barHide-${kind}`);

        if (button) setPressed(button, Boolean(result[key]));
      });
    });

    Object.entries(TOGGLES).forEach(([kind, key]) => {
      const button = document.getElementById(`barHide-${kind}`);

      button?.addEventListener('click', () => {
        const hidden = button.getAttribute('aria-pressed') !== 'true';

        setPressed(button, hidden);
        chrome.storage.sync.set({ [key]: hidden });
      });
    });
  }
}
