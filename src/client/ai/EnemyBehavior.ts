import type { EnemyBehaviorType, EnemyRuntimeConfig, LevelSettings } from '../types/domain.js';

export type EnemyAIState = 'WANDER' | 'CHASE' | 'ATTRACTED';

export interface EnemyBehaviorHost {
  x: number;
  y: number;
  body: Phaser.Physics.Arcade.Body | Phaser.Physics.Arcade.StaticBody | null;
  config: EnemyRuntimeConfig;
  aiState: EnemyAIState;
  setAccelerationX(value: number): void;
  setVelocityX(value: number): void;
  setVelocityY(value: number): void;
  hasGroundAt(worldX: number, worldY: number): boolean;
}

export interface EnemyBehaviorContext {
  time: number;
  player: Phaser.Physics.Arcade.Sprite;
  gridSize: number;
  settings: Pick<
    LevelSettings,
    | 'enemyWanderSpeed'
    | 'enemyChaseSpeed'
    | 'enemySentrySpeed'
    | 'enemyAcceleration'
    | 'enemySentryAcceleration'
    | 'enemyJumpVelocity'
    | 'enemyJumpCooldownMs'
  >;
}

export interface EnemyBehavior {
  readonly type: EnemyBehaviorType;
  update(host: EnemyBehaviorHost, context: EnemyBehaviorContext): void;
}
