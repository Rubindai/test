import type { EnemyData, LevelSettings, ObstacleData } from '../types/domain.js';

export type EnemyContextKey = keyof Pick<
  EnemyData,
  | 'sightWidth'
  | 'sightHeight'
  | 'chaseWidth'
  | 'chaseHeight'
  | 'wanderRadius'
  | 'enemyWidthScale'
  | 'enemyHeightScale'
  | 'enemyColor'
>;

type SettingBinding = readonly [id: string, key: keyof LevelSettings];
type EnemyBinding = readonly [id: string, key: EnemyContextKey];
export type ObstacleContextKey = keyof Pick<
  ObstacleData,
  | 'color'
  | 'delayed'
  | 'delaySeconds'
  | 'freezeSeconds'
  | 'sprayRadiusTiles'
  | 'singleUse'
  | 'bombPaintDecay'
  | 'bombPaintDuration'
  | 'bombFadeMode'
>;
type ObstacleBinding = readonly [id: string, key: ObstacleContextKey];

const GLOBAL_SETTING_BINDINGS: readonly SettingBinding[] = [
  ['input-global-sight-width', 'sightWidth'],
  ['input-global-sight-height', 'sightHeight'],
  ['input-global-chase-width', 'chaseWidth'],
  ['input-global-chase-height', 'chaseHeight'],
  ['input-global-wander-radius', 'wanderRadius'],
  ['input-global-enemy-w-c', 'enemyWidthScale'],
  ['input-global-enemy-h-c', 'enemyHeightScale'],
  ['input-global-enemy-behavior', 'enemyBehaviorType'],
  ['input-wall-w-c', 'wallWidthScale'],
  ['input-wall-h-c', 'wallHeightScale'],
  ['input-wall-color-default', 'wallColorDefault'],
  ['input-spike-w-c', 'spikeWidthScale'],
  ['input-spike-h-c', 'spikeHeightScale'],
  ['input-spike-color-default', 'spikeColorDefault'],
  ['input-bomb-color-default', 'bombColorDefault'],
  ['input-world-gravity-y', 'worldGravityY'],
  ['input-max-fall-speed', 'maxFallSpeed'],
  ['input-fire-interval-ms', 'fireIntervalMs'],
  ['input-projectile-speed', 'projectileSpeed'],
  ['input-projectile-lifetime-ms', 'projectileLifetimeMs'],
  ['input-player-accel', 'playerAcceleration'],
  ['input-player-ground-drag', 'playerGroundDrag'],
  ['input-player-coyote-ms', 'playerCoyoteTimeMs'],
  ['input-player-buffer-ms', 'playerJumpBufferMs'],
  ['input-enemy-wander-speed', 'enemyWanderSpeed'],
  ['input-enemy-chase-speed', 'enemyChaseSpeed'],
  ['input-enemy-sentry-speed', 'enemySentrySpeed'],
  ['input-enemy-accel', 'enemyAcceleration'],
  ['input-enemy-sentry-accel', 'enemySentryAcceleration'],
  ['input-enemy-attract-speed', 'enemyAttractSpeed'],
  ['input-enemy-jump-velocity', 'enemyJumpVelocity'],
  ['input-enemy-jump-cooldown-ms', 'enemyJumpCooldownMs'],
  ['input-enemy-color', 'enemyColor'],
  ['input-debug-ai', 'debugAI']
];

const LOCAL_ENEMY_BINDINGS: readonly EnemyBinding[] = [
  ['input-local-sight-width', 'sightWidth'],
  ['input-local-sight-height', 'sightHeight'],
  ['input-local-chase-width', 'chaseWidth'],
  ['input-local-chase-height', 'chaseHeight'],
  ['input-local-wander-radius', 'wanderRadius'],
  ['input-local-enemy-w-c', 'enemyWidthScale'],
  ['input-local-enemy-h-c', 'enemyHeightScale'],
  ['input-local-enemy-color', 'enemyColor']
];

const LOCAL_OBSTACLE_BINDINGS: readonly ObstacleBinding[] = [
  ['input-local-obstacle-color', 'color'],
  ['input-local-bomb-delayed', 'delayed'],
  ['input-local-bomb-delay-seconds', 'delaySeconds'],
  ['input-local-bomb-freeze-seconds', 'freezeSeconds'],
  ['input-local-bomb-spray-radius', 'sprayRadiusTiles'],
  ['input-local-bomb-single-use', 'singleUse'],
  ['input-local-bomb-paint-decay', 'bombPaintDecay'],
  ['input-local-bomb-paint-duration', 'bombPaintDuration'],
  ['input-local-bomb-fade-mode', 'bombFadeMode']
];

