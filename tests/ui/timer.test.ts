import { describe, expect, it } from 'vitest';
import { formatMatchTime } from '../../src/ui/MapHud';

describe('Match Timer Formatting (formatMatchTime)', () => {
  it('formats zero, negative, and sub-hour durations as MM:SS', () => {
    expect(formatMatchTime(0)).toBe('00:00');
    expect(formatMatchTime(-5)).toBe('00:00');
    expect(formatMatchTime(9.9)).toBe('00:09');
    expect(formatMatchTime(65)).toBe('01:05');
    expect(formatMatchTime(324)).toBe('05:24');
    expect(formatMatchTime(3599)).toBe('59:59');
  });

  it('switches cleanly to HH:MM:SS at and above 60 minutes', () => {
    expect(formatMatchTime(3600)).toBe('01:00:00');
    expect(formatMatchTime(3661)).toBe('01:01:01');
    expect(formatMatchTime(7509)).toBe('02:05:09');
  });
});
