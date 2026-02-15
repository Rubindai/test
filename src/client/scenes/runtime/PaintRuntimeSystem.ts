import { CoverageSystem } from './CoverageSystem.js';
import { isExitRequirementMet, normalizeGoalRange } from './PaintRuntimePolicy.js';
import { toColor } from './SceneColor.js';

import type { GoalRequirement, LevelSettings, Team } from '../../types/domain.js';

type PaintCollisionObject =
  | Phaser.Types.Physics.Arcade.GameObjectWithBody
  | Phaser.Tilemaps.Tile
  | Phaser.Physics.Arcade.Body
  | Phaser.Physics.Arcade.StaticBody;

export interface PaintRuntimeCallbacks {
  onCoverageUpdated: (
    coverageEntries: readonly CoverageHUDEntry[],
    goalEntries: readonly CoverageHUDEntry[],
    isExitActive: boolean
  ) => void;
  onExitActivated: () => void;
}

export interface CoverageHUDEntry {
  color: string;
  currentPercent: number;
  requiredPercent: number | null;
  met: boolean;
}

export interface PaintRuntimeContext {
  physics: Phaser.Physics.Arcade.ArcadePhysics;
  projectiles: Phaser.Physics.Arcade.Group;
  splats: Phaser.GameObjects.Group;
  coverageSystem: CoverageSystem;
  tileSize: number;
  settings: Pick<
    LevelSettings,
    | 'playerColor'
    | 'enemyColor'
    | 'goalComposition'
    | 'goalRangeLowerPercent'
    | 'goalRangeUpperPercent'
    | 'exitRuleMode'
    | 'targetPercent'
    | 'targetThresholds'
    | 'projectileSpeed'
    | 'projectileLifetimeMs'
    | 'playerPaintDecay'
    | 'playerPaintDuration'
    | 'enemyTrailDecay'
    | 'enemyTrailDuration'
  >;
  callbacks: PaintRuntimeCallbacks;
}

const PROJECTILE_DESPAWN_MARGIN = 80;
const SPLAT_ALPHA = 0.9;
const SPLAT_FADE_WINDOW_MS = 250;

interface GoalProgress {
  color: string;
  requiredPercent: number | null;
  currentPercent: number;
  met: boolean;
}

export interface PaintApplicationOptions {
  expiresAt?: number | null;
}

export class PaintRuntimeSystem {
  private readonly physics: Phaser.Physics.Arcade.ArcadePhysics;

  private readonly projectiles: Phaser.Physics.Arcade.Group;

  private readonly splats: Phaser.GameObjects.Group;

  private readonly coverageSystem: CoverageSystem;

  private readonly tileSize: number;

  private readonly settings: Pick<
    LevelSettings,
    | 'playerColor'
    | 'enemyColor'
    | 'goalComposition'
    | 'goalRangeLowerPercent'
    | 'goalRangeUpperPercent'
    | 'exitRuleMode'
    | 'targetPercent'
    | 'targetThresholds'
    | 'projectileSpeed'
    | 'projectileLifetimeMs'
    | 'playerPaintDecay'
    | 'playerPaintDuration'
    | 'enemyTrailDecay'
    | 'enemyTrailDuration'
  >;

  private readonly callbacks: PaintRuntimeCallbacks;

  private exitActive: boolean;

  private readonly expiringSplats: Set<Phaser.GameObjects.Image>;

  private readonly splatsByCell: Map<string, Phaser.GameObjects.Image>;

  private clockTime: number;

  constructor(context: PaintRuntimeContext) {
    this.physics = context.physics;
    this.projectiles = context.projectiles;
    this.splats = context.splats;
    this.coverageSystem = context.coverageSystem;
    this.tileSize = Math.max(1, context.tileSize);
    this.settings = context.settings;
    this.callbacks = context.callbacks;
    this.exitActive = false;
    this.expiringSplats = new Set();
    this.splatsByCell = new Map();
    this.clockTime = 0;
  }

  isExitActive(): boolean {
    return this.exitActive;
  }

  syncCoverage(): void {
    this.updateCoverage();
  }

  update(time: number, levelWidth: number, levelHeight: number): void {
    this.clockTime = time;

    const children = this.projectiles.getChildren() as Phaser.Physics.Arcade.Image[];
    children.forEach((projectile) => {
      if (!projectile.active) {
        return;
      }

      const body = projectile.body as Phaser.Physics.Arcade.Body | null;
      if (!body) {
        return;
      }

      const firedAtData = projectile.getData('firedAt');
      const firedAt = typeof firedAtData === 'number' ? firedAtData : time;
      const outOfBounds =
        projectile.x < -PROJECTILE_DESPAWN_MARGIN ||
        projectile.y < -PROJECTILE_DESPAWN_MARGIN ||
        projectile.x > levelWidth + PROJECTILE_DESPAWN_MARGIN ||
        projectile.y > levelHeight + PROJECTILE_DESPAWN_MARGIN;
      const expired = time - firedAt >= this.settings.projectileLifetimeMs;

      if (outOfBounds || expired) {
        this.recycleProjectile(projectile);
      }
    });

    if (this.coverageSystem.expirePaint(time)) {
      this.updateCoverage();
    }

    this.updateExpiringSplats(time);
  }

