import { describe, expect, it } from 'vitest';
import { FixedClock } from '../../src/core/clock';
import { SIMULATION_CONFIG } from '../../src/data/config';

describe('FixedClock', () => {
  it('runs exactly 20 ticks per simulated second regardless of frame rate', () => {
    const clock60 = new FixedClock(SIMULATION_CONFIG.tickRate);
    const ticks60: number[] = [];
    for (let frame = 0; frame < 60; frame += 1) {
      clock60.advance(1000 / 60, (tick) => ticks60.push(tick));
    }

    const clock30 = new FixedClock(SIMULATION_CONFIG.tickRate);
    const ticks30: number[] = [];
    for (let frame = 0; frame < 30; frame += 1) {
      clock30.advance(1000 / 30, (tick) => ticks30.push(tick));
    }

    // Account for floating point residual of 60 * (1000/60) or 30 * (1000/30)
    clock60.advance(0.01, (tick) => ticks60.push(tick));
    clock30.advance(0.01, (tick) => ticks30.push(tick));

    expect(ticks60.length).toBe(20);
    expect(ticks30.length).toBe(20);
    expect(clock60.getTick()).toBe(20);
    expect(clock30.getTick()).toBe(20);
  });

  it('passes fixed dtSec to callback and clamps large lag spikes', () => {
    const clock = new FixedClock(20, 250);
    const dts: number[] = [];

    const stepped = clock.advance(5000, (_tick, dtSec) => {
      dts.push(dtSec);
    });

    expect(stepped).toBe(5);
    expect(dts).toEqual([0.05, 0.05, 0.05, 0.05, 0.05]);
  });

  it('ignores zero, negative, or non-finite deltas', () => {
    const clock = new FixedClock(20);
    expect(clock.advance(0, () => {})).toBe(0);
    expect(clock.advance(-50, () => {})).toBe(0);
    expect(clock.advance(Number.NaN, () => {})).toBe(0);
    expect(clock.getTick()).toBe(0);
  });

  it('computes interpolation alpha and resets cleanly', () => {
    const clock = new FixedClock(20);
    clock.advance(25, () => {});
    expect(clock.getTick()).toBe(0);
    expect(clock.getAlpha()).toBeCloseTo(0.5, 5);

    clock.reset();
    expect(clock.getTick()).toBe(0);
    expect(clock.getAlpha()).toBe(0);
  });

  it('scales simulated ticks accurately with speedMultiplier from x1 to x10', () => {
    for (const speed of [1, 2, 5, 10]) {
      const clock = new FixedClock(20);
      let count = 0;
      for (let frame = 0; frame < 60; frame += 1) {
        clock.advance(1000 / 60, () => {
          count += 1;
        }, speed);
      }
      clock.advance(0.01, () => {
        count += 1;
      }, speed);
      expect(count).toBe(20 * speed);
    }

    const clock = new FixedClock(20);
    expect(clock.advance(100, () => {}, 0)).toBe(0);
    expect(clock.advance(100, () => {}, -2)).toBe(0);
  });
});
