import { PatrolChaseBehavior } from './behaviors/PatrolChaseBehavior.js';
import { SentryBehavior } from './behaviors/SentryBehavior.js';

import type { EnemyBehavior } from './EnemyBehavior.js';
import type { EnemyBehaviorType } from '../types/domain.js';

const behaviorFactories: Record<EnemyBehaviorType, () => EnemyBehavior> = {
  'patrol-chase': () => new PatrolChaseBehavior(),
  sentry: () => new SentryBehavior()
};

export function createEnemyBehavior(type: EnemyBehaviorType): EnemyBehavior {
  return (behaviorFactories[type] ?? behaviorFactories['patrol-chase'])();
}
