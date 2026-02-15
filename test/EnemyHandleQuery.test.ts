import { describe, expect, it } from 'vitest';

import {
  resolveHandleSearchDistance,
  resolveHandleSearchDistanceWithOverrides
} from '../src/client/systems/editor/EnemyHandleQuery.js';
import { DEFAULT_LEVEL_SETTINGS } from '../src/client/utils/Constants.js';

const GRID_SIZE = 40;

describe('EnemyHandleQuery', () => {
  it('uses global tuning distances when overrides are smaller', () => {
    const globalDistance = resolveHandleSearchDistance(DEFAULT_LEVEL_SETTINGS, GRID_SIZE);
    const distance = resolveHandleSearchDistanceWithOverrides(DEFAULT_LEVEL_SETTINGS, GRID_SIZE, 2);

    expect(distance).toBe(globalDistance);
  });

  it('expands handle search when enemy-specific overrides exceed globals', () => {
    const globalDistance = resolveHandleSearchDistance(DEFAULT_LEVEL_SETTINGS, GRID_SIZE);
    const distance = resolveHandleSearchDistanceWithOverrides(DEFAULT_LEVEL_SETTINGS, GRID_SIZE, 50);

    expect(distance).toBeGreaterThan(globalDistance);
  });
});
