import { resolveObstacleColor, resolveObstacleDefaultColor } from '../utils/ObstacleColors.js';

import type { GridPosition, HexColor, LevelData, ObstacleData, ObstacleType } from '../types/domain.js';

export interface ObstacleRuntimeDefinition {
  type: ObstacleType;
  textureKey: string;
  collidable: boolean;
  lethal: boolean;
  contributesCoverage: boolean;
  defaultColor: HexColor;
}

export interface RemovedObjectsResult {
  removedWalls: number;
  removedEnemies: number;
  removedObstacles: number;
  removedWallItems: GridPosition[];
  removedEnemyItems: LevelData['enemies'];
  removedObstacleItems: ObstacleData[];
}

const OBSTACLE_DEFINITIONS: Record<ObstacleType, ObstacleRuntimeDefinition> = {
  wall: {
    type: 'wall',
    textureKey: 'wall_base',
    collidable: true,
    lethal: false,
    contributesCoverage: true,
    defaultColor: '#dddddd'
  },
  spike: {
    type: 'spike',
    textureKey: 'spike_base',
    collidable: false,
    lethal: true,
    contributesCoverage: false,
    defaultColor: '#ff4757'
  },
  bomb: {
    type: 'bomb',
    textureKey: 'bomb_base',
    collidable: false,
    lethal: false,
    contributesCoverage: false,
    defaultColor: '#f39c12'
  }
};

function key(type: ObstacleType, x: number, y: number): string {
  return `${type}:${x}:${y}`;
}

function positionKey(x: number, y: number): string {
  return `${x}:${y}`;
}

function isWithinBounds(point: GridPosition, width: number, height: number): boolean {
  return point.x >= 0 && point.y >= 0 && point.x <= width && point.y <= height;
}

function toRuntimeObstacle(obstacle: ObstacleData, levelData: LevelData): ObstacleData {
  const definition = getObstacleDefinition(obstacle.type);
  return {
    ...obstacle,
    collidable: obstacle.collidable ?? definition.collidable,
    lethal: obstacle.lethal ?? definition.lethal,
    color: resolveObstacleColor(obstacle, levelData.settings)
  };
}

export function getObstacleDefinition(type: ObstacleType): ObstacleRuntimeDefinition {
  return OBSTACLE_DEFINITIONS[type];
}

export function getLevelObstacles(levelData: LevelData): ObstacleData[] {
  const merged = new Map<string, ObstacleData>();

  levelData.walls.forEach((wall) => {
    merged.set(
      key('wall', wall.x, wall.y),
      toRuntimeObstacle(
        {
          type: 'wall',
          x: wall.x,
          y: wall.y
        },
        levelData
      )
    );
  });

  levelData.obstacles.forEach((obstacle) => {
    merged.set(key(obstacle.type, obstacle.x, obstacle.y), toRuntimeObstacle(obstacle, levelData));
  });

  return Array.from(merged.values()).filter((obstacle) =>
    isWithinBounds(obstacle, levelData.width, levelData.height)
  );
}

function hasObstacleAt(levelData: LevelData, x: number, y: number, type?: ObstacleType): boolean {
  if (type === 'wall') {
    return levelData.walls.some((wall) => Math.abs(wall.x - x) < 5 && Math.abs(wall.y - y) < 5);
  }

  if (type) {
    return levelData.obstacles.some(
      (obstacle) => obstacle.type === type && Math.abs(obstacle.x - x) < 5 && Math.abs(obstacle.y - y) < 5
    );
  }

  if (levelData.walls.some((wall) => Math.abs(wall.x - x) < 5 && Math.abs(wall.y - y) < 5)) {
    return true;
  }

  return levelData.obstacles.some((obstacle) => Math.abs(obstacle.x - x) < 5 && Math.abs(obstacle.y - y) < 5);
}

export function createObstacleOccupancy(levelData: LevelData, type: ObstacleType): Set<string> {
  const occupied = new Set<string>();
  void type;
  levelData.walls.forEach((wall) => {
    occupied.add(positionKey(wall.x, wall.y));
  });
  levelData.obstacles.forEach((obstacle) => {
    occupied.add(positionKey(obstacle.x, obstacle.y));
  });

  return occupied;
}

export function addObstacle(levelData: LevelData, obstacle: ObstacleData, occupied?: Set<string>): boolean {
  const position = positionKey(obstacle.x, obstacle.y);
  if (occupied?.has(position)) {
    return false;
  }

  if (!occupied && hasObstacleAt(levelData, obstacle.x, obstacle.y)) {
    return false;
  }

  if (obstacle.type === 'wall') {
    levelData.walls.push({ x: obstacle.x, y: obstacle.y });
    occupied?.add(position);
    return true;
  }

  const normalized: ObstacleData = { ...obstacle };
  const defaultColor = resolveObstacleDefaultColor(obstacle.type, levelData.settings);
  if (typeof normalized.color === 'string' && normalized.color.toLowerCase() === defaultColor.toLowerCase()) {
    delete normalized.color;
  }
  levelData.obstacles.push(normalized);
  occupied?.add(position);
  return true;
}

export function removeObjectsInBounds(
  levelData: LevelData,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): RemovedObjectsResult {
  const wallCount = levelData.walls.length;
  const enemyCount = levelData.enemies.length;
  const obstacleCount = levelData.obstacles.length;

  const removedWallItems: GridPosition[] = [];
  const removedEnemyItems: LevelData['enemies'] = [];
  const removedObstacleItems: ObstacleData[] = [];

  levelData.walls = levelData.walls.filter((wall) => {
    const shouldRemove = wall.x >= minX - 5 && wall.x <= maxX + 5 && wall.y >= minY - 5 && wall.y <= maxY + 5;
    if (shouldRemove) {
      removedWallItems.push(wall);
      return false;
    }
    return true;
  });

  levelData.enemies = levelData.enemies.filter((enemy) => {
    const shouldRemove =
      enemy.x >= minX - 5 && enemy.x <= maxX + 5 && enemy.y >= minY - 5 && enemy.y <= maxY + 5;
    if (shouldRemove) {
      removedEnemyItems.push(enemy);
      return false;
    }
    return true;
  });

  levelData.obstacles = levelData.obstacles.filter((obstacle) => {
    const shouldRemove =
      obstacle.x >= minX - 5 && obstacle.x <= maxX + 5 && obstacle.y >= minY - 5 && obstacle.y <= maxY + 5;
    if (shouldRemove) {
      removedObstacleItems.push(obstacle);
      return false;
    }
    return true;
  });

  return {
    removedWalls: wallCount - levelData.walls.length,
    removedEnemies: enemyCount - levelData.enemies.length,
    removedObstacles: obstacleCount - levelData.obstacles.length,
    removedWallItems,
    removedEnemyItems,
    removedObstacleItems
  };
}

export function hasObjectsInBounds(
  levelData: LevelData,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number
): boolean {
  if (
    levelData.walls.some(
      (wall) => wall.x >= minX - 5 && wall.x <= maxX + 5 && wall.y >= minY - 5 && wall.y <= maxY + 5
    )
  ) {
    return true;
  }

  if (
    levelData.enemies.some(
      (enemy) => enemy.x >= minX - 5 && enemy.x <= maxX + 5 && enemy.y >= minY - 5 && enemy.y <= maxY + 5
    )
  ) {
    return true;
  }

  return levelData.obstacles.some(
    (obstacle) =>
      obstacle.x >= minX - 5 && obstacle.x <= maxX + 5 && obstacle.y >= minY - 5 && obstacle.y <= maxY + 5
  );
}
