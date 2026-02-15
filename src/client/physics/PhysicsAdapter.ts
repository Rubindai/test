import type { LevelData, PhysicsEngineType } from '../types/domain.js';

export interface PhysicsAdapter {
  readonly engine: PhysicsEngineType;
  createGameConfig(levelData: LevelData): Phaser.Types.Core.GameConfig;
}
