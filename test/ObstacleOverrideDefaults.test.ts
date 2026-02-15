import { describe, expect, it } from 'vitest';

import { DEFAULT_LEVEL_SETTINGS } from '../src/client/utils/Constants.js';
import {
  resolveObstacleOverrideBaseline,
  resolveObstacleOverrideDefaultSettingKey
} from '../src/client/utils/ObstacleOverrideDefaults.js';

import type { LevelSettings } from '../src/client/types/domain.js';

function createSettings(): LevelSettings {
  return {
    ...DEFAULT_LEVEL_SETTINGS,
    targetThresholds: [...DEFAULT_LEVEL_SETTINGS.targetThresholds],
    goalComposition: DEFAULT_LEVEL_SETTINGS.goalComposition.map((entry) => ({ ...entry }))
  };
}

describe('Obstacle override defaults', () => {
  it('maps override keys to global default setting keys', () => {
    expect(resolveObstacleOverrideDefaultSettingKey('color', 'wall')).toBe('wallColorDefault');
    expect(resolveObstacleOverrideDefaultSettingKey('color', 'spike')).toBe('spikeColorDefault');
    expect(resolveObstacleOverrideDefaultSettingKey('color', 'bomb')).toBe('bombColorDefault');
    expect(resolveObstacleOverrideDefaultSettingKey('delayed', 'bomb')).toBe('bombDelayedDefault');
    expect(resolveObstacleOverrideDefaultSettingKey('bombFadeMode', 'bomb')).toBe('bombFadeModeDefault');
  });

  it('returns undefined for bomb-only overrides on non-bomb obstacles', () => {
    expect(resolveObstacleOverrideDefaultSettingKey('delayed', 'wall')).toBeUndefined();
    expect(resolveObstacleOverrideDefaultSettingKey('bombPaintDuration', 'spike')).toBeUndefined();
  });

  it('resolves per-obstacle baseline values from settings', () => {
    const settings = createSettings();

    expect(resolveObstacleOverrideBaseline('color', 'wall', settings)).toBe(settings.wallColorDefault);
    expect(resolveObstacleOverrideBaseline('color', 'spike', settings)).toBe(settings.spikeColorDefault);
    expect(resolveObstacleOverrideBaseline('color', 'bomb', settings)).toBe(settings.bombColorDefault);
    expect(resolveObstacleOverrideBaseline('delayed', 'bomb', settings)).toBe(settings.bombDelayedDefault);
    expect(resolveObstacleOverrideBaseline('delaySeconds', 'bomb', settings)).toBe(
      settings.bombDelaySecondsDefault
    );
    expect(resolveObstacleOverrideBaseline('bombPaintDuration', 'bomb', settings)).toBe(
      settings.bombPaintDurationDefault
    );
  });

  it('returns undefined baseline for unsupported obstacle/key pairs', () => {
    const settings = createSettings();
    expect(resolveObstacleOverrideBaseline('delayed', 'spike', settings)).toBeUndefined();
    expect(resolveObstacleOverrideBaseline('bombFadeMode', 'wall', settings)).toBeUndefined();
  });
});
