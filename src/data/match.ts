import type { AiDifficulty } from './ai';
import type { FogMode } from './vision';

export type { FogMode };
export type PlayerId = 0 | 1 | 2 | 3;

export type MapSizeId = 'small' | 'medium' | 'large' | 'huge';

export interface MapSizeSpec {
  readonly id: MapSizeId;
  readonly width: number;
  readonly height: number;
  readonly spawnMargin: number;
  readonly spawnClearRadius: number;
  readonly forestClusterPairs: number;
  readonly waterClusterPairs: number;
  readonly cliffClusterPairs: number;
  readonly extraMidResources: number;
  readonly lionPairs: number;
}

export const MAP_SIZE_SPECS: Record<MapSizeId, MapSizeSpec> = {
  small: {
    id: 'small',
    width: 48,
    height: 48,
    spawnMargin: 8,
    spawnClearRadius: 6,
    forestClusterPairs: 9,
    waterClusterPairs: 2,
    cliffClusterPairs: 2,
    extraMidResources: 0,
    lionPairs: 2,
  },
  medium: {
    id: 'medium',
    width: 64,
    height: 64,
    spawnMargin: 10,
    spawnClearRadius: 7,
    forestClusterPairs: 14,
    waterClusterPairs: 4,
    cliffClusterPairs: 4,
    extraMidResources: 1,
    lionPairs: 4,
  },
  large: {
    id: 'large',
    width: 96,
    height: 96,
    spawnMargin: 12,
    spawnClearRadius: 8,
    forestClusterPairs: 24,
    waterClusterPairs: 7,
    cliffClusterPairs: 7,
    extraMidResources: 3,
    lionPairs: 7,
  },
  huge: {
    id: 'huge',
    width: 128,
    height: 128,
    spawnMargin: 14,
    spawnClearRadius: 8,
    forestClusterPairs: 38,
    waterClusterPairs: 11,
    cliffClusterPairs: 11,
    extraMidResources: 5,
    lionPairs: 10,
  },
} as const;

export const MAP_SIZE_ORDER: readonly MapSizeId[] = ['small', 'medium', 'large', 'huge'];

export type PlayerColorId = 'blue' | 'red' | 'gold' | 'purple' | 'teal' | 'orange';

export interface PlayerColorPalette {
  readonly id: PlayerColorId;
  readonly css: string;
  readonly fill: number;
  readonly roof: number;
  readonly dark: number;
  readonly trim: number;
  readonly accent: number;
}

export const PLAYER_COLORS: Record<PlayerColorId, PlayerColorPalette> = {
  blue: {
    id: 'blue',
    css: '#3b82f6',
    fill: 0x3b82f6,
    roof: 0x2b6cb0,
    dark: 0x1e40af,
    trim: 0x93c5fd,
    accent: 0x60a5fa,
  },
  red: {
    id: 'red',
    css: '#ef4444',
    fill: 0xe74c3c,
    roof: 0xb91c1c,
    dark: 0x7f1d1d,
    trim: 0xfca5a5,
    accent: 0xf87171,
  },
  gold: {
    id: 'gold',
    css: '#eab308',
    fill: 0xeab308,
    roof: 0xb45309,
    dark: 0x78350f,
    trim: 0xfde047,
    accent: 0xfacc15,
  },
  purple: {
    id: 'purple',
    css: '#a855f7',
    fill: 0xa855f7,
    roof: 0x7e22ce,
    dark: 0x581c87,
    trim: 0xd8b4fe,
    accent: 0xc084fc,
  },
  teal: {
    id: 'teal',
    css: '#14b8a6',
    fill: 0x14b8a6,
    roof: 0x0f766e,
    dark: 0x115e59,
    trim: 0x99f6e4,
    accent: 0x2dd4bf,
  },
  orange: {
    id: 'orange',
    css: '#f97316',
    fill: 0xf97316,
    roof: 0xc2410c,
    dark: 0x7c2d12,
    trim: 0xfdba74,
    accent: 0xfb923c,
  },
} as const;

