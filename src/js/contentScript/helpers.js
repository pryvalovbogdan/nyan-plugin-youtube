import {
  ACTIONS,
  ASSETS,
  CUSTOM_CAT_SENTINEL,
  MOBILE_SELECTORS,
  PLUGIN_CLASSES,
  PLUGIN_IDS,
  STORAGE_KEYS,
  YT_SELECTORS,
  debugLog,
} from '../consts.js';
import { resolveBarSrc } from '../utils/barThemes.js';
import { resolveCatStyles } from '../utils/catStyles.js';
import { detectBrowserLanguage, getTranslation } from '../utils/i18n.js';

export const url = chrome.runtime.getURL('assets/');
const MAX_ITERATIONS = 6;

export const isMobileSafari = /iPhone|iPad|iPod/i.test(navigator.userAgent) && !window.MSStream;
export const activeSelectors = isMobileSafari
  ? {
      ...YT_SELECTORS,
      ...MOBILE_SELECTORS,
    }
  : YT_SELECTORS;

// Shared module state. Owned here so every helper sees the same value; the
// entry file mutates via the exported setters below.
let currentScrubberSrc = 'catty.gif';
let customCatDataUrl = null;
let catStyleOverrides = {};

export const getCurrentScrubberSrc = () => currentScrubberSrc;

export function setCurrentScrubberSrc(src) {
  currentScrubberSrc = src;
}

export function setCustomCatDataUrl(dataUrl) {
  customCatDataUrl = dataUrl;
}

export function setCatStyleOverrides(overrides) {
  catStyleOverrides = overrides;
}

export function updateCatStyleOverride(key, styles) {
  if (styles) {
    catStyleOverrides[key] = styles;
  } else {
    delete catStyleOverrides[key];
  }
}

export const getCatStyles = src => resolveCatStyles(src, catStyleOverrides);

export function getCatSrcUrl(src) {
  if (src === CUSTOM_CAT_SENTINEL || src.startsWith('data:image/png;base64')) {
    return customCatDataUrl || '';
  }

  return url + src;
}

export function waitForElement(selector, callback) {
  const el = document.querySelector(selector);

  if (el) {
    callback(el);

    return;
  }

  let count = 0;

  const id = setInterval(() => {
    const found = document.querySelector(selector);

    if (found) {
      callback(found);
      clearInterval(id);

      return;
    }

    if (++count >= MAX_ITERATIONS) {
      clearInterval(id);
    }
  }, 500);
}

// Collapse N mutations within a single animation frame into one callback fire.
// Sub-frame delay, no user-visible difference. YouTube mutates `#content` and
// `<body>` dozens of times per scroll tick — without this, the callback's
// querySelectorAll sweep runs each time.
//
// Mutation records from every batch in the frame are accumulated, so callbacks
// that inspect `addedNodes` never miss nodes from an earlier batch.
export function rafCoalesce(fn) {
  let pending = null;

  return mutations => {
    if (pending) {
      if (mutations) pending.push(...mutations);

      return;
    }

    pending = mutations ? Array.from(mutations) : [];
    requestAnimationFrame(() => {
      const m = pending;

      pending = null;
      fn(m);
    });
  };
}

export function findInAdded(roots, selector) {
  const found = [];

  for (const root of roots) {
    if (root.matches(selector)) found.push(root);

    root.querySelectorAll(selector).forEach(el => found.push(el));
  }

  return found;
}

export function addedElements(mutations) {
  const elements = [];

  if (!mutations) return elements;

  for (const m of mutations) {
    for (const node of m.addedNodes) {
      if (node.nodeType === Node.ELEMENT_NODE) elements.push(node);
    }
  }

  return elements;
}

export function updateActiveCatElements(srcName) {
  const styles = getCatStyles(srcName);
  const isYouTubeMusic = window.location.hostname === 'music.youtube.com';

  document.querySelectorAll(`.${PLUGIN_CLASSES.CAT_RUNNING}`).forEach(catImg => {
    catImg.src = getCatSrcUrl(srcName);

    catImg.style.setProperty('height', styles.height, 'important');
    catImg.style.top = isYouTubeMusic ? styles.topMusic : styles.top;
  });
}

