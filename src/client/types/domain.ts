export type Team = 'player' | 'enemy';

export type EditorMode = 'EDIT' | 'PLAY';

export type Tool = 'wall' | 'spike' | 'bomb' | 'player' | 'enemy' | 'exit' | 'eraser' | 'select';

export type HexColor = `#${string}`;

export const BOMB_FADE_MODES = ['bomb', 'team'] as const;
export type BombFadeMode = (typeof BOMB_FADE_MODES)[number];

export const ENEMY_BEHAVIOR_TYPES = ['patrol-chase', 'sentry'] as const;
export type EnemyBehaviorType = (typeof ENEMY_BEHAVIOR_TYPES)[number];

export const PHYSICS_ENGINE_TYPES = ['arcade'] as const;
export type PhysicsEngineType = (typeof PHYSICS_ENGINE_TYPES)[number];

export const OBSTACLE_TYPES = ['wall', 'spike', 'bomb'] as const;
export type ObstacleType = (typeof OBSTACLE_TYPES)[number];

export const PLAYER_BEHAVIOR_TYPES = ['platformer-classic', 'platformer-momentum'] as const;
export type PlayerBehaviorType = (typeof PLAYER_BEHAVIOR_TYPES)[number];

export const EXIT_RULE_MODES = [
  'closed-below-target',
  'closed-above-target',
  'closed-outside-range',
  'closed-inside-range'
] as const;
export type ExitRuleMode = (typeof EXIT_RULE_MODES)[number];

export interface GridPosition {
  x: number;
  y: number;
}

export interface EnemyBehaviorTuning {
  sightWidth?: number;
  sightHeight?: number;
  chaseWidth?: number;
  chaseHeight?: number;
  wanderRadius?: number;
}

export interface EnemyAppearanceTuning {
  enemyWidthScale?: number;
  enemyHeightScale?: number;
  enemyColor?: HexColor;
}

export interface EnemyIdentity {
  id?: string;
  name?: string;
}

export interface EnemyData extends GridPosition, EnemyBehaviorTuning, EnemyAppearanceTuning, EnemyIdentity {
  behaviorType?: EnemyBehaviorType;
}

export interface ObstacleData extends GridPosition {
  type: ObstacleType;
  collidable?: boolean;
  lethal?: boolean;
  color?: HexColor;
  delayed?: boolean;
  delaySeconds?: number;
  freezeSeconds?: number;
  sprayRadiusTiles?: number;
  singleUse?: boolean;
  bombPaintDecay?: boolean;
  bombPaintDuration?: number;
  bombFadeMode?: BombFadeMode;
}

export interface GoalRequirement {
  color: HexColor;
  percent: number;
}

export interface LevelSettings {
  playerColor: HexColor;
  enemyColor: HexColor;
  wallColorDefault: HexColor;
  spikeColorDefault: HexColor;
  bombColorDefault: HexColor;
  enemyBehaviorType: EnemyBehaviorType;
  playerBehaviorType: PlayerBehaviorType;
  targetPercent: number;
  targetThresholds: number[];
  goalTeam: Team;
  goalComposition: GoalRequirement[];
  goalRangeLowerPercent: number;
  goalRangeUpperPercent: number;
  exitRuleMode: ExitRuleMode;
  playerPaintDecay: boolean;
  playerPaintDuration: number;
  enemyTrailDecay: boolean;
  enemyTrailDuration: number;
  bombDelayedDefault: boolean;
  bombDelaySecondsDefault: number;
  bombFreezeSecondsDefault: number;
  bombSprayRadiusTilesDefault: number;
  bombSingleUseDefault: boolean;
  bombPaintDecayDefault: boolean;
  bombPaintDurationDefault: number;
  bombFadeModeDefault: BombFadeMode;
  debugAI: boolean;
  physicsEngine: PhysicsEngineType;
  worldGravityY: number;
  maxFallSpeed: number;
  fireIntervalMs: number;
  projectileSpeed: number;
  projectileLifetimeMs: number;
  sightWidth: number;
  sightHeight: number;
  chaseWidth: number;
  chaseHeight: number;
  wanderRadius: number;
  playerSpeed: number;
  playerJump: number;
  playerAirControl: number;
  playerAcceleration: number;
  playerGroundDrag: number;
  playerCoyoteTimeMs: number;
  playerJumpBufferMs: number;
  enemyWanderSpeed: number;
  enemyChaseSpeed: number;
  enemySentrySpeed: number;
  enemyAcceleration: number;
  enemySentryAcceleration: number;
  enemyAttractSpeed: number;
  enemyJumpVelocity: number;
  enemyJumpCooldownMs: number;
  playerWidthScale: number;
  playerHeightScale: number;
  enemyWidthScale: number;
  enemyHeightScale: number;
  wallWidthScale: number;
  wallHeightScale: number;
  spikeWidthScale: number;
  spikeHeightScale: number;
  exitWidthScale: number;
  exitHeightScale: number;
}

export interface LevelData {
  id: string;
  name: string;
  width: number;
  height: number;
  cellSize: number;
  obstacles: ObstacleData[];
  walls: GridPosition[];
  enemies: EnemyData[];
  playerStart: GridPosition;
  exit: GridPosition;
  settings: LevelSettings;
}

export interface CoverageCell extends GridPosition {
  owner: Team | null;
}

export interface EnemySelection {
  type: 'enemy';
  index: number;
  obj: EnemyData;
}

export interface PlayerSelection {
  type: 'player';
  obj: GridPosition;
}

export interface ExitSelection {
  type: 'exit';
  obj: GridPosition;
}

export interface ObstacleSelection {
  type: 'obstacle';
  obstacleType: ObstacleType;
  index: number;
  color: HexColor;
  obj: GridPosition | ObstacleData;
}

export type SelectedObject = EnemySelection | PlayerSelection | ExitSelection | ObstacleSelection;

export interface EnemyRuntimeConfig {
  sightWidth: number;
  sightHeight: number;
  chaseWidth: number;
  chaseHeight: number;
  wanderRadius: number;
}
