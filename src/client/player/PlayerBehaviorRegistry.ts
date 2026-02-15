import { ClassicPlayerBehavior } from './behaviors/ClassicPlayerBehavior.js';
import { MomentumPlayerBehavior } from './behaviors/MomentumPlayerBehavior.js';

import type { PlayerBehavior } from './PlayerBehavior.js';
import type { PlayerBehaviorType } from '../types/domain.js';

const playerBehaviorFactories: Record<PlayerBehaviorType, () => PlayerBehavior> = {
  'platformer-classic': () => new ClassicPlayerBehavior(),
  'platformer-momentum': () => new MomentumPlayerBehavior()
};

export function createPlayerBehavior(type: PlayerBehaviorType): PlayerBehavior {
  return (playerBehaviorFactories[type] ?? playerBehaviorFactories['platformer-classic'])();
}