export function applyCustomCat(dataUrl) {
  customCatDataUrl = dataUrl;
  currentScrubberSrc = CUSTOM_CAT_SENTINEL;
  updateActiveCatElements(currentScrubberSrc);
}

// User-chosen bar images from chrome.storage.local: data URLs (upload/gradient)
// or `asset:` theme references; null = default rainbow / night sky.
let customBarSrc = { played: null, loaded: null };

const DEFAULT_BAR_ASSETS = { played: ASSETS.RAINBOW, loaded: ASSETS.NIGHT_SKY };
const PLAYED_BAR_SELECTOR = [PLUGIN_CLASSES.RAINBOW, PLUGIN_CLASSES.MAIN_RAINBOW, PLUGIN_CLASSES.MAIN_RAINBOW_WATCHED]
  .map(c => `img.${c}`)
  .join(', ');
const LOADED_BAR_SELECTOR = `img.${PLUGIN_CLASSES.NIGHT_SKY}`;

export function setCustomBars(bars) {
  customBarSrc = { played: bars?.played || null, loaded: bars?.loaded || null };
}

export const getBarSrc = kind => resolveBarSrc(customBarSrc[kind], url) || url + DEFAULT_BAR_ASSETS[kind];

export function updateActiveBarElements(root = document) {
  const played = getBarSrc('played');
  const loaded = getBarSrc('loaded');

  root.querySelectorAll(PLAYED_BAR_SELECTOR).forEach(img => (img.src = played));
  root.querySelectorAll(LOADED_BAR_SELECTOR).forEach(img => (img.src = loaded));
}

// storage.onChanged handler; returns whether the change was a bar update.
export function applyCustomBarsChange(changes, area) {
  if (area !== 'local' || !changes[STORAGE_KEYS.CUSTOM_BARS]) return false;

  setCustomBars(changes[STORAGE_KEYS.CUSTOM_BARS].newValue);
  updateActiveBarElements();

  return true;
}

const BAR_VISIBILITY_CLASSES = {
  [STORAGE_KEYS.HIDE_RAINBOW]: PLUGIN_CLASSES.HIDE_RAINBOW,
  [STORAGE_KEYS.HIDE_NIGHT_SKY]: PLUGIN_CLASSES.HIDE_NIGHT_SKY,
};

export const BAR_VISIBILITY_KEYS = Object.keys(BAR_VISIBILITY_CLASSES);

export function applyBarVisibility(settings) {
  Object.entries(BAR_VISIBILITY_CLASSES).forEach(([key, className]) => {
    if (key in settings) document.documentElement.classList.toggle(className, Boolean(settings[key]));
  });
}

export function toggleToolBars(parent = document, isChapter = false) {
  parent.querySelectorAll(activeSelectors.PLAY_PROGRESS).forEach(item => {
    item.classList.add(PLUGIN_CLASSES.RAINBOW_HOST);

    if (item.querySelector(`.${PLUGIN_CLASSES.RAINBOW}`)) return;

    if (isMobileSafari) item.style.setProperty('background', 'transparent', 'important');

    const img = document.createElement('img');

    img.src = getBarSrc('played');
    img.className = PLUGIN_CLASSES.RAINBOW;
    item.append(img);
  });

  parent.querySelectorAll(YT_SELECTORS.LOAD_PROGRESS).forEach(item => {
    if (item.querySelector(`.${PLUGIN_CLASSES.NIGHT_SKY}`)) return;

    const img = document.createElement('img');

    img.src = getBarSrc('loaded');
    img.className = PLUGIN_CLASSES.NIGHT_SKY;

    if (isChapter) img.style.left = '-7px';

    item.append(img);
  });
}

