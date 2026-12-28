export const SIMULATION_CONFIG = {
  tickRate: 20,
  maxDeltaMs: 250,
  defaultSeed: 20260101,
} as const;

export const MAP_CONFIG = {
  width: 64,
  height: 64,
} as const;

export const BOOT_RENDER_CONFIG = {
  backgroundColor: '#16202a',
  cardFillColor: 0x1e2d3d,
  cardBorderColor: 0xd4ac0d,
  diamondFillColor: 0x2e86c1,
  diamondStrokeColor: 0xf4d03f,
  titleColor: '#f7dc6f',
  textColor: '#ecf0f1',
  mutedTextColor: '#95a5a6',
  stageNumber: 0,
} as const;
