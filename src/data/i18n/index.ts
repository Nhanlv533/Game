export type Locale = 'vi' | 'en';

export const DEFAULT_LOCALE: Locale = 'vi';

const vi = {
  gameTitle: 'Vương Triều',
  stageBadge: 'GĐ 3 • Khai thác tài nguyên',
  languageToggle: 'VI',
  edgeScrollOn: 'Kéo viền: Bật',
  edgeScrollOff: 'Kéo viền: Tắt',
  fullscreenEnter: 'Toàn màn hình',
  fullscreenExit: 'Thoát toàn MH',
  resetCamera: 'Về căn cứ (H)',
  selectedTileLabel: 'Ô đã chọn',
  selectedUnitsLabel: 'Quân đang chọn',
  hoveredTileLabel: 'Đang trỏ',
  zoomLabel: 'Thu phóng',
  speedLabel: 'Tốc độ',
  noneLabel: 'Chưa chọn',
  noUnitsSelected: '0 quân',
  unitsCount: '{count} quân',
  outOfBoundsLabel: 'Ngoài bản đồ',
  controlsHint:
    'Chuột trái/Kéo: chọn dân • Chuột phải mỏ: khai thác • Chuột phải Nhà chính: nộp đồ • Ctrl+1..9/1..9: nhóm • S: dừng',
  terrain_grass: 'Đồng cỏ',
  terrain_forest: 'Rừng cây',
  terrain_water: 'Mặt nước',
  terrain_cliff: 'Vách đá',
  resource_wood: 'Gỗ',
  resource_food: 'Thực',
  resource_gold: 'Vàng',
  resource_stone: 'Đá',
  building_town_center: 'Nhà chính',
  unit_villager: 'Dân',
  unit_infantry: 'Bộ binh',
  unit_archer: 'Cung thủ',
  unit_cavalry: 'Kỵ binh',
} as const;

export type TranslationKey = keyof typeof vi;

const en: Record<TranslationKey, string> = {
  gameTitle: 'Realm of Ages',
  stageBadge: 'Stage 3 • Economy & Gathering',
  languageToggle: 'EN',
  edgeScrollOn: 'Edge scroll: On',
  edgeScrollOff: 'Edge scroll: Off',
  fullscreenEnter: 'Fullscreen',
  fullscreenExit: 'Exit fullscreen',
  resetCamera: 'Home (H)',
  selectedTileLabel: 'Selected tile',
  selectedUnitsLabel: 'Selected units',
  hoveredTileLabel: 'Hover',
  zoomLabel: 'Zoom',
  speedLabel: 'Speed',
  noneLabel: 'None',
  noUnitsSelected: '0 units',
  unitsCount: '{count} units',
  outOfBoundsLabel: 'Outside map',
  controlsHint:
    'Left-click/Drag: select villagers • Right-click resource: gather • Right-click TC: drop off • Ctrl+1..9/1..9: groups • S: stop',
  terrain_grass: 'Grassland',
  terrain_forest: 'Forest',
  terrain_water: 'Water',
  terrain_cliff: 'Cliff',
  resource_wood: 'Wood',
  resource_food: 'Food',
  resource_gold: 'Gold',
  resource_stone: 'Stone',
  building_town_center: 'Town Center',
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
