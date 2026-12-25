import { ACTIONS, CUSTOM_CAT_SENTINEL, PLUGIN_CLASSES, STORAGE_KEYS, YT_SELECTORS } from './consts.js';
import {
  BAR_VISIBILITY_KEYS,
  activeSelectors,
  addObserver,
  addedElements,
  addYoutubeMusicObserver,
  applyBannerTranslation,
  applyBarVisibility,
  applyCustomCat,
  barAssetUrl,
  findInAdded,
  getBarThemeCat,
  getPromoBanners,
  getCurrentScrubberSrc,
  injectPromoBanner,
  isMobileSafari,
  rafCoalesce,
  runSelectorHealthCheck,
  setBarTheme,
  setCatStyleOverrides,
  setCurrentScrubberSrc,
  setCustomCatDataUrl,
  toggleCurrentVideo,
  togglePreview,
  updateActiveCatElements,
  updateCatStyleOverride,
  waitForElement,
} from './contentScript/helpers.js';
import { count, track } from './contentScript/perfStats.js';

chrome.storage.local.get([STORAGE_KEYS.CUSTOM_USER_CAT, STORAGE_KEYS.CAT_STYLE_OVERRIDES], localResult => {
  if (localResult[STORAGE_KEYS.CAT_STYLE_OVERRIDES]) {
    setCatStyleOverrides(localResult[STORAGE_KEYS.CAT_STYLE_OVERRIDES]);
  }

  chrome.storage.sync.get([STORAGE_KEYS.SELECTED_CAT, STORAGE_KEYS.BAR_THEME], syncResult => {
    const theme = syncResult[STORAGE_KEYS.BAR_THEME];
    const saved = syncResult[STORAGE_KEYS.SELECTED_CAT] || (theme && getBarThemeCat(theme));

    setBarTheme(theme);

    if (saved === CUSTOM_CAT_SENTINEL && localResult.customUserCat) {
      applyCustomCat(localResult.customUserCat);
    } else if (saved && saved !== CUSTOM_CAT_SENTINEL) {
      setCurrentScrubberSrc(saved);
      updateActiveCatElements(saved);
    }
  });
});

chrome.storage.sync.get(BAR_VISIBILITY_KEYS, applyBarVisibility);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'sync') return;

  const settings = {};

  BAR_VISIBILITY_KEYS.forEach(key => {
    if (changes[key]) settings[key] = changes[key].newValue;
  });

  applyBarVisibility(settings);

  if (changes[STORAGE_KEYS.BAR_THEME]) setBarTheme(changes[STORAGE_KEYS.BAR_THEME].newValue);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === ACTIONS.CHANGE_CAT_IMAGE) {
    if (message.isCustom) {
      chrome.storage.local.get([STORAGE_KEYS.CUSTOM_USER_CAT], localResult => {
        if (localResult.customUserCat) {
          applyCustomCat(localResult.customUserCat);
        }

        sendResponse({ status: 'success' });
      });
    } else {
      setCurrentScrubberSrc(message.src);
      setCustomCatDataUrl(null);
      chrome.storage.sync.set({ [STORAGE_KEYS.SELECTED_CAT]: message.src }, () => {
        updateActiveCatElements(message.src);
        sendResponse({ status: 'success' });
      });
    }
  } else if (message.action === ACTIONS.UPDATE_CAT_STYLE) {
    updateCatStyleOverride(message.catSrc, message.styles);
    updateActiveCatElements(getCurrentScrubberSrc());
    sendResponse({ status: 'success' });
  }

  return true;
});

