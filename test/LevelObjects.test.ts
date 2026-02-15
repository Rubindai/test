import { describe, expect, it } from 'vitest';

import {
  addObstacle,
  createObstacleOccupancy,
  getLevelObstacles,
  getObstacleDefinition,
  hasObjectsInBounds,
  removeObjectsInBounds
} from '../src/client/content/LevelObjects.js';
import { DEFAULT_LEVEL_SETTINGS } from '../src/client/utils/Constants.js';

import type { LevelData } from '../src/client/types/domain.js';

function createLevel(): LevelData {
  return {
    id: 'level-1',
    name: 'Level 1',
    width: 800,
    height: 600,
    cellSize: 40,
    obstacles: [],
    walls: [{ x: 100, y: 100 }],
    enemies: [{ x: 200, y: 200 }],
    playerStart: { x: 60, y: 540 },
    exit: { x: 740, y: 540 },
    settings: {
      ...DEFAULT_LEVEL_SETTINGS,
      targetThresholds: [...DEFAULT_LEVEL_SETTINGS.targetThresholds]
    }
  };
}

describe('LevelObjects', () => {
  it('merges legacy walls and typed obstacles with runtime defaults', () => {
    const level = createLevel();
    level.obstacles.push({ type: 'spike', x: 140, y: 100 });

    const obstacles = getLevelObstacles(level);

    expect(obstacles).toHaveLength(2);
    expect(obstacles.find((item) => item.type === 'wall')).toMatchObject({
      collidable: true,
      lethal: false,
      color: '#dddddd'
    });
    expect(obstacles.find((item) => item.type === 'spike')).toMatchObject({
      collidable: false,
      lethal: true,
      color: '#ff4757'
    });
  });

  it('uses occupancy sets to prevent duplicate obstacle writes', () => {
    const level = createLevel();
    const occupied = createObstacleOccupancy(level, 'wall');

    const firstAdd = addObstacle(level, { type: 'wall', x: 140, y: 100 }, occupied);
    const duplicateAdd = addObstacle(level, { type: 'wall', x: 140, y: 100 }, occupied);

    expect(firstAdd).toBe(true);
    expect(duplicateAdd).toBe(false);
    expect(level.walls.filter((wall) => wall.x === 140 && wall.y === 100)).toHaveLength(1);
  });

  it('detects and removes objects in bounds across walls, obstacles, and enemies', () => {
    const level = createLevel();
    level.obstacles.push({ type: 'spike', x: 100, y: 140 });

    const hasAny = hasObjectsInBounds(level, 60, 160, 60, 160);
    expect(hasAny).toBe(true);

    const removed = removeObjectsInBounds(level, 60, 160, 60, 160);
    expect(removed.removedWalls).toBe(1);
    expect(removed.removedObstacles).toBe(1);
    expect(removed.removedEnemies).toBe(0);
  });

  it('exposes stable obstacle definitions for rendering/runtime behavior', () => {
    const wall = getObstacleDefinition('wall');
    const spike = getObstacleDefinition('spike');
    const bomb = getObstacleDefinition('bomb');

    expect(wall.textureKey).toBe('wall_base');
    expect(wall.contributesCoverage).toBe(true);
    expect(spike.textureKey).toBe('spike_base');
    expect(spike.lethal).toBe(true);
    expect(bomb.textureKey).toBe('bomb_base');
    expect(bomb.collidable).toBe(false);
    expect(bomb.lethal).toBe(false);
  });
});
