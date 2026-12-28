export type Locale = 'vi' | 'en';

export const DEFAULT_LOCALE: Locale = 'vi';

const vi = {
  gameTitle: 'Vương Triều',
  stageBadge: 'GĐ 2 • Điều quân & A*',
  languageToggle: 'VI',
  edgeScrollOn: 'Kéo viền: Bật',
  edgeScrollOff: 'Kéo viền: Tắt',
  resetCamera: 'Về căn cứ (H)',
  selectedTileLabel: 'Ô đã chọn',
  selectedUnitsLabel: 'Quân đang chọn',
  hoveredTileLabel: 'Đang trỏ',
  zoomLabel: 'Thu phóng',
  noneLabel: 'Chưa chọn',
  noUnitsSelected: '0 quân',
  unitsCount: '{count} quân',
  outOfBoundsLabel: 'Ngoài bản đồ',
  controlsHint:
    'Chuột trái / Kéo khung: chọn quân • Chuột phải: di chuyển • S: dừng • Chuột giữa / Space+kéo / Mũi tên: camera • Cuộn: zoom',
  terrain_grass: 'Đồng cỏ',
  terrain_forest: 'Rừng cây',
  terrain_water: 'Mặt nước',
  terrain_cliff: 'Vách đá',
  unit_villager: 'Dân',
  unit_infantry: 'Bộ binh',
  unit_archer: 'Cung thủ',
  unit_cavalry: 'Kỵ binh',
} as const;

export type TranslationKey = keyof typeof vi;

const en: Record<TranslationKey, string> = {
  gameTitle: 'Realm of Ages',
  stageBadge: 'Stage 2 • Selection & A*',
  languageToggle: 'EN',
  edgeScrollOn: 'Edge scroll: On',
  edgeScrollOff: 'Edge scroll: Off',
  resetCamera: 'Home (H)',
  selectedTileLabel: 'Selected tile',
  selectedUnitsLabel: 'Selected units',
  hoveredTileLabel: 'Hover',
  zoomLabel: 'Zoom',
  noneLabel: 'None',
  noUnitsSelected: '0 units',
  unitsCount: '{count} units',
  outOfBoundsLabel: 'Outside map',
  controlsHint:
    'Left-click / Drag box: select units • Right-click: move • S: stop • Middle-drag / Space+drag / Arrows: camera • Scroll: zoom',
  terrain_grass: 'Grassland',
  terrain_forest: 'Forest',
  terrain_water: 'Water',
  terrain_cliff: 'Cliff',
  unit_villager: 'Villager',
  unit_infantry: 'Infantry',
  unit_archer: 'Archer',
  unit_cavalry: 'Cavalry',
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
