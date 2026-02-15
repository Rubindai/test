import { beforeEach, describe, expect, it, vi } from 'vitest';

import { MAX_GRID_SIZE, MAX_MAP_TILES } from '../src/client/managers/level/LevelSchema.js';
import { LevelManager } from '../src/client/managers/LevelManager.js';
import { runtimeConfig } from '../src/client/utils/Constants.js';

describe('LevelManager', () => {
  let manager: LevelManager;

  beforeEach(() => {
    runtimeConfig.GRID_SIZE = 40;
    runtimeConfig.TILE_SIZE = 10;
    manager = new LevelManager();
  });

  it('creates a default level with baseline dimensions and settings', () => {
    expect(manager.data.id).toBe('level-1');
    expect(manager.data.name).toBe('Level 1');
    expect(manager.data.width).toBe(800);
    expect(manager.data.height).toBe(600);
    expect(manager.data.settings.playerColor).toBe('#2e86de');
    expect(manager.data.settings.enemyBehaviorType).toBe('patrol-chase');
    expect(manager.data.settings.playerBehaviorType).toBe('platformer-classic');
    expect(manager.data.settings.physicsEngine).toBe('arcade');
    expect(manager.data.settings.worldGravityY).toBe(1000);
    expect(manager.data.settings.projectileSpeed).toBe(700);
    expect(manager.data.settings.wallWidthScale).toBe(1);
    expect(manager.data.settings.targetThresholds).toEqual([15]);
    expect(manager.data.settings.goalComposition).toEqual([{ color: '#ff4757', percent: 15 }]);
    expect(manager.data.walls.length).toBeGreaterThan(0);
    expect(manager.data.obstacles).toEqual([]);
  });

  it('always exports catalog envelopes for stable multi-level save/load workflows', () => {
    const exported = JSON.parse(manager.exportJSON()) as {
      schemaVersion: number;
      currentLevelIndex: number;
      levels: Array<{ id: string }>;
    };

    expect(exported.schemaVersion).toBe(3);
    expect(exported.currentLevelIndex).toBe(0);
    expect(exported.levels).toHaveLength(1);
    expect(exported.levels[0]?.id).toBe(manager.data.id);
  });

  it('normalizes invalid loaded data and keeps grid/runtime values in sync', () => {
    const payload = {
      id: ' Level Main ',
      name: 'Main Level',
      width: 10,
      height: 10,
      cellSize: 20,
      walls: [{ x: 15, y: 15 }],
      obstacles: [{ type: 'spike', x: 50, y: 80, lethal: true }],
      enemies: [{ x: 50, y: 51, sightWidth: 7, behaviorType: 'sentry' }],
      settings: {
        playerColor: '#zzzzzz',
        sightWidth: 9,
        chaseWidth: 11,
        goalTeam: 'player',
        enemyBehaviorType: 'sentry',
        playerBehaviorType: 'platformer-momentum',
        playerAirControl: 2,
        physicsEngine: 'arcade'
      }
    };

    const loaded = manager.loadData(payload);

    expect(loaded).toBe(true);
    expect(manager.data.id).toBe('level-main');
    expect(manager.data.name).toBe('Main Level');
    expect(manager.data.cellSize).toBe(20);
    expect(runtimeConfig.GRID_SIZE).toBe(20);
    expect(runtimeConfig.TILE_SIZE).toBe(5);
    expect(manager.data.width).toBe(100);
    expect(manager.data.height).toBe(100);
    expect(manager.data.settings.playerColor).toBe('#2e86de');
    expect(manager.data.settings.goalTeam).toBe('player');
    expect(manager.data.settings.sightWidth).toBe(9);
    expect(manager.data.settings.chaseWidth).toBe(11);
    expect(manager.data.settings.targetThresholds).toEqual([15]);
    expect(manager.data.settings.goalComposition).toEqual([{ color: '#ff4757', percent: 15 }]);
    expect(manager.data.settings.enemyBehaviorType).toBe('sentry');
    expect(manager.data.settings.playerBehaviorType).toBe('platformer-momentum');
    expect(manager.data.settings.playerAirControl).toBe(1);
    expect(manager.data.enemies[0]?.behaviorType).toBe('sentry');
    expect(manager.data.obstacles[0]?.type).toBe('spike');
  });

  it('falls back to supported behavior and physics catalogs for unknown ids', () => {
    const payload = {
      settings: {
        enemyBehaviorType: 'not-a-real-enemy-behavior',
        playerBehaviorType: 'not-a-real-player-behavior',
        physicsEngine: 'not-a-real-physics-engine'
      }
    };

    const loaded = manager.loadData(payload);

    expect(loaded).toBe(true);
    expect(manager.data.settings.enemyBehaviorType).toBe('patrol-chase');
    expect(manager.data.settings.playerBehaviorType).toBe('platformer-classic');
    expect(manager.data.settings.physicsEngine).toBe('arcade');
  });

  it('assigns unique enemy ids and names when loading levels', () => {
    const loaded = manager.loadData({
      enemies: [
        { x: 40, y: 40, name: 'Scout' },
        { x: 80, y: 80, name: 'scout' },
        { x: 120, y: 120 }
      ]
    });

    expect(loaded).toBe(true);
    const enemyIds = manager.data.enemies.map((enemy) => enemy.id);
    const enemyNames = manager.data.enemies.map((enemy) => enemy.name);
    expect(new Set(enemyIds).size).toBe(enemyIds.length);
    expect(new Set(enemyNames.map((name) => name?.toLowerCase())).size).toBe(enemyNames.length);
    expect(enemyNames[0]).toBe('Scout');
    expect(enemyNames[1]).not.toBe('scout');
  });

  it('tracks history and supports undo', () => {
    manager.saveHistory();
    manager.data.width = 1024;
    manager.data.height = 768;

    const undone = manager.undo();

    expect(undone).toBe(true);
    expect(manager.data.width).toBe(800);
    expect(manager.data.height).toBe(600);
  });

  it('updates grid settings and snaps existing entities and obstacles', () => {
    manager.data.playerStart = { x: 103, y: 499 };
    manager.data.exit = { x: 697, y: 503 };
    manager.data.walls = [{ x: 85, y: 565 }];
    manager.data.obstacles = [{ type: 'spike', x: 111, y: 301 }];
    manager.data.enemies = [{ x: 161, y: 201 }];

    manager.updateGridSettings('input-cell-size', 50);

    expect(manager.data.cellSize).toBe(50);
    expect(manager.data.playerStart).toEqual({ x: 125, y: 475 });
    expect(manager.data.exit).toEqual({ x: 675, y: 525 });
    expect(manager.data.walls[0]).toEqual({ x: 75, y: 575 });
    expect(manager.data.obstacles[0]).toMatchObject({ type: 'spike', x: 125, y: 325 });
    expect(manager.data.enemies[0]).toMatchObject({ x: 175, y: 225 });
  });

  it('supports level catalogs and serializes multi-level payloads', () => {
    const first = manager.getDefaultLevel(0);
    first.name = 'Intro';

    const second = manager.getDefaultLevel(1);
    second.name = 'Cavern';
    second.settings.enemyBehaviorType = 'sentry';

    const setOk = manager.setLevels([first, second], 0);
    expect(setOk).toBe(true);
    expect(manager.getLevelCount()).toBe(2);
    expect(manager.getCurrentLevelIndex()).toBe(0);
    expect(manager.hasNextLevel()).toBe(true);

    const moved = manager.nextLevel();
    expect(moved).toBe(true);
    expect(manager.data.name).toBe('Cavern');

    const exported = JSON.parse(manager.exportJSON()) as {
      schemaVersion: number;
      currentLevelIndex: number;
      levels: Array<{ name: string }>;
    };

    expect(exported.schemaVersion).toBe(3);
    expect(exported.currentLevelIndex).toBe(1);
    expect(exported.levels).toHaveLength(2);
    expect(exported.levels[1]?.name).toBe('Cavern');
  });

  it('supports add, duplicate, and delete operations for authoring level catalogs', () => {
    const added = manager.createLevelAfterCurrent();
    expect(added).toBe(true);
    expect(manager.getLevelCount()).toBe(2);
    expect(manager.getCurrentLevelIndex()).toBe(1);

    manager.data.name = 'Custom Arena';
    manager.data.id = 'custom-arena';

    const duplicated = manager.duplicateCurrentLevel();
    expect(duplicated).toBe(true);
    expect(manager.getLevelCount()).toBe(3);
    expect(manager.getCurrentLevelIndex()).toBe(2);
    expect(manager.data.name).toMatch(/^Custom Arena Copy/);
    expect(manager.data.id).toMatch(/^custom-arena-copy/);

    const removed = manager.removeCurrentLevel();
    expect(removed).toBe(true);
    expect(manager.getLevelCount()).toBe(2);
    expect(manager.getCurrentLevelIndex()).toBe(1);
  });

  it('rejects unsupported catalog schema versions', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const loaded = manager.loadData({
        schemaVersion: 2,
        currentLevelIndex: 0,
        levels: [{ id: 'legacy-level' }]
      });

      expect(loaded).toBe(false);
      expect(manager.getLevelCount()).toBe(1);
      expect(manager.data.id).toBe('level-1');
      expect(errorSpy).toHaveBeenCalled();
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('clamps grid and map dimensions to bounded scalability limits', () => {
    const changedGrid = manager.updateGridSettings('input-cell-size', 9999);
    const changedWidth = manager.updateGridSettings('input-tiles-w', 9999);
    const changedHeight = manager.updateGridSettings('input-tiles-h', 9999);

    expect(changedGrid).toBe(true);
    expect(changedWidth).toBe(true);
    expect(changedHeight).toBe(true);
    expect(manager.data.cellSize).toBe(MAX_GRID_SIZE);
    expect(manager.data.width).toBe(MAX_GRID_SIZE * MAX_MAP_TILES);
    expect(manager.data.height).toBe(MAX_GRID_SIZE * MAX_MAP_TILES);
  });

  it('supports map width/height updates in pixels and snaps to tile boundaries', () => {
    manager.data.cellSize = 40;
    manager.data.width = 800;
    manager.data.height = 600;

    const changedWidth = manager.updateGridSettings('input-size-w-px', 410);
    const changedHeight = manager.updateGridSettings('input-size-h-px', 470);

    expect(changedWidth).toBe(true);
    expect(changedHeight).toBe(true);
    expect(manager.data.width).toBe(400);
    expect(manager.data.height).toBe(480);
  });

  it('snaps loaded map dimensions to tile boundaries based on the loaded grid size', () => {
    const loaded = manager.loadData({
      cellSize: 30,
      width: 817,
      height: 593
    });

    expect(loaded).toBe(true);
    expect(manager.data.cellSize).toBe(30);
    expect(manager.data.width).toBe(810);
    expect(manager.data.height).toBe(600);
    expect(manager.data.width % manager.data.cellSize).toBe(0);
    expect(manager.data.height % manager.data.cellSize).toBe(0);
  });

  it('clamps normalized positions into level bounds and target percent range', () => {
    const loaded = manager.loadData({
      width: 160,
      height: 120,
      cellSize: 40,
      playerStart: { x: -100, y: -100 },
      exit: { x: 99999, y: 99999 },
      walls: [{ x: -999, y: -999 }],
      enemies: [{ x: -1000, y: 99999 }],
      obstacles: [{ type: 'spike', x: 99999, y: -9999, color: '#zzzzzz' }],
      settings: {
        targetPercent: 999
      }
    });

    expect(loaded).toBe(true);
    expect(manager.data.playerStart).toEqual({ x: 20, y: 20 });
    expect(manager.data.exit).toEqual({ x: 180, y: 180 });
    expect(manager.data.walls[0]).toEqual({ x: 20, y: 20 });
    expect(manager.data.enemies[0]).toMatchObject({ x: 20, y: 180 });
    expect(manager.data.obstacles[0]).toMatchObject({ type: 'spike', x: 180, y: 20 });
    expect(manager.data.obstacles[0]?.color).toBeUndefined();
    expect(manager.data.settings.targetPercent).toBe(100);
  });

  it('normalizes bomb obstacle tuning fields with clamped ranges', () => {
    const loaded = manager.loadData({
      obstacles: [
        {
          type: 'bomb',
          x: 81,
          y: 79,
          delaySeconds: 99,
          freezeSeconds: -8,
          sprayRadiusTiles: 10,
          bombPaintDecay: true,
          bombPaintDuration: 0,
          bombFadeMode: 'invalid-mode'
        }
      ],
      settings: {
        bombFadeModeDefault: 'team'
      }
    });

    expect(loaded).toBe(true);
    expect(manager.data.obstacles[0]).toMatchObject({
      type: 'bomb',
      x: 100,
      y: 60,
      delaySeconds: 30,
      freezeSeconds: 0,
      sprayRadiusTiles: 4,
      bombPaintDecay: true,
      bombPaintDuration: 0.1,
      bombFadeMode: 'team'
    });
  });

  it('clamps and deduplicates entities/obstacles when map bounds shrink', () => {
    manager.data.cellSize = 40;
    manager.data.width = 800;
    manager.data.height = 600;
    manager.data.walls = [
      { x: 20, y: 20 },
      { x: 20, y: 20 },
      { x: 780, y: 580 }
    ];
    manager.data.obstacles = [
      { type: 'spike', x: 780, y: 580 },
      { type: 'spike', x: 780, y: 580 },
      { type: 'wall', x: 760, y: 560 }
    ];
    manager.data.enemies = [{ x: 780, y: 580 }];
    manager.data.playerStart = { x: 780, y: 580 };
    manager.data.exit = { x: 760, y: 560 };

    const changedWidth = manager.updateGridSettings('input-tiles-w', 5);
    const changedHeight = manager.updateGridSettings('input-tiles-h', 5);

    expect(changedWidth).toBe(true);
    expect(changedHeight).toBe(true);
    expect(manager.data.width).toBe(200);
    expect(manager.data.height).toBe(200);
    expect(manager.data.walls).toEqual([
      { x: 20, y: 20 },
      { x: 180, y: 180 }
    ]);
    expect(manager.data.obstacles.filter((item) => item.type === 'spike')).toEqual([
      { type: 'spike', x: 180, y: 180 }
    ]);
    expect(manager.data.enemies[0]).toMatchObject({ x: 180, y: 180 });
    expect(manager.data.playerStart).toEqual({ x: 180, y: 180 });
    expect(manager.data.exit).toEqual({ x: 180, y: 180 });
  });

  it('records setting changes in undo history', () => {
    const previousSpeed = manager.data.settings.playerSpeed;

    manager.updateSetting('playerSpeed', previousSpeed + 50);

    expect(manager.data.settings.playerSpeed).toBe(previousSpeed + 50);
    expect(manager.undo()).toBe(true);
    expect(manager.data.settings.playerSpeed).toBe(previousSpeed);
  });

  it('treats obstacle colors equal to prior defaults as non-overrides when default color changes', () => {
    manager.data.obstacles = [
      { type: 'spike', x: 40, y: 40, color: '#ff4757' },
      { type: 'spike', x: 80, y: 40, color: '#11aa11' }
    ];

    manager.updateSetting('spikeColorDefault', '#00ccff');

    expect(manager.data.settings.spikeColorDefault).toBe('#00ccff');
    expect(manager.data.obstacles[0]?.color).toBeUndefined();
    expect(manager.data.obstacles[1]?.color).toBe('#11aa11');

    expect(manager.undo()).toBe(true);
    expect(manager.data.settings.spikeColorDefault).toBe('#ff4757');
    expect(manager.data.obstacles[0]?.color).toBe('#ff4757');
    expect(manager.data.obstacles[1]?.color).toBe('#11aa11');
  });

  it('normalizes incremental setting updates before they are applied', () => {
    const previousBehavior = manager.data.settings.enemyBehaviorType;

    manager.updateSetting('targetPercent', 999);
    manager.updateSetting('playerAirControl', -4);
    manager.updateSetting('enemyWidthScale', 0.01);
    manager.updateSetting('goalRangeLowerPercent', 120);
    manager.updateSetting('goalRangeUpperPercent', -20);
    manager.updateSetting('exitRuleMode', 'closed-outside-range');
    manager.updateSetting('enemyBehaviorType', 'unsupported-behavior' as unknown as typeof previousBehavior);

    expect(manager.data.settings.targetPercent).toBe(100);
    expect(manager.data.settings.playerAirControl).toBe(0);
    expect(manager.data.settings.enemyWidthScale).toBe(0.1);
    expect(manager.data.settings.goalRangeLowerPercent).toBe(100);
    expect(manager.data.settings.goalRangeUpperPercent).toBe(100);
    expect(manager.data.settings.exitRuleMode).toBe('closed-outside-range');
    expect(manager.data.settings.enemyBehaviorType).toBe(previousBehavior);
  });

  it('keeps target percent and thresholds synchronized during incremental updates', () => {
    manager.updateSetting('targetThresholds', '10, 30, 55' as unknown as number[]);
    expect(manager.data.settings.targetThresholds).toEqual([10, 30, 55]);
    expect(manager.data.settings.targetPercent).toBe(55);
    expect(manager.data.settings.goalComposition).toEqual([{ color: '#ff4757', percent: 15 }]);

    manager.updateSetting('targetPercent', 25);
    expect(manager.data.settings.targetPercent).toBe(25);
    expect(manager.data.settings.targetThresholds).toEqual([25]);
    expect(manager.data.settings.goalComposition).toEqual([{ color: '#ff4757', percent: 15 }]);
  });

  it('supports composite goal requirements without mutating threshold settings', () => {
    manager.updateSetting('goalComposition', [
      { team: 'enemy', percent: 20 },
      { team: 'player', percent: 30 }
    ] as unknown as Array<{ team: 'enemy' | 'player'; percent: number }>);

    expect(manager.data.settings.goalComposition).toEqual([
      { color: '#ff4757', percent: 20 },
      { color: '#2e86de', percent: 30 }
    ]);
    expect(manager.data.settings.targetThresholds).toEqual([15]);
    expect(manager.data.settings.targetPercent).toBe(15);
  });
});
