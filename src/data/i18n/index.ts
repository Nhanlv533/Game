export type Locale = 'vi' | 'en';

export const DEFAULT_LOCALE: Locale = 'vi';

const vi = {
  gameTitle: 'Vương Triều',
  stageBadge: 'GĐ 5 • Chiến đấu & Thắng/Thua',
  languageToggle: 'VI',
  edgeScrollOn: 'Kéo viền: Bật',
  edgeScrollOff: 'Kéo viền: Tắt',
  fullscreenEnter: 'Toàn màn hình',
  fullscreenExit: 'Thoát toàn MH',
  resetCamera: 'Về căn cứ (H)',
  surrenderBtn: 'Đầu hàng',
  selectedTileLabel: 'Ô đã chọn',
  selectedUnitsLabel: 'Đang chọn',
  hoveredTileLabel: 'Đang trỏ',
  zoomLabel: 'Thu phóng',
  speedLabel: 'Tốc độ',
  populationLabel: 'Dân số',
  noneLabel: 'Chưa chọn',
  noUnitsSelected: '0 quân',
  unitsCount: '{count} quân',
  outOfBoundsLabel: 'Ngoài bản đồ',
  controlsHint:
    'A+Trái: Tấn công-di chuyển • Phải vào địch: Tấn công • Q/W/E: Xây • S: Dừng • Esc: Huỷ',
  terrain_grass: 'Đồng cỏ',
  terrain_forest: 'Rừng cây',
  terrain_water: 'Mặt nước',
  terrain_cliff: 'Vách đá',
  resource_wood: 'Gỗ',
  resource_food: 'Thực',
  resource_gold: 'Vàng',
  resource_stone: 'Đá',
  building_town_center: 'Nhà chính',
  building_house: 'Nhà dân',
  building_storage: 'Kho',
  building_farm: 'Ruộng',
  building_barracks: 'Trại lính',
  building_archery_range: 'Trại cung',
  building_stable: 'Chuồng ngựa',
  building_tower: 'Tháp canh',
  unit_villager: 'Dân',
  unit_infantry: 'Bộ binh',
  unit_archer: 'Cung thủ',
  unit_cavalry: 'Kỵ binh',
  panelBuildTitle: 'Xây công trình',
  panelTrainTitle: 'Sinh quân',
  panelQueueTitle: 'Hàng đợi ({count}/{max}) — bấm để huỷ (hoàn 95%)',
  panelUnderConstruction: 'Đang xây dựng: {pct}%',
  panelCancelBuild: 'Huỷ móng',
  panelPopPaused: 'Tạm dừng 100% — Thiếu nhà dân!',
  panelAge2Locked: 'Đời 2',
  panelPlacingHint: 'Đang đặt: {building} • Trái: đặt • Shift+Trái: đặt liên tiếp • Phải/Esc: huỷ',
  panelAttackMoveHint: 'Chế độ Attack-Move (A) • Trái: tấn công tới điểm • Phải/Esc: huỷ',
  panelRallyHint: 'Chuột phải bản đồ để đặt điểm tập kết',
  panelResourceRemaining: 'Còn lại: {remaining} / {total}',
  panelResourceHint: 'Chọn Dân rồi chuột phải vào mỏ này để khai thác',
  panelEnemyTag: 'Địch',
  panelStatsLine: 'Công {attack} • Tầm {range}',
  victoryTitle: 'CHIẾN THẮNG!',
  defeatTitle: 'THẤT BẠI',
  victoryReasonTc: 'Bạn đã phá huỷ toàn bộ Nhà chính của địch!',
  defeatReasonTc: 'Nhà chính cuối cùng của bạn đã bị phá huỷ.',
  defeatReasonSurrender: 'Bạn đã đầu hàng trận đấu này.',
  playAgainBtn: 'Chơi lại',
  notify_insufficient_resources: 'Không đủ tài nguyên!',
  notify_population_capped: 'Đã chạm trần dân số — hãy xây thêm Nhà dân!',
  notify_placement_blocked: 'Không thể xây đè ở vị trí này!',
  notify_queue_full: 'Hàng đợi sinh quân đã đầy (tối đa 10)!',
  notify_requires_age_2: 'Công trình này yêu cầu lên Đời 2!',
  notify_farm_occupied: 'Ruộng này đã có dân đang làm!',
} as const;

