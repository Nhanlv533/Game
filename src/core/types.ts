export type PlayerId = 0 | 1;

/** Continuous floating-point coordinates on the logical tile grid. */
export interface GridPos {
  readonly x: number;
  readonly y: number;
}

/** Discrete integer tile coordinates on the 64x64 map grid. */
export interface TilePos {
  readonly tx: number;
  readonly ty: number;
}

/**
 * Unified command protocol shared by both human input and AI controller.
 */
export type Command =
  | { readonly type: 'move'; readonly playerId: PlayerId; readonly unitIds: readonly number[]; readonly target: GridPos }
  | { readonly type: 'attackMove'; readonly playerId: PlayerId; readonly unitIds: readonly number[]; readonly target: GridPos }
  | { readonly type: 'stop'; readonly playerId: PlayerId; readonly unitIds: readonly number[] }
  | { readonly type: 'gather'; readonly playerId: PlayerId; readonly unitIds: readonly number[]; readonly resourceId: number }
  | { readonly type: 'dropoff'; readonly playerId: PlayerId; readonly unitIds: readonly number[]; readonly buildingId: number }
  | { readonly type: 'build'; readonly playerId: PlayerId; readonly unitIds: readonly number[]; readonly buildingType: string; readonly tile: TilePos }
  | { readonly type: 'repair'; readonly playerId: PlayerId; readonly unitIds: readonly number[]; readonly buildingId: number }
  | { readonly type: 'cancelConstruction'; readonly playerId: PlayerId; readonly buildingId: number }
  | { readonly type: 'train'; readonly playerId: PlayerId; readonly buildingId: number; readonly unitType: string }
  | { readonly type: 'cancelTrain'; readonly playerId: PlayerId; readonly buildingId: number; readonly queueIndex: number }
  | { readonly type: 'setRallyPoint'; readonly playerId: PlayerId; readonly buildingId: number; readonly target: GridPos }
  | { readonly type: 'advanceAge'; readonly playerId: PlayerId; readonly buildingId: number }
  | { readonly type: 'attack'; readonly playerId: PlayerId; readonly unitIds: readonly number[]; readonly targetId: number };
