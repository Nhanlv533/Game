import { describe, expect, it } from 'vitest';
import { SeededRng } from '../../src/core/rng';

describe('SeededRng', () => {
  it('produces identical sequences for the same seed', () => {
    const a = new SeededRng(123456);
    const b = new SeededRng(123456);

    const seqA = Array.from({ length: 20 }, () => a.next());
    const seqB = Array.from({ length: 20 }, () => b.next());

    expect(seqA).toEqual(seqB);
  });

  it('produces different sequences for different seeds', () => {
    const a = new SeededRng(1);
    const b = new SeededRng(2);

    const seqA = Array.from({ length: 10 }, () => a.next());
    const seqB = Array.from({ length: 10 }, () => b.next());

    expect(seqA).not.toEqual(seqB);
  });

  it('returns values within [0, 1) and integers within [min, max)', () => {
    const rng = new SeededRng(987654321);

    for (let i = 0; i < 200; i += 1) {
      const value = rng.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);

      const intVal = rng.nextInt(5, 10);
      expect(Number.isInteger(intVal)).toBe(true);
      expect(intVal).toBeGreaterThanOrEqual(5);
      expect(intVal).toBeLessThan(10);
    }
  });

  it('throws on invalid bounds', () => {
    const rng = new SeededRng(42);
    expect(() => rng.nextInt(5, 5)).toThrow(RangeError);
    expect(() => rng.nextInt(1.5, 5)).toThrow(RangeError);
    expect(() => rng.nextFloat(10, 2)).toThrow(RangeError);
  });
});
