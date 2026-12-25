/* global URL */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  BAR_THEMES,
  CLASSIC_THEME,
  activeBarTheme,
  resolveBarSrc,
  themeBarRef,
  themeBars,
} from '../src/js/utils/barThemes.js';
import { TRANSLATIONS } from '../src/js/utils/i18n.js';

const html = readFileSync(new URL('../popup.html', import.meta.url), 'utf8');
const labelKey = theme => `barTheme${theme[0].toUpperCase()}${theme.slice(1)}`;

describe('bar themes', () => {
  it('ships both GIFs for every theme', () => {
    BAR_THEMES.forEach(theme =>
      ['played', 'loaded'].forEach(kind =>
        expect(existsSync(new URL(`../assets/bar-${theme}-${kind}.gif`, import.meta.url)), `${theme} ${kind}`).toBe(
          true,
        ),
      ),
    );
  });

  it('has a popup chip and a translated name in every language for each theme', () => {
    [CLASSIC_THEME, ...BAR_THEMES].forEach(theme => {
      expect(html).toContain(`data-bar-theme="${theme}"`);
      Object.entries(TRANSLATIONS).forEach(([lang, t]) => expect(t, `${lang} ${theme}`).toHaveProperty(labelKey(theme)));
    });
    Object.entries(TRANSLATIONS).forEach(([lang, t]) => expect(t, lang).toHaveProperty('barThemes'));
  });

  it('themeBars gives asset references, and null bars for Classic', () => {
    expect(themeBars('ocean')).toEqual({ played: 'asset:bar-ocean-played.gif', loaded: 'asset:bar-ocean-loaded.gif' });
    expect(themeBars(CLASSIC_THEME)).toEqual({ played: null, loaded: null });
  });

  it('resolveBarSrc resolves references and passes data URLs through', () => {
    expect(resolveBarSrc(themeBarRef('paws', 'played'), './assets/')).toBe('./assets/bar-paws-played.gif');
    expect(resolveBarSrc('data:image/png;base64,AA', './assets/')).toBe('data:image/png;base64,AA');
    expect(resolveBarSrc(null, './assets/')).toBeNull();
    expect(resolveBarSrc('asset:../manifest.json', './assets/')).toBeNull();
  });

  it('activeBarTheme detects Classic, a full theme, or a custom mix', () => {
    expect(activeBarTheme({ played: null, loaded: null })).toBe(CLASSIC_THEME);
    expect(activeBarTheme(themeBars('sakura'))).toBe('sakura');
    expect(activeBarTheme({ played: themeBarRef('sakura', 'played'), loaded: themeBarRef('ocean', 'loaded') })).toBeNull();
    expect(activeBarTheme({ played: 'data:P', loaded: null })).toBeNull();
  });
});
