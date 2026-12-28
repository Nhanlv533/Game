/**
 * Deterministic seeded PRNG (Mulberry32) for reproducible map generation and simulation.
 */
export class SeededRng {
  readonly initialSeed: number;
  private state: number;

  constructor(seed: number) {
    const normalized = seed >>> 0;
    this.initialSeed = normalized;
    this.state = normalized;
  }

  /** Returns a deterministic float in [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let value = this.state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns a deterministic integer in [minInclusive, maxExclusive). */
  nextInt(minInclusive: number, maxExclusive: number): number {
    if (!Number.isInteger(minInclusive) || !Number.isInteger(maxExclusive)) {
      throw new RangeError('Bounds for nextInt must be integers.');
    }
    if (maxExclusive <= minInclusive) {
      throw new RangeError('maxExclusive must be greater than minInclusive.');
    }
    return minInclusive + Math.floor(this.next() * (maxExclusive - minInclusive));
  }

  /** Returns a deterministic float in [min, max). */
  nextFloat(min: number, max: number): number {
    if (max <= min) {
      throw new RangeError('max must be greater than min.');
    }
    return min + this.next() * (max - min);
  }

  /** Exposes current internal uint32 state for diagnostics or replay snapshots. */
  getState(): number {
    return this.state;
  }
}
