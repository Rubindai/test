import type { HexColor, LevelSettings, ObstacleData, ObstacleType } from '../types/domain.js';

type ObstacleColorSettingKey = keyof Pick<
  LevelSettings,
  'wallColorDefault' | 'spikeColorDefault' | 'bombColorDefault'
>;

const OBSTACLE_COLOR_SETTING_KEYS: Readonly<Record<ObstacleType, ObstacleColorSettingKey>> = Object.freeze({
  wall: 'wallColorDefault',
  spike: 'spikeColorDefault',
  bomb: 'bombColorDefault'
});

export function getObstacleColorSettingKey(type: ObstacleType): ObstacleColorSettingKey {
  return OBSTACLE_COLOR_SETTING_KEYS[type];
}

export function resolveObstacleDefaultColor(
  type: ObstacleType,
  settings: Pick<LevelSettings, ObstacleColorSettingKey>
): HexColor {
  return settings[getObstacleColorSettingKey(type)];
}

export function resolveObstacleColor(
  obstacle: Pick<ObstacleData, 'type' | 'color'>,
  settings: Pick<LevelSettings, ObstacleColorSettingKey>
): HexColor {
  return obstacle.color ?? resolveObstacleDefaultColor(obstacle.type, settings);
}
