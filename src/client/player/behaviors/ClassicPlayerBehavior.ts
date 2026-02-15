import type { PlayerBehavior, PlayerBehaviorContext, PlayerBehaviorHost } from '../PlayerBehavior.js';

export class ClassicPlayerBehavior implements PlayerBehavior {
  readonly type = 'platformer-classic' as const;

  private jumpHeld = false;

  private lastGroundedAt = Number.NEGATIVE_INFINITY;

  private lastJumpPressedAt = Number.NEGATIVE_INFINITY;

  update(host: PlayerBehaviorHost, context: PlayerBehaviorContext): void {
    const { input } = context;
    const { player, body, settings } = host;
    const grounded = body.touching.down || body.blocked.down;
    const now = context.time;

    if (grounded) {
      this.lastGroundedAt = now;
    }

    if (input.jump) {
      if (!this.jumpHeld) {
        this.lastJumpPressedAt = now;
      }
      this.jumpHeld = true;
    } else {
      this.jumpHeld = false;
    }

    player.setAccelerationX(0);
    body.setDragX(0);
    body.setMaxVelocity(settings.playerSpeed, settings.maxFallSpeed);

    if (input.left) {
      player.setVelocityX(-settings.playerSpeed);
    } else if (input.right) {
      player.setVelocityX(settings.playerSpeed);
    } else {
      player.setVelocityX(0);
    }

    const coyoteWindow = Math.max(0, settings.playerCoyoteTimeMs);
    const jumpBufferWindow = Math.max(0, settings.playerJumpBufferMs);
    const canUseCoyote = now - this.lastGroundedAt <= coyoteWindow;
    const hasBufferedJump = now - this.lastJumpPressedAt <= jumpBufferWindow;

    if (canUseCoyote && hasBufferedJump) {
      player.setVelocityY(-settings.playerJump);
      this.lastJumpPressedAt = Number.NEGATIVE_INFINITY;
      this.lastGroundedAt = Number.NEGATIVE_INFINITY;
    }
  }
}
