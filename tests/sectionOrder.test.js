import { describe, expect, it } from 'vitest';

import { orderSections } from '../src/js/popup/CatGridModule.js';

const ids = theme => orderSections(theme).map(section => section.id);

describe('orderSections', () => {
  it('keeps kitties first for the default theme', () => {
    expect(ids('default')).toEqual(['cats', 'dogs', 'friends', 'winter']);
    expect(ids(undefined)).toEqual(['cats', 'dogs', 'friends', 'winter']);
  });

  it('moves the winter section first for the winter theme', () => {
    expect(ids('winter')).toEqual(['winter', 'cats', 'dogs', 'friends']);
  });

  it('ignores unknown theme names', () => {
    expect(ids('friends')).toEqual(['cats', 'dogs', 'friends', 'winter']);
  });
});
