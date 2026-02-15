import { projectPointToSurfaceFace } from './SurfaceImpact.js';

import type { BombFadeMode, LevelSettings, ObstacleData, Team } from '../../types/domain.js';

type FrozenTarget = Phaser.GameObjects.GameObject;

export interface BombPaintOptions {
  expiresAt?: number | null;
}

export interface BombRuntimeContext {
  scene: Phaser.Scene;
  bombs: Phaser.Physics.Arcade.StaticGroup;
  gridSize: number;
  settings: Pick<
    LevelSettings,
    | 'playerPaintDecay'
    | 'playerPaintDuration'
    | 'enemyTrailDecay'
    | 'enemyTrailDuration'
    | 'bombDelayedDefault'
    | 'bombDelaySecondsDefault'
    | 'bombFreezeSecondsDefault'
    | 'bombSprayRadiusTilesDefault'
    | 'bombSingleUseDefault'
    | 'bombPaintDecayDefault'
    | 'bombPaintDurationDefault'
    | 'bombFadeModeDefault'
  >;
  paintSurface: (
    x: number,
    y: number,
    color: number,
    sourceTeam: Team | null,
    options?: BombPaintOptions
  ) => void;
  freezeTarget: (target: FrozenTarget, durationSeconds: number) => void;
  isWallSurface?: (x: number, y: number) => boolean;
  logBombEvent?: (level: 'debug' | 'info' | 'warn', message: string, data?: Record<string, unknown>) => void;
}

export interface BombTouchContext {
  team: Team;
  color: number;
  target: FrozenTarget;
}

interface BombResolvedConfig {
  delayed: boolean;
  delaySeconds: number;
  freezeSeconds: number;
  sprayRadiusTiles: number;
  singleUse: boolean;
  bombPaintDecay: boolean;
  bombPaintDuration: number;
  bombFadeMode: BombFadeMode;
}

interface BombState {
  sprite: Phaser.Physics.Arcade.Image;
  config: BombResolvedConfig;
  active: boolean;
  triggeredAt: number | null;
  triggeredByTeam: Team | null;
  triggeredColor: number | null;
  timerText: Phaser.GameObjects.Text | null;
}

