import {
  ACTIONS,
  BAR_THEMES,
  CUSTOM_CAT_SENTINEL,
  DEFAULT_BAR_THEME,
  MOBILE_SELECTORS,
  PLUGIN_CLASSES,
  PLUGIN_IDS,
  STORAGE_KEYS,
  YT_SELECTORS,
  debugLog,
} from '../consts.js';
import { count, track } from './perfStats.js';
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
let barTheme = BAR_THEMES[DEFAULT_BAR_THEME];

export const barAssetUrl = kind => url + barTheme[kind];

export const getBarThemeCat = name => (BAR_THEMES[name] || BAR_THEMES[DEFAULT_BAR_THEME]).cat;

// Swap the images already on the page by their exact src, so every bar variant
// (player, chapters, hover preview, feed thumbnails, Music) follows the theme.
export function setBarTheme(name) {
  const next = BAR_THEMES[name] || BAR_THEMES[DEFAULT_BAR_THEME];

  if (next === barTheme) return;

  const prev = barTheme;

  barTheme = next;
  ['rainbow', 'nightSky'].forEach(kind => {
    document.querySelectorAll(`img[src="${url + prev[kind]}"]`).forEach(img => {
      img.src = url + next[kind];
    });
  });
}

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

  let ticks = 0;

  const id = setInterval(() => {
    count('waitForElement.tick');
    const found = document.querySelector(selector);

    if (found) {
      callback(found);
      clearInterval(id);

      return;
    }

    if (++ticks >= MAX_ITERATIONS) {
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
//
// `name` labels the debug-only perf counters (perfStats.js).
export function rafCoalesce(fn, name = 'anon') {
  let pending = null;
  const flush = track(`${name}.flush`, fn);

  return mutations => {
    count(`${name}.raw`);
    count(`${name}.records`, mutations ? mutations.length : 0);

    if (pending) {
      if (mutations) pending.push(...mutations);

      return;
    }

    pending = mutations ? Array.from(mutations) : [];
    requestAnimationFrame(() => {
      const m = pending;

      pending = null;
      flush(m);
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

// Classes on the <img> elements this extension inserts. Our own insertions
// land inside observed subtrees and would otherwise re-trigger a full pass.
const OWN_IMG_CLASSES = [
  PLUGIN_CLASSES.CAT_RUNNING,
  PLUGIN_CLASSES.RAINBOW,
  PLUGIN_CLASSES.NIGHT_SKY,
  PLUGIN_CLASSES.MAIN_RAINBOW,
  PLUGIN_CLASSES.MAIN_RAINBOW_WATCHED,
];

const isOwnImg = node => node.tagName === 'IMG' && OWN_IMG_CLASSES.some(c => node.classList.contains(c));

// Element nodes added by `mutations`, minus our own <img>s and nodes already
// detached again within the same frame (YouTube adds and removes a lot).
export function addedElements(mutations) {
  const elements = [];

  if (!mutations) return elements;

  for (const m of mutations) {
    for (const node of m.addedNodes) {
      if (node.nodeType === Node.ELEMENT_NODE && node.isConnected && !isOwnImg(node)) elements.push(node);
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

    img.src = barAssetUrl('rainbow');
    img.className = PLUGIN_CLASSES.RAINBOW;
    item.append(img);
  });

  parent.querySelectorAll(YT_SELECTORS.LOAD_PROGRESS).forEach(item => {
    if (item.querySelector(`.${PLUGIN_CLASSES.NIGHT_SKY}`)) return;

    const img = document.createElement('img');

    img.src = barAssetUrl('nightSky');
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

  const observer = new MutationObserver(rafCoalesce(() => toggleToolBars(node, true), 'chapter'));

  count('observersActive');

  observer.observe(node, config);
}

// `root` scopes the lookups to one preview player (inline feed preview, Shorts)
// instead of sweeping the whole document on every flush.
export const togglePreview = (root = document) => {
  root.querySelectorAll(YT_SELECTORS.HOVER_PLAYHEAD_DOT).forEach(dot => {
    if (dot.classList.contains(PLUGIN_CLASSES.DOT_HIDDEN)) return;

    dot.style.display = 'none';
    dot.classList.add(PLUGIN_CLASSES.DOT_HIDDEN);
  });

  root.querySelectorAll(YT_SELECTORS.HOVER_PROGRESS_PLAYED).forEach(item => {
    if (
      item.querySelector(`.${PLUGIN_CLASSES.MAIN_RAINBOW}`) ||
      item.classList.contains(PLUGIN_CLASSES.SCRUBBER_ATTACHED)
    )
      return;

    item.parentNode.style.setProperty('overflow', 'visible', 'important');

    const rainbow = document.createElement('img');

    rainbow.src = barAssetUrl('rainbow');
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

  root.querySelectorAll(YT_SELECTORS.HOVER_PROGRESS_LOADED).forEach(item => {
    if (item.querySelector(`.${PLUGIN_CLASSES.NIGHT_SKY}`)) return;

    const sky = document.createElement('img');

    sky.src = barAssetUrl('nightSky');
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

  rainbow.src = barAssetUrl('rainbow');
  rainbow.className = PLUGIN_CLASSES.MAIN_RAINBOW;
  rainbow.style.cssText = 'width:100%;height:16px;top:-6px';
  progressbarPlayed.append(rainbow);

  const sky = document.createElement('img');

  sky.src = barAssetUrl('nightSky');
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
  const openBtn = banner.querySelector('.nyan-promo-btn');
  const closeBtn = banner.querySelector('.nyan-promo-close');

  if (textEl) textEl.innerHTML = t[banner.dataset.textKey];

  if (openBtn) openBtn.textContent = t[banner.dataset.btnKey];

  if (closeBtn) closeBtn.title = t.bannerClose;
}

// Switch the open tab to the winter look right away, then open the popup once the
// choice is saved so it shows the Winter theme and the penguin already selected.
function tryWinterTheme() {
  const cat = getBarThemeCat('winter');

  chrome.storage.sync.set({ [STORAGE_KEYS.BAR_THEME]: 'winter', [STORAGE_KEYS.SELECTED_CAT]: cat }, () => {
    chrome.runtime.sendMessage({ action: ACTIONS.OPEN_POPUP });
  });
  setBarTheme('winter');
  customCatDataUrl = null;
  currentScrubberSrc = cat;
  updateActiveCatElements(cat);
}

// Independent banners, each remembered under its own key until the user closes
// it or presses its button. Pending ones stack in this order.
export const BANNERS = [
  {
    id: PLUGIN_IDS.PROMO_BANNER_WINTER,
    storageKey: STORAGE_KEYS.WINTER_BANNER_DISMISSED,
    textKey: 'winterBannerText',
    btnKey: 'winterBannerBtn',
    className: PLUGIN_CLASSES.PROMO_BANNER_WINTER,
    dismissOnAction: true,
    onAction: tryWinterTheme,
  },
];

export const pendingBanners = prefs => BANNERS.filter(b => !prefs[b.storageKey]);

export const getPromoBanners = () => document.querySelectorAll(`.${PLUGIN_CLASSES.PROMO_BANNER}`);

function getBannerStack() {
  let stack = document.querySelector(`.${PLUGIN_CLASSES.PROMO_STACK}`);

  if (!stack) {
    stack = document.createElement('div');
    stack.className = PLUGIN_CLASSES.PROMO_STACK;
    document.body.prepend(stack);
  }

  return stack;
}

function createBanner(config, isLight, lang) {
  const banner = document.createElement('div');

  banner.id = config.id;
  banner.className = PLUGIN_CLASSES.PROMO_BANNER;
  banner.dataset.textKey = config.textKey;
  banner.dataset.btnKey = config.btnKey;

  if (config.className) banner.classList.add(config.className);

  banner.classList.toggle(PLUGIN_CLASSES.LIGHT_THEME, isLight);

  banner.innerHTML = `
            <div class="nyan-promo-text"></div>
            <div class="nyan-promo-actions">
                <button class="nyan-promo-btn"></button>
                <button class="nyan-promo-close">&times;</button>
            </div>
        `;

  applyBannerTranslation(banner, lang);

  const dismiss = () => {
    const stack = banner.parentElement;

    banner.remove();

    if (stack && !stack.children.length) stack.remove();

    chrome.storage.sync.set({ [config.storageKey]: true });
  };

  banner.querySelector('.nyan-promo-btn').addEventListener('click', () => {
    config.onAction();

    if (config.dismissOnAction) dismiss();
  });

  banner.querySelector('.nyan-promo-close').addEventListener('click', dismiss);

  return banner;
}

export function injectPromoBanner() {
  if (!document.body) return;

  const keys = [...BANNERS.map(b => b.storageKey), STORAGE_KEYS.THEME, STORAGE_KEYS.LANGUAGE];

  chrome.storage.sync.get(keys, prefs => {
    const pending = pendingBanners(prefs).filter(b => !document.getElementById(b.id));

    if (!pending.length) return;

    const savedTheme = prefs[STORAGE_KEYS.THEME];
    const isLight = savedTheme ? savedTheme === 'light' : window.matchMedia('(prefers-color-scheme: light)').matches;
    const lang = prefs[STORAGE_KEYS.LANGUAGE] || detectBrowserLanguage();
    const stack = getBannerStack();

    pending.forEach(config => stack.append(createBanner(config, isLight, lang)));
  });
}
