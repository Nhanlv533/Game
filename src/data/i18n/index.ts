export type Locale = 'vi' | 'en';

export const DEFAULT_LOCALE: Locale = 'vi';

const vi = {
  gameTitle: 'Vương Triều',
  stageSubtitle: 'Giai đoạn {stage}: Khung dự án sẵn sàng',
  tickCounter: 'Tick lõi: {tick} ({rate} tick/giây)',
  mapInfo: 'Bản đồ: {width}×{height} ô  •  Seed: {seed}',
  readyStatus: 'Phaser 3 + Fixed-Tick Core + i18n hoạt động ổn định',
  languageToggle: 'Ngôn ngữ: VI',
} as const;

export type TranslationKey = keyof typeof vi;

const en: Record<TranslationKey, string> = {
  gameTitle: 'Realm of Ages',
  stageSubtitle: 'Stage {stage}: Project scaffold ready',
  tickCounter: 'Core tick: {tick} ({rate} ticks/sec)',
  mapInfo: 'Map: {width}×{height} tiles  •  Seed: {seed}',
  readyStatus: 'Phaser 3 + Fixed-Tick Core + i18n running smoothly',
  languageToggle: 'Language: EN',
};

export const TRANSLATIONS: Record<Locale, Record<TranslationKey, string>> = {
  vi,
  en,
};

export function t(
  key: TranslationKey,
  locale: Locale = DEFAULT_LOCALE,
  params?: Record<string, string | number>
): string {
  const template = TRANSLATIONS[locale][key];
  if (!params) {
    return template;
  }
  return template.replace(/\{(\w+)\}/g, (match, token: string) => {
    const value = params[token];
    return value !== undefined ? String(value) : match;
  });
}

export function nextLocale(current: Locale): Locale {
  return current === 'vi' ? 'en' : 'vi';
}