export const PLAYER_COLOR_ORDER: readonly PlayerColorId[] = [
  'blue',
  'red',
  'gold',
  'purple',
  'teal',
  'orange',
];

export type TeamSelection = 1 | 2 | 3 | 4 | 'ffa';

export interface PlayerSlotConfig {
  readonly playerId: PlayerId;
  readonly isHuman: boolean;
  readonly team: TeamSelection;
  readonly colorId: PlayerColorId;
  readonly difficulty: AiDifficulty;
}

export interface MatchConfig {
  readonly mapSize: MapSizeId;
  readonly seed: number;
  readonly globalDifficulty: AiDifficulty;
  readonly fogMode: FogMode;
  readonly players: readonly PlayerSlotConfig[];
}

export type MatchPresetId = '1v1' | '2v2' | '1v3' | 'ffa4';

export const MAX_BOT_COUNT = 3;
export const MIN_BOT_COUNT = 1;

/** Returns a numeric alliance group ID. FFA slots get distinct IDs so they fight everyone. */
export function resolveTeamGroup(slot: Pick<PlayerSlotConfig, 'playerId' | 'team'>): number {
  if (slot.team === 'ffa') {
    return 100 + slot.playerId;
  }
  return slot.team;
}

export function hasAtLeastTwoHostileTeams(
  players: readonly Pick<PlayerSlotConfig, 'playerId' | 'team'>[]
): boolean {
  const groups = new Set<number>();
  for (const slot of players) {
    groups.add(resolveTeamGroup(slot));
  }
  return groups.size >= 2;
}

export function createPresetMatchConfig(
  preset: MatchPresetId,
  difficulty: AiDifficulty = 'normal',
  mapSize: MapSizeId = 'medium',
  seed: number = 20260101,
  fogMode: FogMode = 'standard'
): MatchConfig {
  switch (preset) {
    case '1v1':
      return {
        mapSize,
        seed,
        globalDifficulty: difficulty,
        fogMode,
        players: [
          { playerId: 0, isHuman: true, team: 1, colorId: 'blue', difficulty },
          { playerId: 1, isHuman: false, team: 2, colorId: 'red', difficulty },
        ],
      };
    case '2v2':
      return {
        mapSize,
        seed,
        globalDifficulty: difficulty,
        fogMode,
        players: [
          { playerId: 0, isHuman: true, team: 1, colorId: 'blue', difficulty },
          { playerId: 1, isHuman: false, team: 1, colorId: 'teal', difficulty },
          { playerId: 2, isHuman: false, team: 2, colorId: 'red', difficulty },
          { playerId: 3, isHuman: false, team: 2, colorId: 'orange', difficulty },
        ],
      };
    case '1v3':
      return {
        mapSize,
        seed,
        globalDifficulty: difficulty,
        fogMode,
        players: [
          { playerId: 0, isHuman: true, team: 1, colorId: 'blue', difficulty },
          { playerId: 1, isHuman: false, team: 2, colorId: 'red', difficulty },
          { playerId: 2, isHuman: false, team: 2, colorId: 'gold', difficulty },
          { playerId: 3, isHuman: false, team: 2, colorId: 'purple', difficulty },
        ],
      };
    case 'ffa4':
      return {
        mapSize,
        seed,
        globalDifficulty: difficulty,
        fogMode,
        players: [
          { playerId: 0, isHuman: true, team: 'ffa', colorId: 'blue', difficulty },
          { playerId: 1, isHuman: false, team: 'ffa', colorId: 'red', difficulty },
          { playerId: 2, isHuman: false, team: 'ffa', colorId: 'gold', difficulty },
          { playerId: 3, isHuman: false, team: 'ffa', colorId: 'purple', difficulty },
        ],
      };
  }
}

export function createDefaultMatchConfig(seed: number = 20260101): MatchConfig {
  return createPresetMatchConfig('1v1', 'normal', 'medium', seed, 'standard');
}
