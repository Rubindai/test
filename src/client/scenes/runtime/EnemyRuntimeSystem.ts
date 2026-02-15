import { resolveAttractionState, shouldAttractEnemy, shouldDropEnemyTrail } from './EnemyRuntimePolicy.js';
import { toColor } from './SceneColor.js';
import { Enemy } from '../../entities/Enemy.js';
import { runtimeConfig } from '../../utils/Constants.js';

import type { LevelSettings } from '../../types/domain.js';

export interface EnemyRuntimeContext {
  enemyGroup: Phaser.Physics.Arcade.Group;
  player: Phaser.Physics.Arcade.Sprite;
  pointer: Phaser.Input.Pointer;
  settings: Pick<
    LevelSettings,
    | 'debugAI'
    | 'enemyColor'
    | 'enemyWanderSpeed'
    | 'enemyChaseSpeed'
    | 'enemySentrySpeed'
    | 'enemyAcceleration'
    | 'enemySentryAcceleration'
    | 'enemyAttractSpeed'
    | 'enemyJumpVelocity'
    | 'enemyJumpCooldownMs'
  >;
  attractGraphics: Phaser.GameObjects.Graphics;
  debugGraphics: Phaser.GameObjects.Graphics;
  paintTrail: (x: number, y: number, color: number) => void;
}

export class EnemyRuntimeSystem {
  private readonly random: () => number;

  constructor(random: () => number = Math.random) {
    this.random = random;
  }

  update(context: EnemyRuntimeContext, time: number): void {
    const attracting = context.pointer.rightButtonDown();
    const playerX = context.player.x;
    const playerY = context.player.y;
    const gridSize = runtimeConfig.GRID_SIZE;
    const defaultEnemyColor = toColor(context.settings.enemyColor);

    context.attractGraphics.clear();
    context.debugGraphics.clear();

    context.enemyGroup.getChildren().forEach((child) => {
      if (!(child instanceof Enemy)) {
        return;
      }

      const body = child.body as Phaser.Physics.Arcade.Body | null;
      if (!body) {
        return;
      }

      const frozenUntil = child.getData('frozenUntil');
      if (typeof frozenUntil === 'number' && frozenUntil > time) {
        body.setAllowGravity(false);
        body.stop();
        return;
      }
      body.setAllowGravity(true);

      if (context.settings.debugAI) {
        const { sightWidth, sightHeight, chaseWidth, chaseHeight } = child.config;
        context.debugGraphics
          .lineStyle(2, 0xf1c40f, 0.5)
          .strokeRect(child.x - sightWidth, child.y - sightHeight, sightWidth * 2, sightHeight * 2);
        context.debugGraphics
          .fillStyle(0xff4757, 0.1)
          .fillRect(child.x - chaseWidth, child.y - chaseHeight, chaseWidth * 2, chaseHeight * 2);
      }

      const deltaX = playerX - child.x;
      const deltaY = playerY - child.y;
      const isAttracted = shouldAttractEnemy(attracting, deltaX, deltaY);
      child.aiState = resolveAttractionState(child.aiState, isAttracted);

      if (isAttracted) {
        context.attractGraphics.lineStyle(3, 0x00d2ff, 0.8).lineBetween(playerX, playerY, child.x, child.y);
        child.setVelocityX(
          deltaX < 0 ? -context.settings.enemyAttractSpeed : context.settings.enemyAttractSpeed
        );
      }

      child.update(time, context.player, context.settings);

      if (shouldDropEnemyTrail(body.blocked.down, body.velocity.x, this.random())) {
        const paintColor = child.paintColor ?? defaultEnemyColor;
        context.paintTrail(child.x, child.y + gridSize * 0.4, paintColor);
      }
    });
  }
}
