import { describe, expect, it } from 'vitest';

import {
  resolveAttractionState,
  shouldAttractEnemy,
  shouldDropEnemyTrail
} from '../src/client/scenes/runtime/EnemyRuntimePolicy.js';
import {
  isExitRequirementMet,
  normalizeGoalRange,
  resolvePaintOwner
} from '../src/client/scenes/runtime/PaintRuntimePolicy.js';
import { getWinPrompt } from '../src/client/scenes/runtime/ProgressionRuntimePolicy.js';

describe('Runtime policies', () => {
  it('attracts enemies only when attraction is active and within radius', () => {
    expect(shouldAttractEnemy(false, 10, 10)).toBe(false);
    expect(shouldAttractEnemy(true, 100, 100)).toBe(true);
    expect(shouldAttractEnemy(true, 500, 0)).toBe(false);
  });

  it('spawns enemy trails only for grounded moving enemies that pass probability check', () => {
    expect(shouldDropEnemyTrail(false, 100, 0.1)).toBe(false);
    expect(shouldDropEnemyTrail(true, 5, 0.1)).toBe(false);
    expect(shouldDropEnemyTrail(true, 100, 0.5)).toBe(false);
    expect(shouldDropEnemyTrail(true, 100, 0.1)).toBe(true);
  });

  it('releases attracted enemies back to wander when attraction no longer applies', () => {
    expect(resolveAttractionState('WANDER', true)).toBe('ATTRACTED');
    expect(resolveAttractionState('ATTRACTED', true)).toBe('ATTRACTED');
    expect(resolveAttractionState('ATTRACTED', false)).toBe('WANDER');
    expect(resolveAttractionState('CHASE', false)).toBe('CHASE');
  });

  it('resolves paint owner using explicit owner first, then color fallback', () => {
    const playerColor = 0x2e86de;
    const enemyColor = 0xff4757;

    expect(resolvePaintOwner('player', enemyColor, playerColor, enemyColor)).toBe('player');
    expect(resolvePaintOwner(null, playerColor, playerColor, enemyColor)).toBe('player');
    expect(resolvePaintOwner(undefined, enemyColor, playerColor, enemyColor)).toBe('enemy');
    expect(resolvePaintOwner(undefined, 0xffffff, playerColor, enemyColor)).toBe(null);
  });

  it('normalizes goal ranges and evaluates exit requirement modes', () => {
    expect(normalizeGoalRange(80, 20)).toEqual({ lowerPercent: 20, upperPercent: 80 });
    expect(normalizeGoalRange(-5, 150)).toEqual({ lowerPercent: 0, upperPercent: 100 });

    const range = { lowerPercent: 30, upperPercent: 60 };
    expect(isExitRequirementMet(40, 50, 'closed-outside-range', range)).toBe(true);
    expect(isExitRequirementMet(10, 50, 'closed-outside-range', range)).toBe(false);
    expect(isExitRequirementMet(40, 50, 'closed-inside-range', range)).toBe(false);
    expect(isExitRequirementMet(10, 50, 'closed-inside-range', range)).toBe(true);
    expect(isExitRequirementMet(45, 50, 'closed-below-target', range)).toBe(false);
    expect(isExitRequirementMet(45, 50, 'closed-above-target', range)).toBe(true);
  });

  it('maps progression prompt to level availability', () => {
    expect(getWinPrompt(true)).toContain('Next Level');
    expect(getWinPrompt(false)).toContain('Restart');
  });
});
