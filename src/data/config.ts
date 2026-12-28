export const SIMULATION_CONFIG = {
  tickRate: 20,
  maxDeltaMs: 250,
  defaultSeed: 20260101,
} as const;

export const MAP_CONFIG = {
  width: 64,
  height: 64,
  spawns: [
    { tx: 10, ty: 53 },
    { tx: 53, ty: 10 },
  ] as const,
} as const;

export const ISO_CONFIG = {
  tileWidth: 64,
  tileHeight: 32,
} as const;

export const CAMERA_CONFIG = {
  minZoom: 0.4,
  maxZoom: 2.2,
  defaultZoom: 1.0,
  zoomStepFactor: 1.15,
  panSpeedPxPerSec: 680,
  edgeScrollMarginPx: 24,
  edgeScrollEnabledByDefault: false,
  worldMarginPx: 140,
  dragThresholdPx: 6,
} as const;

export const MAP_GEN_CONFIG = {
  spawnClearRadius: 7,
  forestClusterPairs: 14,
  waterClusterPairs: 4,
  cliffClusterPairs: 4,
  clusterMinRadius: 2,
  clusterMaxRadius: 4,
} as const;

export const MOVEMENT_CONFIG = {
  /** Spacing between adjacent unit goal slots in a group move formation (tiles). */
  formationSpacing: 0.92,
  /** Spatial hash cell size in tiles for neighbor lookup. */
  spatialCellSize: 2,
  /** Extra spacing beyond r_i + r_j while moving to keep units from rubbing tightly. */
  movingSeparationPadding: 0.05,
  /** Maximum separation displacement applied per tick (tiles). */
  maxSeparationStep: 0.14,
  /** Fraction of overlap resolved per tick when units physically touch. */
  separationStiffness: 0.48,
  /** Distance to an intermediate waypoint to advance to the next waypoint (tiles). */
  waypointArrivalDist: 0.36,
  /** Distance to final goal to stop cleanly in idle state (tiles). */
  finalArrivalDist: 0.12,
  /** Distance within which a unit blocked by an idle ally at its goal may settle cleanly. */
  crowdSettleRadius: 1.35,
  /** Ticks with minimal progress near goal before settling to avoid endless jostling. */
  crowdSettleTicks: 14,
  /** Ticks with minimal progress far from goal before attempting a fresh A* repath. */
  stuckRepathTicks: 32,
  /** Minimum distance progress per tick considered "making progress" (tiles). */
  progressEpsilon: 0.008,
  /** Small boundary inset so unit circles never touch map edge coordinates 0 or 64. */
  mapEdgePadding: 0.35,
} as const;

export const SELECTION_CONFIG = {
  /** Screen pixel radius around a unit's rendered position for single-click picking. */
  pickRadiusPx: 18,
  /** Max time between clicks (ms) to trigger double-click same-type selection. */
  doubleClickMs: 320,
  selectionRingColor: 0x55efc4,
  selectionRingAlpha: 0.95,
  boxFillColor: 0x55efc4,
  boxFillAlpha: 0.14,
  boxStrokeColor: 0x55efc4,
  boxStrokeAlpha: 0.9,
  moveMarkerColor: 0x55efc4,
  moveMarkerDurationMs: 420,
} as const;

export const TERRAIN_VISUAL_CONFIG = {
  backgroundColor: '#121922',
  gridLineColor: 'rgba(18, 28, 22, 0.28)',
  grassLight: '#5a824a',
  grassDark: '#527843',
  forestGround: '#406337',
  forestCanopyDark: '#234525',
  forestCanopyLight: '#315e32',
  forestTrunk: '#5c3f29',
  waterDeep: '#286485',
  waterShallow: '#31769c',
  waterRipple: 'rgba(180, 228, 250, 0.35)',
  cliffTop: '#85827a',
  cliffSideLeft: '#64615b',
  cliffSideRight: '#504e49',
  cliffHighlight: '#a3a097',
  hoverFillColor: 0xffffff,
  hoverFillAlpha: 0.18,
  hoverStrokeColor: 0xfff3b0,
  hoverStrokeAlpha: 0.9,
  selectedFillColor: 0xf4d03f,
  selectedFillAlpha: 0.36,
  selectedStrokeColor: 0xffe066,
  selectedStrokeAlpha: 1.0,
  canvasTopPadding: 32,
  canvasBottomPadding: 32,
} as const;
