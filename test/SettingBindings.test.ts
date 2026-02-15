import { describe, expect, it } from 'vitest';

import {
  GLOBAL_SETTING_INPUT_MAP,
  LOCAL_ENEMY_INPUT_MAP,
  LOCAL_OBSTACLE_INPUT_MAP,
  OTHER_SETTING_INPUT_MAP,
  SETTING_INPUT_IDS,
  UI_GLOBAL_SETTING_BINDINGS,
  UI_LOCAL_ENEMY_OVERRIDE_BINDINGS,
  UI_LOCAL_OBSTACLE_OVERRIDE_BINDINGS
} from '../src/client/config/SettingBindings.js';

describe('SettingBindings', () => {
  it('contains all mapped setting ids without duplicates', () => {
    const mapped = [
      ...Object.keys(GLOBAL_SETTING_INPUT_MAP),
      ...Object.keys(LOCAL_ENEMY_INPUT_MAP),
      ...Object.keys(LOCAL_OBSTACLE_INPUT_MAP),
      ...Object.keys(OTHER_SETTING_INPUT_MAP),
      'input-cell-size',
      'input-tiles-w',
      'input-tiles-h',
      'input-size-w-px',
      'input-size-h-px',
      'input-global-enemy-w-px',
      'input-global-enemy-h-px',
      'input-local-enemy-w-px',
      'input-local-enemy-h-px',
      'input-player-w-px',
      'input-player-h-px',
      'input-wall-w-px',
      'input-wall-h-px',
      'input-spike-w-px',
      'input-spike-h-px',
      'input-exit-w-px',
      'input-exit-h-px'
    ];

    const uniqueMapped = new Set(mapped);
    const uniqueIds = new Set(SETTING_INPUT_IDS);

    expect(uniqueIds.size).toBe(SETTING_INPUT_IDS.length);
    expect(uniqueIds).toEqual(uniqueMapped);
  });

  it('tracks key extensibility controls', () => {
    expect(SETTING_INPUT_IDS).toContain('input-global-enemy-behavior');
    expect(SETTING_INPUT_IDS).toContain('input-player-behavior');
    expect(SETTING_INPUT_IDS).toContain('input-world-gravity-y');
    expect(SETTING_INPUT_IDS).toContain('input-size-w-px');
    expect(SETTING_INPUT_IDS).toContain('input-player-paint-decay');
    expect(SETTING_INPUT_IDS).toContain('input-enemy-trail-duration');
    expect(SETTING_INPUT_IDS).toContain('input-goal-range-lower');
    expect(SETTING_INPUT_IDS).toContain('input-goal-range-upper');
    expect(SETTING_INPUT_IDS).toContain('input-exit-rule-mode');
    expect(SETTING_INPUT_IDS).not.toContain('input-goal-composition');
  });

  it('keeps UI binding tuples consistent with source maps', () => {
    UI_GLOBAL_SETTING_BINDINGS.forEach(([id, key]) => {
      expect(GLOBAL_SETTING_INPUT_MAP[id] ?? OTHER_SETTING_INPUT_MAP[id]).toBe(key);
    });

    UI_LOCAL_ENEMY_OVERRIDE_BINDINGS.forEach(([id, key]) => {
      expect(LOCAL_ENEMY_INPUT_MAP[id]).toBe(key);
    });

    UI_LOCAL_OBSTACLE_OVERRIDE_BINDINGS.forEach(([id, key]) => {
      expect(LOCAL_OBSTACLE_INPUT_MAP[id]).toBe(key);
    });
  });
});
