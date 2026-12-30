import { CHEAT_RESOURCE_CONFIG, type ResourceType } from '../data/resources';

export type CheatResourceTarget = ResourceType | 'all';

export type CheatCommandParseResult =
  | {
      readonly ok: true;
      readonly target: CheatResourceTarget;
      readonly amount: number;
    }
  | {
      readonly ok: false;
      readonly error: 'empty' | 'invalid_syntax' | 'out_of_range';
    };

const VALID_TARGETS: ReadonlySet<string> = new Set<CheatResourceTarget>([
  'food',
  'wood',
  'gold',
  'stone',
  'all',
]);

/**
 * Pure parser for in-match AoE-style resource cheat commands:
 *   food+1000, wood+500, gold+500, stone+500, all+500
 * Case-insensitive, allows optional whitespace around '+', requires a positive integer
 * within [CHEAT_RESOURCE_CONFIG.minAmount, CHEAT_RESOURCE_CONFIG.maxAmount].
 */
export function parseResourceCheatCommand(raw: string): CheatCommandParseResult {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: 'empty' };
  }

  const match = /^([a-zA-Z]+)\s*\+\s*([^\s]+)$/.exec(trimmed);
  if (!match) {
    return { ok: false, error: 'invalid_syntax' };
  }

  const targetRaw = match[1]!.toLowerCase();
  const amountRaw = match[2]!;
  if (!VALID_TARGETS.has(targetRaw)) {
    return { ok: false, error: 'invalid_syntax' };
  }

  // Reject decimals, signs, scientific notation, or trailing non-digits
  if (!/^\d+$/.test(amountRaw)) {
    return { ok: false, error: 'out_of_range' };
  }

  const amount = Number(amountRaw);
  if (
    !Number.isSafeInteger(amount) ||
    amount < CHEAT_RESOURCE_CONFIG.minAmount ||
    amount > CHEAT_RESOURCE_CONFIG.maxAmount
  ) {
    return { ok: false, error: 'out_of_range' };
  }

  return {
    ok: true,
    target: targetRaw as CheatResourceTarget,
    amount,
  };
}
