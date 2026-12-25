/* global URL */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { TRANSLATIONS } from '../src/js/utils/i18n.js';

const html = readFileSync(new URL('../popup.html', import.meta.url), 'utf8');

describe('popup.html translations', () => {
  it('every data-i18n* key used in popup.html exists in English', () => {
    const keys = [...html.matchAll(/data-i18n(?:-[a-z-]+)?="([^"]+)"/g)].map(m => m[1]);

    expect(keys.length).toBeGreaterThan(0);
    keys.forEach(key => expect(TRANSLATIONS.en, key).toHaveProperty(key));
  });

  it('each bar row has a Hide toggle and the old Hide block is gone', () => {
    ['played', 'loaded'].forEach(kind => expect(html).toMatch(new RegExp(`id="barHide-${kind}"[^>]*aria-pressed="false"`)));
    expect(html).not.toContain('bar-visibility-controls');
  });

  it('bar action buttons are icons with translated tooltip and accessible name', () => {
    const actions = [...html.matchAll(/<div class="bar-style-actions">([\s\S]*?)<\/div>/g)].map(m => m[1]);

    expect(actions).toHaveLength(2);
    actions.forEach(block => {
      const controls = [...block.matchAll(/<(button|label)\b([^>]*)>([\s\S]*?)<\/\1>/g)];

      expect(controls.map(c => c[2].match(/data-i18n-title="(\w+)"/)?.[1])).toEqual([
        'barUpload',
        'barHide',
        'barGradient',
        'barReset',
      ]);
      controls.forEach(([, , attrs, inner]) => {
        expect(inner).toMatch(/<svg[^>]*aria-hidden="true"/);
        // No visible text: the name comes from the translated aria-label.
        expect(inner.replace(/<[^>]+>/g, '').trim()).toBe('');
        expect(`${attrs} ${inner}`).toMatch(/data-i18n-aria-label="bar(Upload|Hide|Gradient|Reset)"/);
      });
    });
  });

  it('the page strip opens the bar style dialog from each bar preview', () => {
    expect(html).toMatch(/id="barStyleControls"[^>]*role="dialog"[^>]*hidden/);
    ['played', 'loaded'].forEach(kind => {
      const opener = html.match(new RegExp(`<button\\b[^>]*data-bar-kind="${kind}"[^>]*>([\\s\\S]*?)</button>`));

      expect(opener, kind).not.toBeNull();
      expect(opener[0]).toContain('aria-controls="barStyleControls"');
      expect(opener[1]).toContain(`id="barSummary-${kind}"`);
    });
  });

  it('clicking a bar preview opens that bar\'s upload picker', () => {
    ['played', 'loaded'].forEach(kind => {
      const label = html.match(new RegExp(`<label\\b([^>]*)>\\s*<img[^>]*id="barPreview-${kind}"`));

      expect(label, kind).not.toBeNull();
      expect(label[1]).toContain(`for="barUpload-${kind}"`);
      expect(label[1]).toContain('data-i18n-title="barUpload"');
    });
  });

  it('bar colour pickers have translated accessible names', () => {
    const pickers = [...html.matchAll(/<input type="color"[^>]*>/g)].map(m => m[0]);

    expect(pickers).toHaveLength(4);
    pickers.forEach(tag => expect(tag).toMatch(/data-i18n-aria-label="barColor(Start|End)"/));
  });
});
