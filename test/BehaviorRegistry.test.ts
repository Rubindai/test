import { describe, expect, it } from 'vitest';

import { createEnemyBehavior } from '../src/client/ai/EnemyBehaviorRegistry.js';
import { createPlayerBehavior } from '../src/client/player/PlayerBehaviorRegistry.js';

describe('Behavior registries', () => {
  it('creates known enemy behavior implementations', () => {
    const patrol = createEnemyBehavior('patrol-chase');
    const sentry = createEnemyBehavior('sentry');

    expect(patrol.type).toBe('patrol-chase');
    expect(sentry.type).toBe('sentry');
  });

  it('creates known player behavior implementations', () => {
    const classic = createPlayerBehavior('platformer-classic');
    const momentum = createPlayerBehavior('platformer-momentum');

    expect(classic.type).toBe('platformer-classic');
    expect(momentum.type).toBe('platformer-momentum');
  });
});
