export type Locale = 'vi' | 'en';

export const DEFAULT_LOCALE: Locale = 'vi';

const vi = {
  gameTitle: 'Vương Triều',
  stageBadge: 'GĐ 1 • Bản đồ Isometric',
  languageToggle: 'VI',
  edgeScrollOn: 'Kéo viền: Bật',
  edgeScrollOff: 'Kéo viền: Tắt',
  resetCamera: 'Về căn cứ (H)',
  selectedTileLabel: 'Ô đã chọn',
  hoveredTileLabel: 'Đang trỏ',
  zoomLabel: 'Thu phóng',
  noneLabel: 'Chưa chọn',
  outOfBoundsLabel: 'Ngoài bản đồ',
  controlsHint: 'Chuột trái: chọn ô • Chuột giữa / Space+kéo / WASD: di camera • Cuộn chuột: zoom',
  terrain_grass: 'Đồng cỏ',
  terrain_forest: 'Rừng cây',
  terrain_water: 'Mặt nước',
  terrain_cliff: 'Vách đá',
} as const;

export type TranslationKey = keyof typeof vi;

const en: Record<TranslationKey, string> = {
  gameTitle: 'Realm of Ages',
  stageBadge: 'Stage 1 • Isometric Map',
  languageToggle: 'EN',
  edgeScrollOn: 'Edge scroll: On',
  edgeScrollOff: 'Edge scroll: Off',
  resetCamera: 'Home (H)',
  selectedTileLabel: 'Selected',
  hoveredTileLabel: 'Hover',
  zoomLabel: 'Zoom',
  noneLabel: 'None',
  outOfBoundsLabel: 'Outside map',
  controlsHint: 'Left-click: pick tile • Middle-drag / Space+drag / WASD: pan • Scroll: zoom',
  terrain_grass: 'Grassland',
  terrain_forest: 'Forest',
  terrain_water: 'Water',
  terrain_cliff: 'Cliff',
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
