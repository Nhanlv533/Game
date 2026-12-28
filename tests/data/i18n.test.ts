import { describe, expect, it } from 'vitest';
import { nextLocale, t, TRANSLATIONS } from '../../src/data/i18n';

describe('i18n', () => {
  it('keeps identical translation keys between vi and en', () => {
    const viKeys = Object.keys(TRANSLATIONS.vi).sort();
    const enKeys = Object.keys(TRANSLATIONS.en).sort();
    expect(enKeys).toEqual(viKeys);
  });

  it('resolves terrain and UI keys cleanly in both locales', () => {
    expect(t('gameTitle', 'vi')).toBe('Vương Triều');
    expect(t('gameTitle', 'en')).toBe('Realm of Ages');
    expect(t('terrain_grass', 'vi').length).toBeGreaterThan(0);
    expect(t('terrain_grass', 'en').length).toBeGreaterThan(0);
    expect(nextLocale('vi')).toBe('en');
    expect(nextLocale('en')).toBe('vi');
  });
});
