import { describe, expect, it } from 'vitest';

import {
  resolveEnemyRuntimeConfig,
  resolveEnemyTuningCells,
  resolveEnemyTuningDistances
} from '../src/client/ai/EnemyTuning.js';
import { DEFAULT_LEVEL_SETTINGS } from '../src/client/utils/Constants.js';

import type { EnemyData, LevelSettings } from '../src/client/types/domain.js';

function createSettings(): LevelSettings {
  return {
    ...DEFAULT_LEVEL_SETTINGS,
    targetThresholds: [...DEFAULT_LEVEL_SETTINGS.targetThresholds],
    sightWidth: 6,
    sightHeight: 5,
    chaseWidth: 8,
    chaseHeight: 7,
    wanderRadius: 4
  };
}

describe('EnemyTuning', () => {
  it('resolves cell-based enemy tuning with enemy overrides first', () => {
    const settings = createSettings();
    const enemy: EnemyData = {
      x: 100,
      y: 120,
      sightWidth: 2,
      chaseHeight: 3,
      wanderRadius: 9
    };

    const tuning = resolveEnemyTuningCells(enemy, settings);

    expect(tuning).toEqual({
      sightWidth: 2,
      sightHeight: 5,
      chaseWidth: 8,
      chaseHeight: 3,
      wanderRadius: 9
    });
  });

  it('uses hardcoded runtime-safe minimum defaults when tuning dimensions are missing', () => {
    const settings = {
      sightWidth: undefined,
      sightHeight: undefined,
      chaseWidth: undefined,
      chaseHeight: undefined,
      wanderRadius: 4
    } as unknown as Parameters<typeof resolveEnemyTuningCells>[1];

    const tuning = resolveEnemyTuningCells({ x: 0, y: 0 }, settings);
    expect(tuning.sightWidth).toBe(4);
    expect(tuning.sightHeight).toBe(4);
    expect(tuning.chaseWidth).toBe(6);
    expect(tuning.chaseHeight).toBe(6);
  });

  it('converts cell tunings into runtime pixel distances consistently', () => {
    const settings = createSettings();
    const enemy: EnemyData = {
      x: 200,
      y: 300,
      sightWidth: 2,
      sightHeight: 3,
      chaseWidth: 4,
      chaseHeight: 5,
      wanderRadius: 6
    };
    const distances = resolveEnemyTuningDistances(enemy, settings, 40);
    const runtime = resolveEnemyRuntimeConfig(enemy, settings, 40);

    expect(distances.sightWidthDistance).toBe(100);
    expect(distances.sightHeightDistance).toBe(140);
    expect(distances.chaseWidthDistance).toBe(180);
    expect(distances.chaseHeightDistance).toBe(220);
    expect(distances.wanderDistance).toBe(240);

    expect(runtime).toEqual({
      sightWidth: 100,
      sightHeight: 140,
      chaseWidth: 180,
      chaseHeight: 220,
      wanderRadius: 240
    });
  });
});