// Main scrubber
if (isMobileSafari) {
  // Mobile Safari Track Setup
  waitForElement(activeSelectors.CONTENT, container => {
    const mobileDOMObserver = new MutationObserver(
      rafCoalesce(() => {
        const nativeVideo = document.querySelector('video');
        const scrubberContainer = document.querySelector(activeSelectors.SCRUBBER_CONTAINER);

        // If a mobile track container exists and the cat hasn't been appended yet
        if (scrubberContainer && !scrubberContainer.querySelector(`.${PLUGIN_CLASSES.CAT_RUNNING}`)) {
          toggleCurrentVideo(null, [scrubberContainer]);
        }

        // Fallback: Bind directly to HTML5 video lifecycle updates
        // if mobile UI shifts block native CSS timeline positioning
        if (nativeVideo && !nativeVideo.dataset.nyanBound) {
          nativeVideo.dataset.nyanBound = 'true';

          let catImg = null;

          nativeVideo.addEventListener('timeupdate', () => {
            // Cache the cat lookup; re-query only after YouTube replaces it.
            if (!catImg || !catImg.isConnected) {
              catImg = document.querySelector(`.${PLUGIN_CLASSES.CAT_RUNNING}`);
            }

            if (catImg && nativeVideo.duration) {
              const currentPercentage = (nativeVideo.currentTime / nativeVideo.duration) * 100;

              // Adjust position inline if native layout classes clip relative transforms
              catImg.style.setProperty('left', `calc(${currentPercentage}% - 15px)`, 'important');
            }
          });
        }
      }, 'mobileContent'),
    );

    count('observersActive');

    // attributeFilter limits fires to the attributes the callback actually
    // reacts to. Without it, every aria-*, data-*, focus-state churn fires.
    mobileDOMObserver.observe(container, {
      attributes: true,
      attributeFilter: ['class', 'style'],
      childList: true,
      subtree: true,
    });
  });

  waitForElement(PLUGIN_CLASSES.BODY, player => {
    const observer = new MutationObserver(
      rafCoalesce(() => {
        document.querySelectorAll(activeSelectors.SCRUBBER_BUTTON).forEach(dot => {
          if (
            dot.style.getPropertyValue('background-color') === 'transparent' ||
            dot.style.getPropertyValue('z-index') === '2'
          ) {
            return;
          }

          if (dot.classList.contains(PLUGIN_CLASSES.SCRUBBER_DOT)) {
            return;
          }

          dot.classList.add(PLUGIN_CLASSES.SCRUBBER_DOT);
        });

        document.querySelectorAll(activeSelectors.LOAD_PROGRESS_BAR_SEGMENTAL).forEach(item => {
          const width = item.style.getPropertyValue('width');

          if (item.querySelector(`.${PLUGIN_CLASSES.RAINBOW}`) || width === '0%') return;

          item.style.setProperty('background', 'transparent', 'important');
          const img = document.createElement('img');

          img.src = barAssetUrl('rainbow');
          img.className = PLUGIN_CLASSES.RAINBOW;

          item.parentNode
            .querySelector(YT_SELECTORS.FILL_PLAYED_BAR)
            .style.setProperty('background', 'transparent', 'important');

          item.append(img);
        });
        const seenClass = activeSelectors.PLAY_PROGRESS_BAR_SEGMENTAL.slice(1);

        document.querySelectorAll(activeSelectors.PROGRESS_BAR_SEGMENTAL).forEach(item => {
          const isSeen = item.classList.contains(seenClass);
          const existingRainbow = item.querySelector(`:scope > .${PLUGIN_CLASSES.RAINBOW}`);

          if (isSeen && !existingRainbow) {
            item.classList.add(PLUGIN_CLASSES.SCRUBBER_ATTACHED);
            item.style.setProperty('background', 'transparent', 'important');
            const img = document.createElement('img');

            img.src = barAssetUrl('rainbow');
            img.className = PLUGIN_CLASSES.RAINBOW;
            img.style.setProperty('min-width', 'auto', 'important');
            item.append(img);
          } else if (!isSeen && existingRainbow) {
            // User seeked back, YouTube stripped ChapterSeen — drop the rainbow
            // so it can be re-added if the chapter is seen again.
            existingRainbow.remove();
            item.classList.remove(PLUGIN_CLASSES.SCRUBBER_ATTACHED);
          }
        });
      }, 'mobileBody'),
    );

    count('observersActive');

    observer.observe(player, {
      attributes: true,
      attributeFilter: ['class', 'style'],
      childList: true,
      subtree: true,
    });
  });
} else {
  // Original Desktop/Desktop-SPA Pipelines
  const observeChapterContainers = () => {
    document.querySelectorAll(activeSelectors.CHAPTERS_CONTAINER).forEach(node => {
      addObserver(node, { attributes: false, childList: true, subtree: true });
    });
  };

  window.addEventListener(YT_SELECTORS.YT_NAVIGATE_FINISH, () => {
    waitForElement(activeSelectors.SCRUBBER_BUTTON, el => toggleCurrentVideo(el));
    waitForElement(activeSelectors.CHAPTERS_CONTAINER, observeChapterContainers);
  });

  waitForElement(activeSelectors.CHAPTERS_CONTAINER, observeChapterContainers);

  setTimeout(runSelectorHealthCheck, 5000);

  const attachWatchedRainbow = item => {
    if (item.querySelector(`.${PLUGIN_CLASSES.MAIN_RAINBOW_WATCHED}`)) return;

    const img = document.createElement('img');

    img.src = barAssetUrl('rainbow');
    img.className = PLUGIN_CLASSES.MAIN_RAINBOW_WATCHED;
    img.style.cssText = 'height:12px;top:0px;position:absolute;width:100%';
    item.style.position = 'relative';
    item.style.height = '100%';
    item.parentElement.style.height = '8px';
    item.parentElement.style.marginBottom = '6px';
    item.append(img);
  };

  const attachMainRainbow = item => {
    // The ytw resume renderer (playlist side panel, newer lockups) draws the red
    // fill as a static, gradient-backed div: the host class lets CSS drop the fill
    // and anchor the rainbow to the bar instead of the whole overlay.
    if (item.matches(YT_SELECTORS.RESUME_PROGRESS_BAR_YTW)) {
      item.classList.add(PLUGIN_CLASSES.RESUME_HOST);
    }

    if (item.querySelector(`.${PLUGIN_CLASSES.MAIN_RAINBOW}`)) return;

    const img = document.createElement('img');

    img.src = barAssetUrl('rainbow');
    img.className = PLUGIN_CLASSES.MAIN_RAINBOW;
    item.append(img);
  };

  // Page observer: scrubbers, mini player, watched segments, main page rainbow bars.
  // #content covers the whole page (feed, comments, chat), so this fires on almost
  // every scroll tick. Work is scoped to the subtrees that were actually added
  // instead of sweeping the whole document each frame.
  // Everything the page observer reacts to, matched in a single query per
  // added root (was one query per selector).
  const BAR_TARGETS = [
    activeSelectors.CHAPTERS_CONTAINER,
    YT_SELECTORS.WATCHED_PROGRESS_BAR,
    YT_SELECTORS.RESUME_PROGRESS_BAR,
  ].join(', ');
  // Player parts: when none of these is added (or added into), the batch is feed,
  // comments or chat, and the global player lookups below can be skipped.
  const PLAYER_TARGETS = [
    YT_SELECTORS.SCRUBBER_CONTAINER,
    YT_SELECTORS.MINI_PLAYER_UI,
    YT_SELECTORS.HOVER_PLAYHEAD_DOT,
    YT_SELECTORS.HOVER_PROGRESS_PLAYED,
  ].join(', ');
  const PAGE_TARGETS = `${BAR_TARGETS}, ${PLAYER_TARGETS}`;
  // Self-heal fallback: run the player check at least this often even when no
  // player part was added: YouTube can re-render inside a scrubber, or show the
  // mini player by toggling classes. Checking every root's ancestors instead
  // costs as much as the lookups it would save.
  const PLAYER_CHECK_MAX_GAP_MS = 1000;
  let lastPlayerCheck = 0;

  // Returns whether any added node belongs to a player.
  const scanAdded = track('content.scanAdded', added => {
    let touchesPlayer = false;

    findInAdded(added, PAGE_TARGETS).forEach(el => {
      if (el.matches(activeSelectors.CHAPTERS_CONTAINER)) {
        addObserver(el, { attributes: false, childList: true, subtree: true });
      }

      // Thumbnail bars: can be hundreds of nodes on feed pages — only touch new ones.
      if (el.matches(YT_SELECTORS.WATCHED_PROGRESS_BAR)) attachWatchedRainbow(el);

      if (el.matches(YT_SELECTORS.RESUME_PROGRESS_BAR)) attachMainRainbow(el);

      if (!touchesPlayer && el.matches(PLAYER_TARGETS)) touchesPlayer = true;
    });

    return touchesPlayer;
  });

  const checkPlayer = track('content.checkPlayer', () => {
    lastPlayerCheck = performance.now();

    // Player scrubbers: only a handful exist, so a single global lookup keeps
    // the previous self-healing behaviour (cat re-added if YouTube re-renders).
    const scrubbers = document.querySelectorAll(YT_SELECTORS.SCRUBBER_CONTAINER);
    const needsCat = Array.prototype.some.call(scrubbers, s => !s.querySelector(`.${PLUGIN_CLASSES.CAT_RUNNING}`));

    if (needsCat) {
      const defaultScrubbers = document.querySelectorAll(YT_SELECTORS.SCRUBBER_BUTTON);

      toggleCurrentVideo(defaultScrubbers[0], scrubbers);
      defaultScrubbers.forEach(btn => (btn.style.display = 'none'));
    }

    // Shorts-only branch: skip on every other route. Scoped to the Shorts
    // container, which holds the Shorts progress bar.
    if (location.pathname.startsWith('/shorts')) {
      const shorts = document.querySelector(YT_SELECTORS.SHORTS_CONTAINER);

      if (shorts && shorts.querySelector(YT_SELECTORS.HOVER_PLAYHEAD_DOT)) {
        togglePreview(shorts);
      }
    }

    // Mini player scrubber
    const miniPlayerParent = document.querySelector(YT_SELECTORS.MINI_PLAYER_UI);
    const miniScrubber = miniPlayerParent?.parentNode?.querySelector(YT_SELECTORS.SCRUBBER_CONTAINER);

    if (miniPlayerParent && miniScrubber && !miniScrubber.classList.contains(PLUGIN_CLASSES.MINI_PLAYER_ATTACHED)) {
      miniScrubber.classList.add(PLUGIN_CLASSES.MINI_PLAYER_ATTACHED);
      toggleCurrentVideo();
    }
  });

  waitForElement(YT_SELECTORS.CONTENT, contentEl => {
    const observer = new MutationObserver(
      rafCoalesce(mutations => {
        const added = addedElements(mutations);

        count('content.addedRoots', added.length);

        if (!added.length) return;

        const touchesPlayer = scanAdded(added);

        if (touchesPlayer || performance.now() - lastPlayerCheck > PLAYER_CHECK_MAX_GAP_MS) {
          checkPlayer();
        }
      }, 'content'),
    );

    count('observersActive');

    observer.observe(contentEl, { attributes: false, childList: true, subtree: true });

    // Bars rendered before the observer attached.
    contentEl.querySelectorAll(YT_SELECTORS.WATCHED_PROGRESS_BAR).forEach(attachWatchedRainbow);
    contentEl.querySelectorAll(YT_SELECTORS.RESUME_PROGRESS_BAR).forEach(attachMainRainbow);
  });

  // Video hover preview
  // Scoped to the preview player's own subtree; batches that only remove nodes
  // (or only contain our own imgs) have nothing to decorate.
  const observePreview = (root, name) => {
    const observer = new MutationObserver(
      rafCoalesce(mutations => {
        if (addedElements(mutations).length) togglePreview(root);
      }, name),
    );

    count('observersActive');

    observer.observe(root, { attributes: false, childList: true, subtree: true });
    togglePreview(root);
  };

  waitForElement(YT_SELECTORS.PLAYER_CONTROLS, el => observePreview(el, 'preview'));

  // Feed inline preview player lives in `ytd-app > #video-preview`, outside #content.
  // YouTube creates it lazily on first thumbnail hover, so wait for it on ytd-app's
  // direct children only (cheap: no subtree).
  waitForElement(YT_SELECTORS.APP, app => {
    const existing = app.querySelector(`:scope > ${YT_SELECTORS.VIDEO_PREVIEW}`);

    if (existing) {
      observePreview(existing, 'previewFeed');

      return;
    }

    const appObserver = new MutationObserver(() => {
      count('appObserver.raw');
      const preview = app.querySelector(`:scope > ${YT_SELECTORS.VIDEO_PREVIEW}`);

      if (!preview) return;

      appObserver.disconnect();
      observePreview(preview, 'previewFeed');
    });

    appObserver.observe(app, { childList: true });
  });

  // YouTube Music
  const musicPlayer = document.querySelector(YT_SELECTORS.MUSIC_PROGRESS_BAR);

  if (musicPlayer) {
    addYoutubeMusicObserver(musicPlayer);
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;

    getPromoBanners().forEach(banner => {
      if (changes[STORAGE_KEYS.THEME]) {
        banner.classList.toggle(PLUGIN_CLASSES.LIGHT_THEME, changes[STORAGE_KEYS.THEME].newValue === 'light');
      }

      if (changes[STORAGE_KEYS.LANGUAGE]) {
        applyBannerTranslation(banner, changes[STORAGE_KEYS.LANGUAGE].newValue);
      }
    });
  });
}

injectPromoBanner();
