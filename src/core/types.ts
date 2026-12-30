import type { BuildingType } from '../data/buildings';
import type { PlayerId } from '../data/match';
import type { UnitType } from '../data/units';

export type { PlayerId };

/** Continuous floating-point coordinates on the logical tile grid. */
export interface GridPos {
  readonly x: number;
  readonly y: number;
}

/** Discrete integer tile coordinates on the map grid. */
export interface TilePos {
  readonly tx: number;
  readonly ty: number;
}

export type NotificationCode =
  | 'insufficient_resources'
  | 'population_capped'
  | 'placement_blocked'
  | 'queue_full'
  | 'requires_age_2'
  | 'farm_occupied'
  | 'age_queue_blocked'
  | 'age_2_reached'
  | 'player_eliminated'
  | 'you_eliminated_spectating';

export interface GameNotification {
  readonly playerId: PlayerId;
  readonly code: NotificationCode;
}

export type CoreSoundEventKind =
  | 'build_place'
  | 'build_complete'
  | 'train_complete'
  | 'melee_hit'
  | 'arrow_shot'
  | 'under_attack'
  | 'age_up';

export interface CoreSoundEvent {
  readonly kind: CoreSoundEventKind;
  readonly playerId: PlayerId;
  readonly pos?: GridPos;
}

export type MatchStatus = 'playing' | 'ended';
export type MatchEndReason = 'town_center_destroyed' | 'surrender';

export interface MatchOutcome {
  readonly status: MatchStatus;
  readonly winner: PlayerId | null;
  readonly winningTeam: number | null;
  readonly winnerPlayerIds: readonly PlayerId[];
  readonly reason: MatchEndReason | null;
}

/**
 * Unified command protocol shared by both human input and AI controller.
 */
export type Command =
  | { readonly type: 'move'; readonly playerId: PlayerId; readonly unitIds: readonly number[]; readonly target: GridPos }
  | { readonly type: 'attackMove'; readonly playerId: PlayerId; readonly unitIds: readonly number[]; readonly target: GridPos }
  | { readonly type: 'stop'; readonly playerId: PlayerId; readonly unitIds: readonly number[] }
  | { readonly type: 'gather'; readonly playerId: PlayerId; readonly unitIds: readonly number[]; readonly resourceId: number }
  | { readonly type: 'hunt'; readonly playerId: PlayerId; readonly unitIds: readonly number[]; readonly wildlifeId: number }
  | { readonly type: 'dropoff'; readonly playerId: PlayerId; readonly unitIds: readonly number[]; readonly buildingId: number }
  | {
      readonly type: 'build';
      readonly playerId: PlayerId;
      readonly unitIds: readonly number[];
      readonly buildingType: BuildingType;
      readonly tile: TilePos;
      /** When true (Shift-click placement), append to builders' construction queue instead of interrupting current build. */
      readonly queue?: boolean;
    }
  | { readonly type: 'assistBuild'; readonly playerId: PlayerId; readonly unitIds: readonly number[]; readonly buildingId: number }
  | { readonly type: 'repair'; readonly playerId: PlayerId; readonly unitIds: readonly number[]; readonly buildingId: number }
  | { readonly type: 'workFarm'; readonly playerId: PlayerId; readonly unitIds: readonly number[]; readonly buildingId: number }
  | { readonly type: 'cancelConstruction'; readonly playerId: PlayerId; readonly buildingId: number }
  | { readonly type: 'train'; readonly playerId: PlayerId; readonly buildingId: number; readonly unitType: UnitType }
  | { readonly type: 'cancelTrain'; readonly playerId: PlayerId; readonly buildingId: number; readonly queueIndex: number }
  | {
      readonly type: 'setRallyPoint';
      readonly playerId: PlayerId;
      readonly buildingId: number;
      readonly target: GridPos;
      readonly resourceId?: number | null;
    }
  | { readonly type: 'advanceAge'; readonly playerId: PlayerId; readonly buildingId: number }
  | { readonly type: 'cancelAdvanceAge'; readonly playerId: PlayerId; readonly buildingId: number }
  | {
      readonly type: 'attack';
      readonly playerId: PlayerId;
      readonly unitIds: readonly number[];
      readonly targetUnitId?: number;
      readonly targetBuildingId?: number;
      readonly targetWildlifeId?: number;
    }
  | { readonly type: 'surrender'; readonly playerId: PlayerId };