export function toggleCurrentVideo(component, scrubbers) {
  if (component && component.style) component.style.display = 'none';

  const targets = scrubbers || document.querySelectorAll(activeSelectors.SCRUBBER_CONTAINER);

  targets.forEach(item => {
    if (item.querySelectorAll(`.${PLUGIN_CLASSES.CAT_RUNNING}`).length) return;

    // Desktop optimization fallback
    if (!isMobileSafari) {
      const miniPlayer = document.querySelector(activeSelectors.VIDEO_PLAYER);

      if (miniPlayer) miniPlayer.style.setProperty('overflow', 'visible', 'important');
    }

    const styles = getCatStyles(currentScrubberSrc);
    const image = document.createElement('img');

    image.src = getCatSrcUrl(currentScrubberSrc);
    image.className = PLUGIN_CLASSES.CAT_RUNNING;
    image.style.setProperty('height', styles.height, 'important');

    if (styles.topHover) image.style.top = styles.topHover;

    item.append(image);
  });

  toggleToolBars();
}

// Nodes that already have a MutationObserver attached. Prevents stacking
// duplicate observers on the same chapter containers across mutation passes.
const observedNodes = new WeakSet();

export function addObserver(node, config = { attributes: false, childList: true, subtree: false }) {
  if (observedNodes.has(node)) return;

  observedNodes.add(node);

  const observer = new MutationObserver(rafCoalesce(() => toggleToolBars(node, true)));

  observer.observe(node, config);
}

export const togglePreview = () => {
  document.querySelectorAll(YT_SELECTORS.HOVER_PLAYHEAD_DOT).forEach(dot => {
    if (dot.classList.contains(PLUGIN_CLASSES.DOT_HIDDEN)) return;

    dot.style.display = 'none';
    dot.classList.add(PLUGIN_CLASSES.DOT_HIDDEN);
  });

  document.querySelectorAll(YT_SELECTORS.HOVER_PROGRESS_PLAYED).forEach(item => {
    if (
      item.querySelector(`.${PLUGIN_CLASSES.MAIN_RAINBOW}`) ||
      item.classList.contains(PLUGIN_CLASSES.SCRUBBER_ATTACHED)
    )
      return;

    item.parentNode.style.setProperty('overflow', 'visible', 'important');

    const rainbow = document.createElement('img');

    rainbow.src = getBarSrc('played');
    rainbow.className = PLUGIN_CLASSES.MAIN_RAINBOW;
    rainbow.style.cssText = 'width:100%;height:16px;top:-6px';
    item.append(rainbow);
    item.classList.add(PLUGIN_CLASSES.SCRUBBER_ATTACHED);

    const styles = getCatStyles(currentScrubberSrc);
    const cat = document.createElement('img');

    cat.src = getCatSrcUrl(currentScrubberSrc);
    cat.className = PLUGIN_CLASSES.CAT_RUNNING;
    cat.style.cssText = 'position:absolute;right:-15px;left:auto;z-index:2';
    cat.style.setProperty('height', styles.height, 'important');

    if (styles.topHover) cat.style.top = styles.topHover;

    item.append(cat);
  });

  document.querySelectorAll(YT_SELECTORS.HOVER_PROGRESS_LOADED).forEach(item => {
    if (item.querySelector(`.${PLUGIN_CLASSES.NIGHT_SKY}`)) return;

    const sky = document.createElement('img');

    sky.src = getBarSrc('loaded');
    sky.className = PLUGIN_CLASSES.NIGHT_SKY;
    sky.style.cssText = 'height:10px;top:-4px';
    item.append(sky);
  });
};

export function addYoutubeMusicObserver(player) {
  const progressbarPlayed = player.querySelector(YT_SELECTORS.MUSIC_PRIMARY_PROGRESS);
  const progressbarLoaded = player.querySelector(YT_SELECTORS.MUSIC_SECONDARY_PROGRESS);
  const scrubber = player.querySelector(YT_SELECTORS.MUSIC_SLIDER_KNOB);

  progressbarPlayed.parentNode.style.setProperty('overflow', 'visible', 'important');

  const rainbow = document.createElement('img');

  rainbow.src = getBarSrc('played');
  rainbow.className = PLUGIN_CLASSES.MAIN_RAINBOW;
  rainbow.style.cssText = 'width:100%;height:16px;top:-6px';
  progressbarPlayed.append(rainbow);

  const sky = document.createElement('img');

  sky.src = getBarSrc('loaded');
  sky.className = PLUGIN_CLASSES.NIGHT_SKY;
  sky.style.cssText = 'height:10px;top:-4px';
  progressbarLoaded.append(sky);

  scrubber.classList.add(PLUGIN_CLASSES.SCRUBBER_ATTACHED);
  scrubber.querySelector(YT_SELECTORS.MUSIC_SLIDER_KNOB_INNER).style.setProperty('display', 'none', 'important');

  const styles = getCatStyles(currentScrubberSrc);
  const cat = document.createElement('img');

  cat.src = getCatSrcUrl(currentScrubberSrc);
  cat.className = PLUGIN_CLASSES.CAT_RUNNING;
  cat.style.cssText = 'position:absolute;right:0;left:auto';
  cat.style.setProperty('height', styles.height, 'important');
  cat.style.setProperty('top', styles.topMusic, 'important');
  scrubber.append(cat);
}

