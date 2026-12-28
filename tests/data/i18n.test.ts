import { describe, expect, it } from 'vitest';
import { nextLocale, t, TRANSLATIONS } from '../../src/data/i18n';

describe('i18n', () => {
  it('keeps identical translation keys between vi and en', () => {
    const viKeys = Object.keys(TRANSLATIONS.vi).sort();
    const enKeys = Object.keys(TRANSLATIONS.en).sort();
    expect(enKeys).toEqual(viKeys);
  });

  it('interpolates parameters cleanly in both locales', () => {
    expect(t('stageSubtitle', 'vi', { stage: 0 })).toContain('0');
    expect(t('stageSubtitle', 'en', { stage: 0 })).toContain('0');
    expect(nextLocale('vi')).toBe('en');
    expect(nextLocale('en')).toBe('vi');
  });
});
