import { MainScene } from '../scenes/MainScene.js';
import { CONSTANTS } from '../utils/Constants.js';

import type { PhysicsAdapter } from './PhysicsAdapter.js';
import type { LevelData } from '../types/domain.js';

export class ArcadePhysicsAdapter implements PhysicsAdapter {
  readonly engine = 'arcade' as const;

  createGameConfig(levelData: LevelData): Phaser.Types.Core.GameConfig {
    const gravityY = levelData.settings.worldGravityY ?? CONSTANTS.GRAVITY;
    const isLightTheme = typeof document !== 'undefined' && document.body.classList.contains('light-theme');

    return {
      type: Phaser.AUTO,
      width: levelData.width || CONSTANTS.WIDTH,
      height: levelData.height || CONSTANTS.HEIGHT,
      parent: 'phaser-game',
      backgroundColor: isLightTheme ? '#eef3f9' : '#111111',
      physics: {
        default: 'arcade',
        arcade: { gravity: { x: 0, y: gravityY }, debug: false }
      },
      scene: [MainScene]
    };
  }
}
