import { describe, expect, it } from 'vitest';
import { GameMap, GameWorld, parseResourceCheatCommand } from '../../src/core';
import { CHEAT_RESOURCE_CONFIG, STARTING_RESOURCES } from '../../src/data/resources';

function makeTestWorld(): GameWorld {
  const tiles = Array.from({ length: 16 * 16 }, () => 'grass' as const);
  const map = new GameMap(
    16,
    16,
    777,
    [
      { tx: 4, ty: 4 },
      { tx: 11, ty: 11 },
    ],
    tiles
  );
  return new GameWorld(map, 777);
}

describe('In-match resource cheat commands (food+, wood+, gold+, stone+, all+)', () => {
  it('parses all 5 commands case-insensitively with optional whitespace around +', () => {
    expect(parseResourceCheatCommand('food+1000')).toEqual({
      ok: true,
      target: 'food',
      amount: 1000,
    });
    expect(parseResourceCheatCommand('WOOD + 500')).toEqual({
      ok: true,
      target: 'wood',
      amount: 500,
    });
    expect(parseResourceCheatCommand('  Gold+250  ')).toEqual({
      ok: true,
      target: 'gold',
      amount: 250,
    });
    expect(parseResourceCheatCommand('stone +1')).toEqual({
      ok: true,
      target: 'stone',
      amount: 1,
    });
    expect(parseResourceCheatCommand('ALL + 100000')).toEqual({
      ok: true,
      target: 'all',
      amount: CHEAT_RESOURCE_CONFIG.maxAmount,
    });
  });

  it('rejects empty input, invalid resource names, decimals, zero, negative, and out-of-range values', () => {
    expect(parseResourceCheatCommand('   ')).toEqual({ ok: false, error: 'empty' });
    expect(parseResourceCheatCommand('food-500')).toEqual({ ok: false, error: 'invalid_syntax' });
    expect(parseResourceCheatCommand('meat+500')).toEqual({ ok: false, error: 'invalid_syntax' });
    expect(parseResourceCheatCommand('food 500')).toEqual({ ok: false, error: 'invalid_syntax' });
    expect(parseResourceCheatCommand('food+')).toEqual({ ok: false, error: 'invalid_syntax' });

    expect(parseResourceCheatCommand('food+0')).toEqual({ ok: false, error: 'out_of_range' });
    expect(parseResourceCheatCommand('wood+-100')).toEqual({ ok: false, error: 'out_of_range' });
    expect(parseResourceCheatCommand('gold+12.5')).toEqual({ ok: false, error: 'out_of_range' });
    expect(parseResourceCheatCommand('stone+100001')).toEqual({ ok: false, error: 'out_of_range' });
    expect(parseResourceCheatCommand('all+1e4')).toEqual({ ok: false, error: 'out_of_range' });
  });

  it('grants resources to the target player only while preserving exact accounting conservation', () => {
    const world = makeTestWorld();
    const initialGrand = { ...world.getResourceAccounting().grandTotal };

    expect(world.grantCheatResources(0, 'food', 1000)).toBe(true);
    expect(world.grantCheatResources(0, 'wood', 300)).toBe(true);
    expect(world.grantCheatResources(0, 'all', 250)).toBe(true);

    // Invalid bounds are rejected safely
    expect(world.grantCheatResources(0, 'gold', 0)).toBe(false);
    expect(world.grantCheatResources(0, 'stone', CHEAT_RESOURCE_CONFIG.maxAmount + 1)).toBe(false);

    // Player 0 received exact totals; Player 1 (AI) was untouched
    expect(world.getPlayerResources(0)).toEqual({
      wood: STARTING_RESOURCES.wood + 550,
      food: STARTING_RESOURCES.food + 1250,
      gold: STARTING_RESOURCES.gold + 250,
      stone: STARTING_RESOURCES.stone + 250,
    });
    expect(world.getPlayerResources(1)).toEqual(STARTING_RESOURCES);

    // Accounting transparently records cheatGranted so conservation grandTotal stays invariant
    const acc = world.getResourceAccounting();
    expect(acc.cheatGranted).toEqual({
      wood: 550,
      food: 1250,
      gold: 250,
      stone: 250,
    });
    expect(acc.grandTotal).toEqual(initialGrand);
  });
});
