import type { EnemyAIState } from '../../ai/EnemyBehavior.js';

export const ATTRACT_RADIUS = 400;
export const MIN_TRAIL_SPEED = 10;
export const TRAIL_SPAWN_PROBABILITY = 0.3;

export function shouldAttractEnemy(
  attracting: boolean,
  deltaX: number,
  deltaY: number,
  maxDistance = ATTRACT_RADIUS
): boolean {
  if (!attracting) {
    return false;
  }

  return deltaX * deltaX + deltaY * deltaY < maxDistance * maxDistance;
}

export function shouldDropEnemyTrail(
  isGrounded: boolean,
  velocityX: number,
  randomSample: number,
  probability = TRAIL_SPAWN_PROBABILITY
): boolean {
  if (!isGrounded) {
    return false;
  }

  if (Math.abs(velocityX) <= MIN_TRAIL_SPEED) {
    return false;
  }

  return randomSample < probability;
}

export function resolveAttractionState(currentState: EnemyAIState, isAttracted: boolean): EnemyAIState {
  if (isAttracted) {
    return 'ATTRACTED';
  }

  if (currentState === 'ATTRACTED') {
    return 'WANDER';
  }

  return currentState;
}
