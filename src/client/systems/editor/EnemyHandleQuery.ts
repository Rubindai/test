import { resolveEnemyTuningDistances } from '../../ai/EnemyTuning.js';

import type { EnemyData, LevelSettings } from '../../types/domain.js';

export interface ResizeHandle {
  type: 'sight' | 'chase';
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WanderHandle {
  type: 'wander';
  x: number;
  y: number;
  width: number;
}

export type EnemyHandle = ResizeHandle | WanderHandle;

export const HANDLE_THRESHOLD = 15;

export function resolveHandleSearchDistance(settings: LevelSettings, gridSize: number): number {
  const maxCells = Math.max(
    1,
    settings.wanderRadius,
    settings.sightWidth,
    settings.sightHeight,
    settings.chaseWidth,
    settings.chaseHeight
  );
  return maxCells * gridSize + gridSize + HANDLE_THRESHOLD;
}

export function resolveHandleSearchDistanceWithOverrides(
  settings: LevelSettings,
  gridSize: number,
  maxEnemyOverrideCells: number
): number {
  const overrideSearchDistance = Math.max(1, maxEnemyOverrideCells) * gridSize + gridSize + HANDLE_THRESHOLD;
  return Math.max(resolveHandleSearchDistance(settings, gridSize), overrideSearchDistance);
}

export function findHandleFromEnemies(
  enemies: readonly EnemyData[],
  pointerX: number,
  pointerY: number,
  settings: LevelSettings,
  gridSize: number
): EnemyHandle | null {
  for (const enemy of enemies) {
    const handle = getHandleForEnemy(enemy, pointerX, pointerY, settings, gridSize);
    if (handle) {
      return handle;
    }
  }

  return null;
}

function getHandleForEnemy(
  enemy: EnemyData,
  pointerX: number,
  pointerY: number,
  settings: LevelSettings,
  gridSize: number
): EnemyHandle | null {
  const tuning = resolveEnemyTuningDistances(enemy, settings, gridSize);
  const sightWidthDistance = tuning.sightWidthDistance;
  const sightHeightDistance = tuning.sightHeightDistance;
  const chaseWidthDistance = tuning.chaseWidthDistance;
  const chaseHeightDistance = tuning.chaseHeightDistance;
  const wanderDistance = tuning.wanderDistance;

  const dx = Math.abs(pointerX - enemy.x);
  const dy = Math.abs(pointerY - enemy.y);

  if (Math.abs(dy) < HANDLE_THRESHOLD && Math.abs(dx - wanderDistance) < HANDLE_THRESHOLD) {
    return { type: 'wander', x: enemy.x, y: enemy.y, width: wanderDistance };
  }

  const nearSightX =
    Math.abs(dx - sightWidthDistance) < HANDLE_THRESHOLD && dy <= sightHeightDistance + HANDLE_THRESHOLD;
  const nearSightY =
    Math.abs(dy - sightHeightDistance) < HANDLE_THRESHOLD && dx <= sightWidthDistance + HANDLE_THRESHOLD;
  const nearChaseX =
    Math.abs(dx - chaseWidthDistance) < HANDLE_THRESHOLD && dy <= chaseHeightDistance + HANDLE_THRESHOLD;
  const nearChaseY =
    Math.abs(dy - chaseHeightDistance) < HANDLE_THRESHOLD && dx <= chaseWidthDistance + HANDLE_THRESHOLD;

  if (nearSightX || nearSightY) {
    return {
      type: 'sight',
      x: enemy.x,
      y: enemy.y,
      width: sightWidthDistance,
      height: sightHeightDistance
    };
  }

  if (nearChaseX || nearChaseY) {
    return {
      type: 'chase',
      x: enemy.x,
      y: enemy.y,
      width: chaseWidthDistance,
      height: chaseHeightDistance
    };
  }

  return null;
}