const OTHER_SETTING_BINDINGS: readonly SettingBinding[] = [
  ['input-player-color', 'playerColor'],
  ['input-player-paint-decay', 'playerPaintDecay'],
  ['input-player-paint-duration', 'playerPaintDuration'],
  ['input-enemy-trail-decay', 'enemyTrailDecay'],
  ['input-enemy-trail-duration', 'enemyTrailDuration'],
  ['input-bomb-delayed-default', 'bombDelayedDefault'],
  ['input-bomb-delay-seconds-default', 'bombDelaySecondsDefault'],
  ['input-bomb-freeze-seconds-default', 'bombFreezeSecondsDefault'],
  ['input-bomb-spray-radius-default', 'bombSprayRadiusTilesDefault'],
  ['input-bomb-single-use-default', 'bombSingleUseDefault'],
  ['input-bomb-paint-decay-default', 'bombPaintDecayDefault'],
  ['input-bomb-paint-duration-default', 'bombPaintDurationDefault'],
  ['input-bomb-fade-mode-default', 'bombFadeModeDefault'],
  ['input-goal-range-lower', 'goalRangeLowerPercent'],
  ['input-goal-range-upper', 'goalRangeUpperPercent'],
  ['input-exit-rule-mode', 'exitRuleMode'],
  ['input-player-speed', 'playerSpeed'],
  ['input-player-jump', 'playerJump'],
  ['input-player-behavior', 'playerBehaviorType'],
  ['input-player-air-control', 'playerAirControl'],
  ['input-player-w-c', 'playerWidthScale'],
  ['input-player-h-c', 'playerHeightScale'],
  ['input-exit-w-c', 'exitWidthScale'],
  ['input-exit-h-c', 'exitHeightScale']
];

function toMap<TKey extends string>(
  bindings: readonly (readonly [id: string, key: TKey])[]
): Readonly<Partial<Record<string, TKey>>> {
  return Object.freeze(
    bindings.reduce<Partial<Record<string, TKey>>>((map, [id, key]) => {
      map[id] = key;
      return map;
    }, {})
  );
}

export const GLOBAL_SETTING_INPUT_MAP: Readonly<Partial<Record<string, keyof LevelSettings>>> =
  toMap(GLOBAL_SETTING_BINDINGS);

export const LOCAL_ENEMY_INPUT_MAP: Readonly<Partial<Record<string, EnemyContextKey>>> =
  toMap(LOCAL_ENEMY_BINDINGS);

export const LOCAL_OBSTACLE_INPUT_MAP: Readonly<Partial<Record<string, ObstacleContextKey>>> =
  toMap(LOCAL_OBSTACLE_BINDINGS);

export const OTHER_SETTING_INPUT_MAP: Readonly<Partial<Record<string, keyof LevelSettings>>> =
  toMap(OTHER_SETTING_BINDINGS);

export const UI_GLOBAL_SETTING_BINDINGS: readonly SettingBinding[] = Object.freeze([
  ...OTHER_SETTING_BINDINGS,
  ...GLOBAL_SETTING_BINDINGS
]);

export const UI_LOCAL_ENEMY_OVERRIDE_BINDINGS: readonly EnemyBinding[] = Object.freeze(LOCAL_ENEMY_BINDINGS);
export const UI_LOCAL_OBSTACLE_OVERRIDE_BINDINGS: readonly ObstacleBinding[] =
  Object.freeze(LOCAL_OBSTACLE_BINDINGS);

const GRID_SETTING_INPUT_IDS = [
  'input-cell-size',
  'input-tiles-w',
  'input-tiles-h',
  'input-size-w-px',
  'input-size-h-px'
] as const;

const DERIVED_SETTING_INPUT_IDS = [
  'input-global-enemy-w-px',
  'input-global-enemy-h-px',
  'input-local-enemy-w-px',
  'input-local-enemy-h-px',
  'input-player-w-px',
  'input-player-h-px',
  'input-wall-w-px',
  'input-wall-h-px',
  'input-spike-w-px',
  'input-spike-h-px',
  'input-exit-w-px',
  'input-exit-h-px'
] as const;

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

export const SETTING_INPUT_IDS: readonly string[] = Object.freeze(
  unique([
    ...Object.keys(GLOBAL_SETTING_INPUT_MAP),
    ...Object.keys(LOCAL_ENEMY_INPUT_MAP),
    ...Object.keys(LOCAL_OBSTACLE_INPUT_MAP),
    ...Object.keys(OTHER_SETTING_INPUT_MAP),
    ...GRID_SETTING_INPUT_IDS,
    ...DERIVED_SETTING_INPUT_IDS
  ])
);