  fireProjectile(
    startX: number,
    startY: number,
    targetX: number,
    targetY: number,
    colorHex: string,
    ownerTeam: Team,
    firedAt: number
  ): void {
    const projectile = this.projectiles.get(startX, startY) as Phaser.Physics.Arcade.Image | null;
    if (!projectile?.body) {
      return;
    }

    projectile.setActive(true).setVisible(true);
    const color = toColor(colorHex);
    projectile
      .setTint(color)
      .setData('ownerColor', color)
      .setData('ownerTeam', ownerTeam)
      .setData('firedAt', firedAt);

    this.physics.velocityFromRotation(
      Phaser.Math.Angle.Between(startX, startY, targetX, targetY),
      this.settings.projectileSpeed,
      (projectile.body as Phaser.Physics.Arcade.Body).velocity
    );
  }

  onPaintHit(projectileObject: PaintCollisionObject, _surfaceObject: PaintCollisionObject): void {
    if (!('setActive' in projectileObject) || !('getData' in projectileObject)) {
      return;
    }

    const projectile = projectileObject as Phaser.Physics.Arcade.Image;
    const ownerColor = projectile.getData('ownerColor');
    const ownerTeamData = projectile.getData('ownerTeam');
    const ownerTeam = ownerTeamData === 'player' || ownerTeamData === 'enemy' ? ownerTeamData : null;

    if (typeof ownerColor === 'number') {
      this.paintSurface(projectile.x, projectile.y, ownerColor, ownerTeam);
    }

    this.recycleProjectile(projectile);
  }

  paintSurface(
    x: number,
    y: number,
    color: number,
    sourceTeam: Team | null,
    options: PaintApplicationOptions = {}
  ): void {
    const now = this.resolveNow();
    const splat = this.acquireSplat(x, y);
    const expiresAt =
      options.expiresAt !== undefined ? options.expiresAt : this.resolvePaintExpiry(sourceTeam, now);
    if (splat) {
      splat.setActive(true).setVisible(true).setTint(color).setDepth(1).setAlpha(SPLAT_ALPHA);
      this.applySplatLifetime(splat, expiresAt);
    }

    if (this.coverageSystem.applyPaint(x, y, color, expiresAt)) {
      this.updateCoverage();
    }
  }

  private updateCoverage(): void {
    const exitRuleMode = this.settings.exitRuleMode;
    const goalRange = normalizeGoalRange(
      this.settings.goalRangeLowerPercent,
      this.settings.goalRangeUpperPercent
    );
    const usesRangeRule = exitRuleMode === 'closed-outside-range' || exitRuleMode === 'closed-inside-range';
    const goals = this.resolveGoalComposition();
    const requirements: GoalProgress[] = goals.map((goal) => {
      const colorValue = toColor(goal.color);
      const progress = this.coverageSystem.getColorProgress(colorValue, goal.percent);
      return {
        color: goal.color,
        requiredPercent: usesRangeRule ? null : goal.percent,
        currentPercent: progress.percent,
        met: isExitRequirementMet(progress.percent, goal.percent, exitRuleMode, goalRange)
      };
    });
    const nextExitActive = requirements.length > 0 && requirements.every((requirement) => requirement.met);

    if (nextExitActive && !this.exitActive) {
      this.callbacks.onExitActivated();
    }
    this.exitActive = nextExitActive;

    const coverageEntries = requirements.map<CoverageHUDEntry>((requirement) => ({
      color: requirement.color,
      currentPercent: requirement.currentPercent,
      requiredPercent: null,
      met: true
    }));
    const goalEntries = requirements.map<CoverageHUDEntry>((requirement) => ({
      color: requirement.color,
      currentPercent: requirement.currentPercent,
      requiredPercent: requirement.requiredPercent,
      met: requirement.met
    }));
    this.callbacks.onCoverageUpdated(coverageEntries, goalEntries, this.exitActive);
  }

  private recycleProjectile(projectile: Phaser.Physics.Arcade.Image): void {
    projectile.setActive(false).setVisible(false);
    const body = projectile.body as Phaser.Physics.Arcade.Body | null;
    body?.stop();
  }

  private resolveSplatLifetimeMs(sourceTeam: Team | null): number | null {
    if (sourceTeam === 'player') {
      if (!this.settings.playerPaintDecay) {
        return null;
      }
      return Math.max(1, Math.round(this.settings.playerPaintDuration * 1000));
    }

    if (sourceTeam === 'enemy') {
      if (!this.settings.enemyTrailDecay) {
        return null;
      }
      return Math.max(1, Math.round(this.settings.enemyTrailDuration * 1000));
    }

    return null;
  }