export type TranslationKey = keyof typeof vi;

const en: Record<TranslationKey, string> = {
  gameTitle: 'Realm of Ages',
  stageBadge: 'Stage 5 • Combat & Victory',
  languageToggle: 'EN',
  edgeScrollOn: 'Edge scroll: On',
  edgeScrollOff: 'Edge scroll: Off',
  fullscreenEnter: 'Fullscreen',
  fullscreenExit: 'Exit fullscreen',
  resetCamera: 'Home (H)',
  surrenderBtn: 'Surrender',
  selectedTileLabel: 'Selected tile',
  selectedUnitsLabel: 'Selected',
  hoveredTileLabel: 'Hover',
  zoomLabel: 'Zoom',
  speedLabel: 'Speed',
  populationLabel: 'Pop',
  noneLabel: 'None',
  noUnitsSelected: '0 units',
  unitsCount: '{count} units',
  outOfBoundsLabel: 'Outside map',
  controlsHint:
    'A+Click: Attack-Move • Right-click enemy: Attack • Q/W/E: Build • S: Stop • Esc: Cancel',
  terrain_grass: 'Grassland',
  terrain_forest: 'Forest',
  terrain_water: 'Water',
  terrain_cliff: 'Cliff',
  resource_wood: 'Wood',
  resource_food: 'Food',
  resource_gold: 'Gold',
  resource_stone: 'Stone',
  building_town_center: 'Town Center',
  building_house: 'House',
  building_storage: 'Storage',
  building_farm: 'Farm',
  building_barracks: 'Barracks',
  building_archery_range: 'Archery Range',
  building_stable: 'Stable',
  building_tower: 'Tower',
  unit_villager: 'Villager',
  unit_infantry: 'Infantry',
  unit_archer: 'Archer',
  unit_cavalry: 'Cavalry',
  panelBuildTitle: 'Construct',
  panelTrainTitle: 'Train',
  panelQueueTitle: 'Queue ({count}/{max}) — click to cancel (95% refund)',
  panelUnderConstruction: 'Building: {pct}%',
  panelCancelBuild: 'Cancel',
  panelPopPaused: 'Paused at 100% — Build more Houses!',
  panelAge2Locked: 'Age 2',
  panelPlacingHint: 'Placing: {building} • Left-click: place • Shift+click: chain • Right/Esc: cancel',
  panelAttackMoveHint: 'Attack-Move (A) • Left-click: march & attack • Right/Esc: cancel',
  panelRallyHint: 'Right-click map to set rally point',
  panelResourceRemaining: 'Remaining: {remaining} / {total}',
  panelResourceHint: 'Select a Villager and right-click this node to gather',
  panelEnemyTag: 'Enemy',
  panelStatsLine: 'ATK {attack} • RNG {range}',
  victoryTitle: 'VICTORY!',
  defeatTitle: 'DEFEAT',
  victoryReasonTc: 'You destroyed all enemy Town Centers!',
  defeatReasonTc: 'Your last Town Center was destroyed.',
  defeatReasonSurrender: 'You surrendered the match.',
  playAgainBtn: 'Play Again',
  notify_insufficient_resources: 'Not enough resources!',
  notify_population_capped: 'Population cap reached — build more Houses!',
  notify_placement_blocked: 'Cannot build on this location!',
  notify_queue_full: 'Training queue is full (max 10)!',
  notify_requires_age_2: 'Requires Age 2!',
  notify_farm_occupied: 'This farm already has a worker!',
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
