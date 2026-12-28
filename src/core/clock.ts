import { SIMULATION_CONFIG } from '../data/config';

/**
 * Fixed-timestep simulation accumulator decoupled from rendering FPS.
 */
export class FixedClock {
  readonly tickRate: number;
  readonly tickDurationMs: number;
  readonly tickDurationSec: number;
  readonly maxDeltaMs: number;

  private accumulatorMs = 0;
  private tick = 0;

  constructor(
    tickRate: number = SIMULATION_CONFIG.tickRate,
    maxDeltaMs: number = SIMULATION_CONFIG.maxDeltaMs
  ) {
    if (tickRate <= 0) {
      throw new RangeError('tickRate must be positive.');
    }
    if (maxDeltaMs <= 0) {
      throw new RangeError('maxDeltaMs must be positive.');
    }
    this.tickRate = tickRate;
    this.tickDurationMs = 1000 / tickRate;
    this.tickDurationSec = 1 / tickRate;
    this.maxDeltaMs = maxDeltaMs;
  }

  /**
   * Advances simulation by frame deltaMs (scaled by speedMultiplier), invoking onTick for each fixed step.
   * Raw frame delta is clamped to maxDeltaMs before scaling so high speeds stay accurate at 30-60 FPS
   * while tab-switch stalls remain bounded.
   */
  advance(
    deltaMs: number,
    onTick: (tick: number, dtSec: number) => void,
    speedMultiplier: number = 1
  ): number {
    if (!Number.isFinite(deltaMs) || deltaMs <= 0 || !Number.isFinite(speedMultiplier) || speedMultiplier <= 0) {
      return 0;
    }

    const clampedRawDelta = Math.min(deltaMs, this.maxDeltaMs);
    this.accumulatorMs += clampedRawDelta * speedMultiplier;

    let stepped = 0;
    while (this.accumulatorMs >= this.tickDurationMs) {
      this.accumulatorMs -= this.tickDurationMs;
      this.tick += 1;
      stepped += 1;
      onTick(this.tick, this.tickDurationSec);
    }

    return stepped;
  }

  getTick(): number {
    return this.tick;
  }

  /** Interpolation fraction [0, 1) within the current tick for smooth rendering. */
  getAlpha(): number {
    return this.accumulatorMs / this.tickDurationMs;
  }

  reset(): void {
    this.accumulatorMs = 0;
    this.tick = 0;
  }
}