const HEALTH_CHECK_SELECTORS = [
  'SCRUBBER_BUTTON',
  'SCRUBBER_CONTAINER',
  'PLAY_PROGRESS',
  'LOAD_PROGRESS',
  'VIDEO_PLAYER',
];

// Startup health check: warns (debug builds) when YouTube renames the class
// names this extension depends on, so breakage is caught before user reports.
export function runSelectorHealthCheck() {
  if (!window.location.pathname.startsWith('/watch')) return;

  const missing = HEALTH_CHECK_SELECTORS.filter(key => !document.querySelector(YT_SELECTORS[key]));

  if (missing.length) {
    debugLog('Selector health check failed. Missing:', missing.map(key => YT_SELECTORS[key]).join(', '));
  } else {
    debugLog('Selector health check passed.');
  }
}

export function applyBannerTranslation(banner, lang) {
  const t = getTranslation(lang);
  const textEl = banner.querySelector('.nyan-promo-text');
  const openBtn = banner.querySelector(`#${PLUGIN_IDS.PROMO_OPEN_BTN}`);
  const closeBtn = banner.querySelector(`#${PLUGIN_IDS.PROMO_CLOSE_BTN}`);

  if (textEl) textEl.innerHTML = t.bannerText;

  if (openBtn) openBtn.textContent = t.bannerBtn;

  if (closeBtn) closeBtn.title = t.bannerClose;
}

export function injectPromoBanner() {
  if (document.getElementById(PLUGIN_IDS.PROMO_BANNER)) {
    return;
  }

  chrome.storage.sync.get([STORAGE_KEYS.BANNER_DISMISSED], result => {
    if (result[STORAGE_KEYS.BANNER_DISMISSED]) {
      return;
    }

    const targetContainer = document.body;

    if (!targetContainer) {
      return;
    }

    const banner = document.createElement('div');

    banner.id = PLUGIN_IDS.PROMO_BANNER;
    banner.className = PLUGIN_CLASSES.PROMO_BANNER;

    banner.innerHTML = `
            <div class="nyan-promo-text"></div>
            <div class="nyan-promo-actions">
                <button class="nyan-promo-btn" id="${PLUGIN_IDS.PROMO_OPEN_BTN}"></button>
                <button class="nyan-promo-close" id="${PLUGIN_IDS.PROMO_CLOSE_BTN}">&times;</button>
            </div>
        `;

    targetContainer.prepend(banner);

    chrome.storage.sync.get([STORAGE_KEYS.THEME, STORAGE_KEYS.LANGUAGE], prefs => {
      const savedTheme = prefs[STORAGE_KEYS.THEME];
      const isLight = savedTheme ? savedTheme === 'light' : window.matchMedia('(prefers-color-scheme: light)').matches;

      banner.classList.toggle(PLUGIN_CLASSES.LIGHT_THEME, isLight);

      const lang = prefs[STORAGE_KEYS.LANGUAGE] || detectBrowserLanguage();

      applyBannerTranslation(banner, lang);
    });

    document.getElementById(PLUGIN_IDS.PROMO_OPEN_BTN).addEventListener('click', () => {
      chrome.runtime.sendMessage({ action: ACTIONS.OPEN_POPUP });
    });

    document.getElementById(PLUGIN_IDS.PROMO_CLOSE_BTN).addEventListener('click', () => {
      banner.remove();
      chrome.storage.sync.set({ [STORAGE_KEYS.BANNER_DISMISSED]: true });
    });
  });
}
