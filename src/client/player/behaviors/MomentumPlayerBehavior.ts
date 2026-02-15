import type { PlayerBehavior, PlayerBehaviorContext, PlayerBehaviorHost } from '../PlayerBehavior.js';

export class MomentumPlayerBehavior implements PlayerBehavior {
  readonly type = 'platformer-momentum' as const;

  private jumpHeld = false;

  private lastGroundedAt = Number.NEGATIVE_INFINITY;

  private lastJumpPressedAt = Number.NEGATIVE_INFINITY;

  update(host: PlayerBehaviorHost, context: PlayerBehaviorContext): void {
    const { player, body, settings } = host;
    const { input } = context;
    const now = context.time;

    const moving = input.left || input.right;
    const direction = input.left ? -1 : input.right ? 1 : 0;
    const grounded = body.touching.down || body.blocked.down;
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

    const acceleration = settings.playerAcceleration;
    const groundDrag = settings.playerGroundDrag;
    const airControl = Math.max(0, Math.min(1, settings.playerAirControl));

    body.setMaxVelocity(settings.playerSpeed, settings.maxFallSpeed);

    if (moving) {
      const controlFactor = grounded ? 1 : airControl;
      player.setAccelerationX(direction * acceleration * controlFactor);
      body.setDragX(grounded ? groundDrag : 0);
    } else {
      player.setAccelerationX(0);
      body.setDragX(grounded ? groundDrag : 0);
      if (grounded && Math.abs(body.velocity.x) < settings.playerSpeed * 0.05) {
        player.setVelocityX(0);
      }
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
