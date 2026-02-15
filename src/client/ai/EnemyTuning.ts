import type { EnemyData, EnemyRuntimeConfig, LevelSettings } from '../types/domain.js';

type EnemyTuningSettingKeys = Pick<
  LevelSettings,
  'sightWidth' | 'sightHeight' | 'chaseWidth' | 'chaseHeight' | 'wanderRadius'
>;

export interface EnemyTuningCells {
  sightWidth: number;
  sightHeight: number;
  chaseWidth: number;
  chaseHeight: number;
  wanderRadius: number;
}

export interface EnemyTuningDistances extends EnemyTuningCells {
  sightWidthDistance: number;
  sightHeightDistance: number;
  chaseWidthDistance: number;
  chaseHeightDistance: number;
  wanderDistance: number;
}

export function resolveEnemyTuningCells(
  enemy: Partial<EnemyData>,
  settings: EnemyTuningSettingKeys
): EnemyTuningCells {
  return {
    sightWidth: enemy.sightWidth ?? settings.sightWidth ?? 4,
    sightHeight: enemy.sightHeight ?? settings.sightHeight ?? 4,
    chaseWidth: enemy.chaseWidth ?? settings.chaseWidth ?? 6,
    chaseHeight: enemy.chaseHeight ?? settings.chaseHeight ?? 6,
    wanderRadius: enemy.wanderRadius ?? settings.wanderRadius ?? 3
  };
}

export function resolveEnemyTuningDistances(
  enemy: Partial<EnemyData>,
  settings: EnemyTuningSettingKeys,
  gridSize: number
): EnemyTuningDistances {
  const tuning = resolveEnemyTuningCells(enemy, settings);
  const halfGrid = gridSize / 2;

  return {
    ...tuning,
    sightWidthDistance: tuning.sightWidth * gridSize + halfGrid,
    sightHeightDistance: tuning.sightHeight * gridSize + halfGrid,
    chaseWidthDistance: tuning.chaseWidth * gridSize + halfGrid,
    chaseHeightDistance: tuning.chaseHeight * gridSize + halfGrid,
    wanderDistance: tuning.wanderRadius * gridSize
  };
}

export function resolveEnemyRuntimeConfig(
  enemy: EnemyData,
  settings: EnemyTuningSettingKeys,
  gridSize: number
): EnemyRuntimeConfig {
  const distances = resolveEnemyTuningDistances(enemy, settings, gridSize);
  return {
    sightWidth: distances.sightWidthDistance,
    sightHeight: distances.sightHeightDistance,
    chaseWidth: distances.chaseWidthDistance,
    chaseHeight: distances.chaseHeightDistance,
    wanderRadius: distances.wanderDistance
  };
}
