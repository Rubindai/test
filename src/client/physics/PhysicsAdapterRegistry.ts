import { ArcadePhysicsAdapter } from './ArcadePhysicsAdapter.js';
import { logger } from '../utils/Logger.js';

import type { PhysicsAdapter } from './PhysicsAdapter.js';
import type { LevelData, PhysicsEngineType } from '../types/domain.js';

const adapters: Record<PhysicsEngineType, PhysicsAdapter> = {
  arcade: new ArcadePhysicsAdapter()
};

export function getPhysicsAdapter(engine: PhysicsEngineType): PhysicsAdapter {
  return adapters[engine] ?? adapters.arcade;
}

export function createGameConfig(levelData: LevelData): Phaser.Types.Core.GameConfig {
  const engine = levelData.settings.physicsEngine;
  const adapter = getPhysicsAdapter(engine);

  if (adapter.engine !== engine) {
    logger.warn(`Unknown physics engine \"${engine}\", falling back to \"${adapter.engine}\".`);
  }

  return adapter.createGameConfig(levelData);
}
