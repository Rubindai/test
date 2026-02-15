import type { EnemyBehavior, EnemyBehaviorContext, EnemyBehaviorHost } from '../EnemyBehavior.js';

export class PatrolChaseBehavior implements EnemyBehavior {
  readonly type = 'patrol-chase' as const;

  private spawnX = 0;

  private wanderTargetX = 0;

  private nextDecision = 0;

  private isWaiting = false;

  private jumpTimer = 0;

  private lastBoundaryHit = 0;

  private initialized = false;

  update(host: EnemyBehaviorHost, context: EnemyBehaviorContext): void {
    this.ensureInitialized(host);

    const body = host.body;
    if (!(body instanceof Phaser.Physics.Arcade.Body)) {
      return;
    }

    this.handleNavigation(
      host,
      context.time,
      context.gridSize,
      body,
      context.settings.enemyJumpVelocity,
      context.settings.enemyJumpCooldownMs
    );

    const dx = Math.abs(context.player.x - host.x);
    const dy = Math.abs(context.player.y - host.y);

    if (host.aiState !== 'CHASE' && dx < host.config.sightWidth && dy < host.config.sightHeight) {
      host.aiState = 'CHASE';
      this.isWaiting = false;
    } else if (host.aiState === 'CHASE' && (dx > host.config.chaseWidth || dy > host.config.chaseHeight)) {
      host.aiState = 'WANDER';
      this.spawnX = host.x;
      this.pickNewWanderTarget(host, context.time);
    }

    if (host.aiState === 'ATTRACTED') {
      body.setMaxVelocity(context.settings.enemyChaseSpeed, 1000);
      return;
    }

    if (host.aiState === 'CHASE') {
      const direction = context.player.x < host.x ? -1 : 1;
      host.setAccelerationX(direction * context.settings.enemyAcceleration);
      body.setMaxVelocity(context.settings.enemyChaseSpeed, 1000);

      if (
        context.player.y < host.y - context.gridSize &&
        body.blocked.down &&
        context.time > this.jumpTimer
      ) {
        if (
          Math.abs(context.player.x - host.x) < context.gridSize ||
          body.blocked.left ||
          body.blocked.right
        ) {
          host.setVelocityY(-context.settings.enemyJumpVelocity);
          this.jumpTimer = context.time + context.settings.enemyJumpCooldownMs;
        }
      }
      return;
    }

    body.setMaxVelocity(context.settings.enemyWanderSpeed, 1000);
    if (this.isWaiting) {
      host.setAccelerationX(0);
      if (context.time > this.nextDecision) {
        this.pickNewWanderTarget(host, context.time);
      }
      return;
    }

    const distanceToTarget = this.wanderTargetX - host.x;
    const direction = distanceToTarget > 0 ? 1 : -1;

    if (Math.abs(distanceToTarget) < 10) {
      host.setVelocityX(0);
      host.setAccelerationX(0);
      this.isWaiting = true;
      this.nextDecision = context.time + Phaser.Math.Between(1500, 3000);
      return;
    }

    host.setAccelerationX(direction * context.settings.enemyAcceleration);
  }

  private ensureInitialized(host: EnemyBehaviorHost): void {
    if (this.initialized) {
      return;
    }

    this.spawnX = host.x;
    this.wanderTargetX = host.x;
    this.initialized = true;
  }

  private handleNavigation(
    host: EnemyBehaviorHost,
    time: number,
    gridSize: number,
    body: Phaser.Physics.Arcade.Body,
    enemyJumpVelocity: number,
    enemyJumpCooldownMs: number
  ): void {
    if (!body.blocked.down) {
      return;
    }

    const direction =
      body.velocity.x !== 0 ? (body.velocity.x > 0 ? 1 : -1) : this.wanderTargetX > host.x ? 1 : -1;
    const lookAheadX = host.x + direction * gridSize * 0.7;

    if (Math.abs(body.velocity.x) > 10 && !host.hasGroundAt(lookAheadX, host.y + gridSize)) {
      let groundBelow = false;

      for (let drop = 2; drop <= 5; drop += 1) {
        if (host.hasGroundAt(lookAheadX, host.y + gridSize * drop)) {
          groundBelow = true;
          this.spawnX = host.x;
          break;
        }
      }

      if (!groundBelow) {
        this.handleBoundaryReversal(host, time);
      }
    }

    if ((body.blocked.left || body.blocked.right) && time > this.jumpTimer) {
      const dir = body.blocked.left ? -1 : 1;
      if (host.hasGroundAt(host.x + dir * gridSize, host.y - gridSize)) {
        host.setVelocityY(-enemyJumpVelocity);
        this.jumpTimer = time + enemyJumpCooldownMs;
        this.spawnX = host.x;
      } else if (time > this.lastBoundaryHit + 500) {
        this.handleBoundaryReversal(host, time);
      }
    }
  }

  private pickNewWanderTarget(host: EnemyBehaviorHost, time: number): void {
    this.isWaiting = false;
    let attempts = 0;
    let newTargetX = host.x;

    while (attempts < 5) {
      const offset = Phaser.Math.Between(-host.config.wanderRadius, host.config.wanderRadius);
      newTargetX = this.spawnX + offset;
      if (Math.abs(newTargetX - host.x) > 20) {
        break;
      }
      attempts += 1;
    }

    this.wanderTargetX = newTargetX;
    this.nextDecision = time + Phaser.Math.Between(4000, 8000);
  }

  private handleBoundaryReversal(host: EnemyBehaviorHost, time: number): void {
    this.lastBoundaryHit = time;
    host.setAccelerationX(0);
    host.setVelocityX(0);
    this.isWaiting = true;
    this.nextDecision = time + 1000;
  }
}
