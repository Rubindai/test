import { createEnemyBehavior } from '../ai/EnemyBehaviorRegistry.js';
import { runtimeConfig } from '../utils/Constants.js';

import type { EnemyAIState, EnemyBehavior, EnemyBehaviorHost } from '../ai/EnemyBehavior.js';
import type { EnemyBehaviorType, EnemyRuntimeConfig, LevelSettings } from '../types/domain.js';

export class Enemy extends Phaser.Physics.Arcade.Sprite implements EnemyBehaviorHost {
  readonly config: EnemyRuntimeConfig;

  readonly behaviorType: EnemyBehaviorType;

  aiState: EnemyAIState;

  paintColor?: number;

  private readonly behavior: EnemyBehavior;

  private readonly wallLookup: (worldX: number, worldY: number) => boolean;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    texture: string,
    config: EnemyRuntimeConfig,
    behaviorType: EnemyBehaviorType,
    wallLookup: (worldX: number, worldY: number) => boolean
  ) {
    super(scene, x, y, texture);
    scene.add.existing(this);
    scene.physics.add.existing(this);

    this.config = config;
    this.behaviorType = behaviorType;
    this.aiState = 'WANDER';
    this.wallLookup = wallLookup;
    this.behavior = createEnemyBehavior(behaviorType);

    this.setCollideWorldBounds(true);
    this.setVelocityX(0);
    this.setDragX(600);
  }

  override update(
    time: number,
    player: Phaser.Physics.Arcade.Sprite,
    settings: Pick<
      LevelSettings,
      | 'enemyWanderSpeed'
      | 'enemyChaseSpeed'
      | 'enemySentrySpeed'
      | 'enemyAcceleration'
      | 'enemySentryAcceleration'
      | 'enemyJumpVelocity'
      | 'enemyJumpCooldownMs'
    >
  ): void {
    this.behavior.update(this, {
      time,
      player,
      gridSize: runtimeConfig.GRID_SIZE,
      settings
    });
  }

  hasGroundAt(worldX: number, worldY: number): boolean {
    return this.wallLookup(worldX, worldY);
  }
}