function obstacleKey(x: number, y: number): string {
  return `${Math.round(x)}:${Math.round(y)}`;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export class BombRuntimeSystem {
  private readonly scene: Phaser.Scene;

  private readonly bombs: Phaser.Physics.Arcade.StaticGroup;

  private readonly gridSize: number;

  private readonly settings: BombRuntimeContext['settings'];

  private readonly paintSurface: BombRuntimeContext['paintSurface'];

  private readonly freezeTarget: BombRuntimeContext['freezeTarget'];

  private readonly isWallSurface: Required<BombRuntimeContext>['isWallSurface'];

  private readonly logBombEvent: Required<BombRuntimeContext>['logBombEvent'];

  private readonly stateBySprite: Map<Phaser.Physics.Arcade.Image, BombState>;

  constructor(context: BombRuntimeContext) {
    this.scene = context.scene;
    this.bombs = context.bombs;
    this.gridSize = Math.max(1, context.gridSize);
    this.settings = context.settings;
    this.paintSurface = context.paintSurface;
    this.freezeTarget = context.freezeTarget;
    this.isWallSurface = context.isWallSurface ?? (() => true);
    this.logBombEvent = context.logBombEvent ?? (() => {});
    this.stateBySprite = new Map();
  }

  syncBombs(obstacles: readonly ObstacleData[]): void {
    this.stateBySprite.forEach((state) => {
      state.timerText?.destroy();
    });
    this.stateBySprite.clear();

    const bombsByPosition = new Map<string, ObstacleData>();
    obstacles.forEach((obstacle) => {
      if (obstacle.type !== 'bomb') {
        return;
      }
      bombsByPosition.set(obstacleKey(obstacle.x, obstacle.y), obstacle);
    });

    let bombSprites: Phaser.Physics.Arcade.Image[];
    try {
      bombSprites = this.bombs.getChildren() as Phaser.Physics.Arcade.Image[];
    } catch {
      return;
    }

    bombSprites.forEach((sprite) => {
      const obstacle = bombsByPosition.get(obstacleKey(sprite.x, sprite.y));
      const config = this.resolveBombConfig(obstacle);
      this.stateBySprite.set(sprite, {
        sprite,
        config,
        active: true,
        triggeredAt: null,
        triggeredByTeam: null,
        triggeredColor: null,
        timerText: null
      });
    });
  }

  update(time: number): void {
    this.stateBySprite.forEach((state) => {
      if (!state.active || state.triggeredAt === null) {
        return;
      }

      const remainingMs = state.config.delaySeconds * 1000 - (time - state.triggeredAt);
      if (remainingMs <= 0) {
        const triggerTeam = state.triggeredByTeam;
        const triggerColor = state.triggeredColor;
        if (!triggerTeam || typeof triggerColor !== 'number') {
          this.resetTriggeredState(state);
          return;
        }
        this.explode(state, triggerTeam, triggerColor, time);
        return;
      }

      this.ensureTimerText(state);
      if (state.timerText) {
        state.timerText.setPosition(state.sprite.x, state.sprite.y - this.gridSize * 0.62);
        state.timerText.setText((remainingMs / 1000).toFixed(1));
      }
    });
  }

  onBombTouched(bombObject: unknown, touch: BombTouchContext, now: number): void {
    const bombSprite = this.resolveBombSprite(bombObject);
    if (!bombSprite) {
      return;
    }

    const state = this.stateBySprite.get(bombSprite);
    if (!state || !state.active) {
      return;
    }

    this.freezeTarget(touch.target, state.config.freezeSeconds);

    if (state.config.delayed) {
      if (state.triggeredAt !== null) {
        return;
      }
      state.triggeredAt = now;
      state.triggeredByTeam = touch.team;
      state.triggeredColor = touch.color;
      this.ensureTimerText(state);
      return;
    }

    this.explode(state, touch.team, touch.color, now);
  }

  resolveBombSprite(...candidates: unknown[]): Phaser.Physics.Arcade.Image | null {
    for (let i = 0; i < candidates.length; i += 1) {
      const candidate = candidates[i];
      const fromCandidate = this.resolveCandidateBombSprite(candidate);
      if (fromCandidate) {
        return fromCandidate;
      }
    }
    return null;
  }

  private resolveCandidateBombSprite(candidate: unknown): Phaser.Physics.Arcade.Image | null {
    if (typeof candidate === 'object' && candidate !== null) {
      const candidateSprite = candidate as Phaser.Physics.Arcade.Image;
      if (this.stateBySprite.has(candidateSprite)) {
        return candidateSprite;
      }
    }

    const owner =
      typeof candidate === 'object' && candidate !== null && 'gameObject' in candidate
        ? (candidate as { gameObject?: unknown }).gameObject
        : null;

    if (typeof owner === 'object' && owner !== null) {
      const ownerSprite = owner as Phaser.Physics.Arcade.Image;
      if (this.stateBySprite.has(ownerSprite)) {
        return ownerSprite;
      }
    }

    return null;
  }

  private resolveBombConfig(obstacle: ObstacleData | undefined): BombResolvedConfig {
    return {
      delayed: obstacle?.delayed ?? this.settings.bombDelayedDefault,
      delaySeconds: clamp(obstacle?.delaySeconds ?? this.settings.bombDelaySecondsDefault, 0.1, 30),
      freezeSeconds: clamp(obstacle?.freezeSeconds ?? this.settings.bombFreezeSecondsDefault, 0, 15),
      sprayRadiusTiles: Math.round(
        clamp(obstacle?.sprayRadiusTiles ?? this.settings.bombSprayRadiusTilesDefault, 0, 4)
      ),
      singleUse: obstacle?.singleUse ?? this.settings.bombSingleUseDefault,
      bombPaintDecay: obstacle?.bombPaintDecay ?? this.settings.bombPaintDecayDefault,
      bombPaintDuration: clamp(
        obstacle?.bombPaintDuration ?? this.settings.bombPaintDurationDefault,
        0.1,
        300
      ),
      bombFadeMode: obstacle?.bombFadeMode ?? this.settings.bombFadeModeDefault
    };
  }

  private ensureTimerText(state: BombState): void {
    if (state.timerText) {
      state.timerText.setVisible(true);
      return;
    }

    state.timerText = this.scene.add
      .text(state.sprite.x, state.sprite.y - this.gridSize * 0.62, state.config.delaySeconds.toFixed(1), {
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#000000',
        strokeThickness: 3
      })
      .setOrigin(0.5)
      .setDepth(12);
  }

  private explode(state: BombState, team: Team, color: number, now: number): void {
    const radius = Math.max(0, state.config.sprayRadiusTiles);
    const paintExpiry = this.resolvePaintExpiry(state.config, team, now);
    const candidateTiles = (radius * 2 + 1) ** 2;
    let paintedWallTargets = 0;

    for (let dx = -radius; dx <= radius; dx += 1) {
      for (let dy = -radius; dy <= radius; dy += 1) {
        const x = state.sprite.x + dx * this.gridSize;
        const y = state.sprite.y + dy * this.gridSize;
        if (!this.isWallSurface(x, y)) {
          continue;
        }
        const impact = projectPointToSurfaceFace(state.sprite.x, state.sprite.y, x, y, this.gridSize);
        paintedWallTargets += 1;
        this.paintSurface(impact.x, impact.y, color, team, paintExpiry);
      }
    }

    this.logBombEvent('debug', 'Bomb explosion resolved', {
      x: state.sprite.x,
      y: state.sprite.y,
      team,
      radiusTiles: radius,
      candidateTiles,
      paintedWallTargets
    });

    if (state.config.singleUse) {
      state.active = false;
      state.sprite.setVisible(false);
      state.sprite.disableBody(true, true);
      state.timerText?.destroy();
      state.timerText = null;
      return;
    }

    this.resetTriggeredState(state);
  }

  private resetTriggeredState(state: BombState): void {
    state.triggeredAt = null;
    state.triggeredByTeam = null;
    state.triggeredColor = null;
    if (state.timerText) {
      state.timerText.setVisible(false);
    }
  }

  private resolvePaintExpiry(
    config: BombResolvedConfig,
    team: Team,
    now: number
  ): BombPaintOptions | undefined {
    if (config.bombFadeMode === 'team') {
      return undefined;
    }

    if (!config.bombPaintDecay) {
      return { expiresAt: null };
    }

    return {
      expiresAt: now + Math.max(1, Math.round(config.bombPaintDuration * 1000))
    };
  }
}
