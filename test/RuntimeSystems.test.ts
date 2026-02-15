import { describe, expect, it } from 'vitest';

import { CollidableIndex } from '../src/client/scenes/runtime/CollidableIndex.js';
import { CoverageSystem } from '../src/client/scenes/runtime/CoverageSystem.js';

describe('Runtime systems', () => {
  it('tracks coverage incrementally and computes percent by goal color', () => {
    const coverage = new CoverageSystem(40, 10);
    coverage.registerSurface(100, 100);
    const playerColor = 0x2e86de;
    const enemyColor = 0xff4757;

    const before = coverage.getColorProgress(playerColor, 1);
    expect(before.total).toBe(1);
    expect(before.percent).toBe(0);

    const changed = coverage.applyPaint(100, 100, playerColor);
    expect(changed).toBe(true);

    const afterPlayer = coverage.getColorProgress(playerColor, 50);
    expect(afterPlayer.count).toBe(1);
    expect(afterPlayer.percent).toBe(100);
    expect(afterPlayer.reachedTarget).toBe(true);

    const duplicatePaint = coverage.applyPaint(101, 99, playerColor);
    expect(duplicatePaint).toBe(false);

    const changedOwner = coverage.applyPaint(100, 100, enemyColor);
    expect(changedOwner).toBe(true);

    const afterEnemy = coverage.getColorProgress(enemyColor, 50);
    expect(afterEnemy.count).toBe(1);
    expect(afterEnemy.percent).toBe(100);
    expect(afterEnemy.reachedTarget).toBe(true);
  });

  it('does not increase coverage for repeated same-color paints on one surface', () => {
    const coverage = new CoverageSystem(40, 10);
    coverage.registerSurface(100, 100);
    const playerColor = 0x2e86de;

    expect(coverage.applyPaint(100, 100, playerColor)).toBe(true);
    expect(coverage.applyPaint(119, 119, playerColor)).toBe(false);
    expect(coverage.applyPaint(81, 81, playerColor)).toBe(false);

    const progress = coverage.getColorProgress(playerColor, 50);
    expect(progress.total).toBe(1);
    expect(progress.count).toBe(1);
    expect(progress.percent).toBe(100);
  });

  it('returns zero progress when no coverable surfaces exist', () => {
    const coverage = new CoverageSystem(40, 10);
    const progress = coverage.getColorProgress(0x2e86de, 10);

    expect(progress.total).toBe(0);
    expect(progress.count).toBe(0);
    expect(progress.percent).toBe(0);
    expect(progress.reachedTarget).toBe(false);
  });

  it('drops coverage when temporary paint expires', () => {
    const coverage = new CoverageSystem(40, 10);
    coverage.registerSurface(100, 100);
    const playerColor = 0x2e86de;

    const now = 5000;
    const changed = coverage.applyPaint(100, 100, playerColor, now + 300);
    expect(changed).toBe(true);
    expect(coverage.getColorProgress(playerColor, 1).count).toBe(1);

    expect(coverage.expirePaint(now + 200)).toBe(false);
    expect(coverage.getColorProgress(playerColor, 1).count).toBe(1);

    expect(coverage.expirePaint(now + 300)).toBe(true);
    expect(coverage.getColorProgress(playerColor, 1).count).toBe(0);
    expect(coverage.getColorProgress(playerColor, 1).percent).toBe(0);
  });

  it('keeps permanent paint when no expiry is provided', () => {
    const coverage = new CoverageSystem(40, 10);
    coverage.registerSurface(100, 100);
    const playerColor = 0x2e86de;

    expect(coverage.applyPaint(100, 100, playerColor)).toBe(true);
    expect(coverage.getColorProgress(playerColor, 1).count).toBe(1);
    expect(coverage.expirePaint(9_999_999)).toBe(false);
    expect(coverage.getColorProgress(playerColor, 1).count).toBe(1);
  });

  it('indexes collidable tiles with grid-aware neighborhood checks', () => {
    const index = new CollidableIndex(40);
    expect(index.hasAny()).toBe(false);

    index.add(100, 100);
    expect(index.hasAny()).toBe(true);
    expect(index.hasNearby(101, 99)).toBe(true);
    expect(index.hasNearby(60, 100)).toBe(true);
    expect(index.hasNearby(500, 500)).toBe(false);
  });
});
