import { describe, expect, it } from 'vitest';

import { EnemySpatialIndex } from '../src/client/systems/editor/EnemySpatialIndex.js';

import type { EnemyData } from '../src/client/types/domain.js';

describe('EnemySpatialIndex', () => {
  it('finds nearest enemy within max distance', () => {
    const enemies: EnemyData[] = [
      { x: 100, y: 100 },
      { x: 300, y: 100 },
      { x: 500, y: 500 }
    ];
    const index = new EnemySpatialIndex(40);
    index.rebuild(enemies);

    expect(index.findNearest(105, 105, 40)).toBe(enemies[0]);
    expect(index.findNearest(290, 100, 40)).toBe(enemies[1]);
    expect(index.findNearest(200, 200, 30)).toBe(null);
  });

  it('tracks add/remove/update operations', () => {
    const index = new EnemySpatialIndex(40);
    const enemyA: EnemyData = { x: 120, y: 120 };
    const enemyB: EnemyData = { x: 480, y: 480 };

    index.add(enemyA);
    index.add(enemyB);
    expect(index.findNearest(125, 120, 40)).toBe(enemyA);

    const previousX = enemyA.x;
    const previousY = enemyA.y;
    enemyA.x = 400;
    enemyA.y = 400;
    index.update(enemyA, previousX, previousY);
    expect(index.findNearest(125, 120, 50)).toBe(null);
    expect(index.findNearest(395, 395, 60)).toBe(enemyA);

    index.remove(enemyA);
    expect(index.findNearest(395, 395, 60)).toBe(null);
  });

  it('queries enemies within a bounded distance window', () => {
    const enemies: EnemyData[] = [
      { x: 100, y: 100 },
      { x: 180, y: 100 },
      { x: 420, y: 420 }
    ];

    const index = new EnemySpatialIndex(40);
    index.rebuild(enemies);

    const near = index.queryRange(120, 100, 90);
    expect(near).toContain(enemies[0]);
    expect(near).toContain(enemies[1]);
    expect(near).not.toContain(enemies[2]);
  });
});
