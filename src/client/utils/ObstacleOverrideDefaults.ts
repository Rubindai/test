import { resolveObstacleDefaultColor } from './ObstacleColors.js';

import type { LevelSettings, ObstacleData, ObstacleType } from '../types/domain.js';

export type ObstacleOverrideKey = keyof Pick<
  ObstacleData,
  | 'color'
  | 'delayed'
  | 'delaySeconds'
  | 'freezeSeconds'
  | 'sprayRadiusTiles'
  | 'singleUse'
  | 'bombPaintDecay'
  | 'bombPaintDuration'
  | 'bombFadeMode'
>;

type BombOverrideKey = Exclude<ObstacleOverrideKey, 'color'>;

const BOMB_OVERRIDE_DEFAULT_SETTING_MAP: Readonly<Record<BombOverrideKey, keyof LevelSettings>> =
  Object.freeze({
    delayed: 'bombDelayedDefault',
    delaySeconds: 'bombDelaySecondsDefault',
    freezeSeconds: 'bombFreezeSecondsDefault',
    sprayRadiusTiles: 'bombSprayRadiusTilesDefault',
    singleUse: 'bombSingleUseDefault',
    bombPaintDecay: 'bombPaintDecayDefault',
    bombPaintDuration: 'bombPaintDurationDefault',
    bombFadeMode: 'bombFadeModeDefault'
  });

export function resolveObstacleOverrideDefaultSettingKey<TKey extends ObstacleOverrideKey>(
  key: TKey,
  obstacleType: ObstacleType
): keyof LevelSettings | undefined {
  if (key === 'color') {
    switch (obstacleType) {
      case 'wall':
        return 'wallColorDefault';
      case 'spike':
        return 'spikeColorDefault';
      case 'bomb':
        return 'bombColorDefault';
      default:
        return undefined;
    }
  }

  if (obstacleType !== 'bomb') {
    return undefined;
  }

  return BOMB_OVERRIDE_DEFAULT_SETTING_MAP[key as BombOverrideKey];
}

export function resolveObstacleOverrideBaseline<TKey extends ObstacleOverrideKey>(
  key: TKey,
  obstacleType: ObstacleType,
  settings: LevelSettings
): ObstacleData[TKey] | undefined {
  const defaultSettingKey = resolveObstacleOverrideDefaultSettingKey(key, obstacleType);
  if (!defaultSettingKey) {
    return undefined;
  }

  if (key === 'color') {
    return resolveObstacleDefaultColor(obstacleType, settings) as ObstacleData[TKey];
  }

  return settings[defaultSettingKey] as ObstacleData[TKey];
}