  private resolvePaintExpiry(sourceTeam: Team | null, now: number): number | null {
    const lifetimeMs = this.resolveSplatLifetimeMs(sourceTeam);
    if (lifetimeMs === null) {
      return null;
    }
    return now + lifetimeMs;
  }

  private applySplatLifetime(splat: Phaser.GameObjects.Image, expiresAt: number | null): void {
    if (expiresAt === null) {
      splat.setData('paintExpiresAt', null);
      splat.setData('paintLifetimeMs', null);
      this.expiringSplats.delete(splat);
      return;
    }

    const lifetimeMs = Math.max(1, expiresAt - this.resolveNow());
    splat.setData('paintExpiresAt', expiresAt);
    splat.setData('paintLifetimeMs', lifetimeMs);
    this.expiringSplats.add(splat);
  }

  private updateExpiringSplats(now: number): void {
    if (this.expiringSplats.size === 0) {
      return;
    }

    this.expiringSplats.forEach((splat) => {
      if (!splat.active) {
        this.expiringSplats.delete(splat);
        return;
      }

      const expiresAtData = splat.getData('paintExpiresAt');
      const expiresAt = typeof expiresAtData === 'number' ? expiresAtData : null;
      if (expiresAt === null) {
        this.expiringSplats.delete(splat);
        splat.setAlpha(SPLAT_ALPHA);
        return;
      }

      const remaining = expiresAt - now;
      if (remaining <= 0) {
        splat.setActive(false).setVisible(false).setAlpha(SPLAT_ALPHA);
        this.expiringSplats.delete(splat);
        return;
      }

      if (remaining <= SPLAT_FADE_WINDOW_MS) {
        splat.setAlpha(Math.max(0, (remaining / SPLAT_FADE_WINDOW_MS) * SPLAT_ALPHA));
        return;
      }

      splat.setAlpha(SPLAT_ALPHA);
    });
  }

  private resolveNow(): number {
    return this.clockTime > 0 ? this.clockTime : Date.now();
  }

  private resolveGoalComposition(): GoalRequirement[] {
    const configured = this.settings.goalComposition;
    if (Array.isArray(configured) && configured.length > 0) {
      const byColor = new Map<string, number>();
      configured.forEach((goal) => {
        if (!goal || typeof goal.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(goal.color)) {
          return;
        }
        const color = goal.color.toLowerCase();
        const percent = Math.round(Math.max(0, Math.min(100, goal.percent)));
        const current = byColor.get(color);
        if (current === undefined || percent > current) {
          byColor.set(color, percent);
        }
      });

      const normalized = Array.from(byColor.entries()).map(([color, percent]) => ({
        color: color as GoalRequirement['color'],
        percent
      }));
      if (normalized.length > 0) {
        return normalized;
      }
    }

    const targetThresholds = this.resolveTargetThresholds();
    const fallbackPercent =
      targetThresholds[targetThresholds.length - 1] ?? Math.round(this.settings.targetPercent);
    return [{ color: this.settings.enemyColor, percent: fallbackPercent }];
  }

  private resolveTargetThresholds(): number[] {
    const configured = this.settings.targetThresholds;
    if (!Array.isArray(configured) || configured.length === 0) {
      return [Math.round(this.settings.targetPercent)];
    }

    const normalized = configured
      .filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
      .map((value) => Math.round(Math.min(100, Math.max(0, value))));

    if (!normalized.length) {
      return [Math.round(this.settings.targetPercent)];
    }

    return [...new Set(normalized)].sort((left, right) => left - right);
  }

  private acquireSplat(x: number, y: number): Phaser.GameObjects.Image | null {
    const { key, centerX, centerY } = this.resolveSplatCell(x, y);
    const existing = this.splatsByCell.get(key);
    if (existing) {
      existing.setPosition(centerX, centerY);
      this.expiringSplats.delete(existing);
      existing.setData('paintExpiresAt', null);
      existing.setData('paintLifetimeMs', null);
      existing.setAlpha(SPLAT_ALPHA);
      return existing;
    }

    const created = this.splats.get(centerX, centerY) as Phaser.GameObjects.Image | null;
    if (!created) {
      return null;
    }

    this.splatsByCell.set(key, created);
    this.expiringSplats.delete(created);
    created.setData('paintExpiresAt', null);
    created.setData('paintLifetimeMs', null);
    created.setAlpha(SPLAT_ALPHA);
    return created;
  }

  private resolveSplatCell(x: number, y: number): { key: string; centerX: number; centerY: number } {
    const cellX = Math.floor(x / this.tileSize);
    const cellY = Math.floor(y / this.tileSize);
    return {
      key: `${cellX}:${cellY}`,
      centerX: cellX * this.tileSize + this.tileSize / 2,
      centerY: cellY * this.tileSize + this.tileSize / 2
    };
  }
}
