import { describe, expect, it } from 'vitest';

import {
  normalizeEnemyOverrideValue,
  normalizeSettingValue
} from '../src/client/managers/level/LevelSchema.js';
import { DEFAULT_LEVEL_SETTINGS } from '../src/client/utils/Constants.js';

import type { LevelSettings } from '../src/client/types/domain.js';

function createSettings(): LevelSettings {
  return {
    ...DEFAULT_LEVEL_SETTINGS,
    targetThresholds: [...DEFAULT_LEVEL_SETTINGS.targetThresholds],
    goalComposition: DEFAULT_LEVEL_SETTINGS.goalComposition.map((entry) => ({ ...entry }))
  };
}

describe('LevelSchema setting normalization', () => {
  it('clamps bounded numeric settings during incremental updates', () => {
    const settings = createSettings();

    expect(normalizeSettingValue('targetPercent', 999, settings)).toBe(100);
    expect(normalizeSettingValue('targetPercent', -8, settings)).toBe(0);
    expect(normalizeSettingValue('playerAirControl', 2, settings)).toBe(1);
    expect(normalizeSettingValue('playerAirControl', -2, settings)).toBe(0);
    expect(normalizeSettingValue('enemyWidthScale', 0.01, settings)).toBe(0.1);
    expect(normalizeSettingValue('enemyHeightScale', 99, settings)).toBe(10);
    expect(normalizeSettingValue('wanderRadius', 999, settings)).toBe(200);
    expect(normalizeSettingValue('worldGravityY', 99999, settings)).toBe(5000);
    expect(normalizeSettingValue('projectileSpeed', 10, settings)).toBe(50);
    expect(normalizeSettingValue('enemyJumpCooldownMs', -20, settings)).toBe(0);
    expect(normalizeSettingValue('playerPaintDuration', 9999, settings)).toBe(300);
    expect(normalizeSettingValue('enemyTrailDuration', 0, settings)).toBe(0.1);
  });

  it('keeps previous values when unsupported strings are provided', () => {
    const settings = createSettings();

    expect(normalizeSettingValue('enemyBehaviorType', 'unsupported-behavior', settings)).toBe(
      settings.enemyBehaviorType
    );
    expect(normalizeSettingValue('playerBehaviorType', 'unsupported-player', settings)).toBe(
      settings.playerBehaviorType
    );
    expect(normalizeSettingValue('physicsEngine', 'unsupported-engine', settings)).toBe(
      settings.physicsEngine
    );
    expect(normalizeSettingValue('goalTeam', 'unsupported-team', settings)).toBe(settings.goalTeam);
  });

  it('validates color inputs and falls back on malformed values', () => {
    const settings = createSettings();

    expect(normalizeSettingValue('playerColor', '#00ff00', settings)).toBe('#00ff00');
    expect(normalizeSettingValue('enemyColor', '#zzzzzz', settings)).toBe(settings.enemyColor);
    expect(normalizeSettingValue('wallColorDefault', '#111111', settings)).toBe('#111111');
    expect(normalizeSettingValue('spikeColorDefault', '#zzzzzz', settings)).toBe(settings.spikeColorDefault);
    expect(normalizeSettingValue('bombColorDefault', '#ff00aa', settings)).toBe('#ff00aa');
  });

  it('normalizes paint persistence toggles as booleans', () => {
    const settings = createSettings();

    expect(normalizeSettingValue('playerPaintDecay', true, settings)).toBe(true);
    expect(normalizeSettingValue('enemyTrailDecay', false, settings)).toBe(false);
    expect(normalizeSettingValue('playerPaintDecay', 'yes', settings)).toBe(settings.playerPaintDecay);
  });

  it('normalizes bomb default settings with supported ranges and modes', () => {
    const settings = createSettings();

    expect(normalizeSettingValue('bombDelayedDefault', true, settings)).toBe(true);
    expect(normalizeSettingValue('bombDelaySecondsDefault', -10, settings)).toBe(0.1);
    expect(normalizeSettingValue('bombDelaySecondsDefault', 80, settings)).toBe(30);
    expect(normalizeSettingValue('bombFreezeSecondsDefault', -4, settings)).toBe(0);
    expect(normalizeSettingValue('bombFreezeSecondsDefault', 99, settings)).toBe(15);
    expect(normalizeSettingValue('bombSprayRadiusTilesDefault', -2, settings)).toBe(0);
    expect(normalizeSettingValue('bombSprayRadiusTilesDefault', 9, settings)).toBe(4);
    expect(normalizeSettingValue('bombSingleUseDefault', false, settings)).toBe(false);
    expect(normalizeSettingValue('bombPaintDecayDefault', true, settings)).toBe(true);
    expect(normalizeSettingValue('bombPaintDurationDefault', 0, settings)).toBe(0.1);
    expect(normalizeSettingValue('bombPaintDurationDefault', 999, settings)).toBe(300);
    expect(normalizeSettingValue('bombFadeModeDefault', 'team', settings)).toBe('team');
    expect(normalizeSettingValue('bombFadeModeDefault', 'invalid-mode', settings)).toBe(
      settings.bombFadeModeDefault
    );
  });

  it('normalizes multi-threshold goal inputs and bounds values', () => {
    const settings = createSettings();
    const seeded = { ...settings, targetThresholds: [10, 20], targetPercent: 20 };

    expect(normalizeSettingValue('targetThresholds', '10, 45, 120, -5', settings)).toEqual([0, 10, 45, 100]);
    expect(normalizeSettingValue('targetThresholds', [20, 20, 5], settings)).toEqual([5, 20]);
    expect(normalizeSettingValue('targetThresholds', 'invalid', seeded)).toEqual([10, 20]);
  });

  it('normalizes inclusive goal range bounds and exit rule mode', () => {
    const settings = createSettings();

    expect(normalizeSettingValue('goalRangeLowerPercent', -5, settings)).toBe(0);
    expect(normalizeSettingValue('goalRangeUpperPercent', 999, settings)).toBe(100);
    expect(
      normalizeSettingValue('goalRangeLowerPercent', 90, {
        ...settings,
        goalRangeLowerPercent: 20,
        goalRangeUpperPercent: 70
      })
    ).toBe(70);
    expect(
      normalizeSettingValue('goalRangeUpperPercent', 10, {
        ...settings,
        goalRangeLowerPercent: 30,
        goalRangeUpperPercent: 80
      })
    ).toBe(30);
    expect(normalizeSettingValue('exitRuleMode', 'closed-outside-range', settings)).toBe(
      'closed-outside-range'
    );
    expect(normalizeSettingValue('exitRuleMode', 'unsupported-exit-rule', settings)).toBe(
      settings.exitRuleMode
    );
  });

  it('normalizes goal-composition inputs from text or object arrays', () => {
    const settings = createSettings();

    expect(normalizeSettingValue('goalComposition', 'enemy:20, player:15', settings)).toEqual([
      { color: '#ff4757', percent: 20 },
      { color: '#2e86de', percent: 15 }
    ]);
    expect(normalizeSettingValue('goalComposition', 'enemy:20%, player:10%', settings)).toEqual([
      { color: '#ff4757', percent: 20 },
      { color: '#2e86de', percent: 10 }
    ]);
    expect(
      normalizeSettingValue(
        'goalComposition',
        [
          { color: '#ff4757', percent: 30 },
          { team: 'enemy', percent: 10 },
          { color: '#2e86de', percent: 22 }
        ],
        settings
      )
    ).toEqual([
      { color: '#ff4757', percent: 30 },
      { color: '#2e86de', percent: 22 }
    ]);
  });

  it('normalizes local enemy override values with the same safety bounds as global settings', () => {
    const settings = createSettings();

    expect(normalizeEnemyOverrideValue('sightWidth', -4, settings)).toBe(1);
    expect(normalizeEnemyOverrideValue('chaseHeight', 9999, settings)).toBe(200);
    expect(normalizeEnemyOverrideValue('wanderRadius', 0, settings)).toBe(1);
    expect(normalizeEnemyOverrideValue('enemyWidthScale', 0, settings)).toBe(0.1);
    expect(normalizeEnemyOverrideValue('enemyHeightScale', 99, settings)).toBe(10);
    expect(normalizeEnemyOverrideValue('enemyColor', '#zzzzzz', settings)).toBe(settings.enemyColor);
  });
});
