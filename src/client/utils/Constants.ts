import type { LevelSettings, Tool } from '../types/domain.js';

export interface RuntimeConfig {
  GRID_SIZE: number;
  TILE_SIZE: number;
}

export const runtimeConfig: RuntimeConfig = {
  GRID_SIZE: 40,
  TILE_SIZE: 10
};

export const DEFAULT_LEVEL_SETTINGS: Readonly<LevelSettings> = {
  playerColor: '#2e86de',
  enemyColor: '#ff4757',
  wallColorDefault: '#dddddd',
  spikeColorDefault: '#ff4757',
  bombColorDefault: '#f39c12',
  enemyBehaviorType: 'patrol-chase',
  playerBehaviorType: 'platformer-classic',
  targetPercent: 15,
  targetThresholds: [15],
  goalTeam: 'enemy',
  goalComposition: [{ color: '#ff4757', percent: 15 }],
  goalRangeLowerPercent: 0,
  goalRangeUpperPercent: 100,
  exitRuleMode: 'closed-below-target',
  playerPaintDecay: false,
  playerPaintDuration: 12,
  enemyTrailDecay: false,
  enemyTrailDuration: 10,
  bombDelayedDefault: false,
  bombDelaySecondsDefault: 3,
  bombFreezeSecondsDefault: 2,
  bombSprayRadiusTilesDefault: 1,
  bombSingleUseDefault: true,
  bombPaintDecayDefault: false,
  bombPaintDurationDefault: 8,
  bombFadeModeDefault: 'bomb',
  debugAI: true,
  physicsEngine: 'arcade',
  worldGravityY: 1000,
  maxFallSpeed: 1000,
  fireIntervalMs: 30,
  projectileSpeed: 700,
  projectileLifetimeMs: 1500,
  sightWidth: 6,
  sightHeight: 6,
  chaseWidth: 4,
  chaseHeight: 4,
  wanderRadius: 5,
  playerSpeed: 300,
  playerJump: 550,
  playerAirControl: 0.65,
  playerAcceleration: 2400,
  playerGroundDrag: 1200,
  playerCoyoteTimeMs: 100,
  playerJumpBufferMs: 120,
  enemyWanderSpeed: 80,
  enemyChaseSpeed: 160,
  enemySentrySpeed: 140,
  enemyAcceleration: 400,
  enemySentryAcceleration: 320,
  enemyAttractSpeed: 140,
  enemyJumpVelocity: 420,
  enemyJumpCooldownMs: 600,
  playerWidthScale: 1,
  playerHeightScale: 1,
  enemyWidthScale: 1,
  enemyHeightScale: 1,
  wallWidthScale: 1,
  wallHeightScale: 1,
  spikeWidthScale: 1,
  spikeHeightScale: 1,
  exitWidthScale: 1,
  exitHeightScale: 2
};

export const TOOLS: Record<Uppercase<Tool>, Tool> = {
  WALL: 'wall',
  SPIKE: 'spike',
  BOMB: 'bomb',
  PLAYER: 'player',
  ENEMY: 'enemy',
  EXIT: 'exit',
  ERASER: 'eraser',
  SELECT: 'select'
};

export const CONSTANTS = {
  WIDTH: 800,
  HEIGHT: 600,
  GRAVITY: 1000,
  CONFIG: runtimeConfig,
  DEFAULTS: DEFAULT_LEVEL_SETTINGS
} as const;
