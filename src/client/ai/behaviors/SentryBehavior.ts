import type { EnemyBehavior, EnemyBehaviorContext, EnemyBehaviorHost } from '../EnemyBehavior.js';

export class SentryBehavior implements EnemyBehavior {
  readonly type = 'sentry' as const;

  private jumpTimer = 0;

  update(host: EnemyBehaviorHost, context: EnemyBehaviorContext): void {
    const body = host.body;
    if (!(body instanceof Phaser.Physics.Arcade.Body)) {
      return;
    }

    const dx = Math.abs(context.player.x - host.x);
    const dy = Math.abs(context.player.y - host.y);
    const inSight = dx < host.config.sightWidth && dy < host.config.sightHeight;

    if (host.aiState === 'ATTRACTED' || inSight) {
      host.aiState = 'CHASE';
    } else {
      host.aiState = 'WANDER';
    }

    if (host.aiState === 'CHASE') {
      const direction = context.player.x < host.x ? -1 : 1;
      host.setAccelerationX(direction * context.settings.enemySentryAcceleration);
      body.setMaxVelocity(context.settings.enemySentrySpeed, 1000);

      if (
        context.player.y < host.y - context.gridSize &&
        body.blocked.down &&
        context.time > this.jumpTimer
      ) {
        host.setVelocityY(-context.settings.enemyJumpVelocity);
        this.jumpTimer = context.time + context.settings.enemyJumpCooldownMs;
      }
      return;
    }

    host.setAccelerationX(0);
    host.setVelocityX(0);
    body.setMaxVelocity(0, 1000);
  }
}
