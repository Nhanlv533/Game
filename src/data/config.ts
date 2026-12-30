export const SIMULATION_CONFIG = {
  tickRate: 20,
  maxDeltaMs: 250,
  defaultSeed: 20260101,
  minSpeed: 1,
  maxSpeed: 10,
  defaultSpeed: 1,
  quickSpeedSteps: [1, 2, 4, 8, 10] as const,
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
  /** Distance within which a unit blocked by an idle ally settles immediately without repathing. */
  crowdSettleRadius: 1.5,
  /** Monotonic improvement toward current waypoint required to reset no-progress counter (tiles). */
  netProgressEpsilon: 0.04,
  /** Ticks with zero monotonic progress while touching an idle/stalled ally before re-slotting or settling. */
  idleBlockSettleTicks: 20,
  /** Ticks with zero monotonic progress away from goal before attempting a repath. */
  stuckRepathTicks: 32,
  /** Maximum repath/re-slot attempts without advancing a waypoint before settling to idle. */
  maxRepathAttempts: 2,
  /** Max ticks to wait patiently behind an actively advancing ally (e.g. 1-tile chokepoint queue). */
  chokepointQueueGraceTicks: 180,
  /** Small boundary inset so unit circles never touch map edge coordinates 0 or 64. */
  mapEdgePadding: 0.35,
} as const;

export const SELECTION_CONFIG = {
  /** Screen pixel radius fallback (kept for legacy references; picking now uses tight sprite hitboxes). */
  pickRadiusPx: 18,
  /** Extra screen-pixel tolerance applied ONLY on right-click targeting of moving enemies/wildlife. */
  rightClickPickPaddingPx: 3,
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

export const EFFECT_CONFIG = {
  /** Hard cap on active world particles so 200-unit battles remain >= 50 FPS. */
  maxParticles: 90,
  /** Work animation cycle frequency (full lift-and-strike cycles per second). */
  workCycleHz: 2.1,
  /** Combat swing cycle frequency (strikes per second visual rhythm). */
  combatCycleHz: 2.4,
  /** Particle lifetime bounds in milliseconds. */
  particleLifetimeMs: 360,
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
