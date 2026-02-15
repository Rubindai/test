import {
  type GoalNormalizationLimits,
  normalizeGoalComposition,
  normalizeTargetThresholds
} from './GoalNormalization.js';
import {
  BOMB_FADE_MODES,
  ENEMY_BEHAVIOR_TYPES,
  EXIT_RULE_MODES,
  OBSTACLE_TYPES,
  PHYSICS_ENGINE_TYPES,
  PLAYER_BEHAVIOR_TYPES
} from '../../types/domain.js';
import { CONSTANTS, DEFAULT_LEVEL_SETTINGS } from '../../utils/Constants.js';
import { ensureEnemyIdentity } from '../../utils/EnemyIdentity.js';
import { resolveObstacleDefaultColor } from '../../utils/ObstacleColors.js';
import {
  resolveObstacleOverrideBaseline as resolveObstacleOverrideBaselineFromDefaults,
  type ObstacleOverrideKey as SharedObstacleOverrideKey
} from '../../utils/ObstacleOverrideDefaults.js';

import type {
  BombFadeMode,
  EnemyBehaviorType,
  EnemyData,
  ExitRuleMode,
  GridPosition,
  HexColor,
  LevelData,
  LevelSettings,
  ObstacleData,
  ObstacleType,
  PlayerBehaviorType,
  PhysicsEngineType,
  Team
} from '../../types/domain.js';

export const MIN_GRID_SIZE = 10;
export const MIN_MAP_TILES = 5;
export const MAX_GRID_SIZE = 120;
export const MAX_MAP_TILES = 200;
export const LEVEL_SCHEMA_VERSION = 3 as const;
const MAX_MOVEMENT_VALUE = 5000;
const MAX_SCALE_VALUE = 10;
const MAX_TUNING_CELLS = MAX_MAP_TILES;
const MIN_GRAVITY_VALUE = 0;
const MAX_GRAVITY_VALUE = 5000;
const MIN_TIMING_MS = 0;
const MAX_TIMING_MS = 10000;
const MIN_PROJECTILE_SPEED = 50;
const MAX_PROJECTILE_SPEED = 3000;
const MIN_TARGET_THRESHOLD_PERCENT = 0;
const MAX_TARGET_THRESHOLD_PERCENT = 100;
const MAX_TARGET_THRESHOLD_COUNT = 8;
const MAX_GOAL_REQUIREMENT_COUNT = 8;
const MIN_PAINT_DURATION_SECONDS = 0.1;
const MAX_PAINT_DURATION_SECONDS = 300;
const MIN_BOMB_DELAY_SECONDS = 0.1;
const MAX_BOMB_DELAY_SECONDS = 30;
const MIN_BOMB_FREEZE_SECONDS = 0;
const MAX_BOMB_FREEZE_SECONDS = 15;
const MIN_BOMB_SPRAY_RADIUS = 0;
const MAX_BOMB_SPRAY_RADIUS = 4;
const GOAL_NORMALIZATION_LIMITS: GoalNormalizationLimits = Object.freeze({
  minPercent: MIN_TARGET_THRESHOLD_PERCENT,
  maxPercent: MAX_TARGET_THRESHOLD_PERCENT,
  maxThresholdCount: MAX_TARGET_THRESHOLD_COUNT,
  maxGoalRequirementCount: MAX_GOAL_REQUIREMENT_COUNT
});

interface RecordLike {
  [key: string]: unknown;
}

export interface LevelCatalogPayload {
  schemaVersion: typeof LEVEL_SCHEMA_VERSION;
  currentLevelIndex: number;
  levels: unknown[];
}

function isRecord(value: unknown): value is RecordLike {
  return typeof value === 'object' && value !== null;
}

function asString(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim().length > 0 ? value : fallback;
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function asOptionalNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function asOptionalBoolean(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function asColor(value: unknown, fallback: HexColor): HexColor {
  if (typeof value !== 'string') {
    return fallback;
  }

  return /^#[0-9a-f]{6}$/i.test(value) ? (value as HexColor) : fallback;
}

function asSupportedString<TType extends string>(
  value: unknown,
  supported: readonly TType[],
  fallback: TType
): TType {
  return typeof value === 'string' && supported.includes(value as TType) ? (value as TType) : fallback;
}

function asEnemyBehaviorType(value: unknown, fallback: EnemyBehaviorType): EnemyBehaviorType {
  return asSupportedString(value, ENEMY_BEHAVIOR_TYPES, fallback);
}

function asPlayerBehaviorType(value: unknown, fallback: PlayerBehaviorType): PlayerBehaviorType {
  return asSupportedString(value, PLAYER_BEHAVIOR_TYPES, fallback);
}

function asPhysicsEngineType(value: unknown, fallback: PhysicsEngineType): PhysicsEngineType {
  return asSupportedString(value, PHYSICS_ENGINE_TYPES, fallback);
}

function asObstacleType(value: unknown, fallback: ObstacleType): ObstacleType {
  return asSupportedString(value, OBSTACLE_TYPES, fallback);
}

function asBombFadeMode(value: unknown, fallback: BombFadeMode): BombFadeMode {
  return asSupportedString(value, BOMB_FADE_MODES, fallback);
}

function asExitRuleMode(value: unknown, fallback: ExitRuleMode): ExitRuleMode {
  return asSupportedString(value, EXIT_RULE_MODES, fallback);
}

function asTeam(value: unknown, fallback: Team): Team {
  return value === 'player' || value === 'enemy' ? value : fallback;
}

function sanitizeLevelId(value: string, fallback: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  return slug.length > 0 ? slug : fallback;
}

export function clamp(value: number, min: number, max = Number.POSITIVE_INFINITY): number {
  return Math.min(max, Math.max(min, value));
}

export function deepClone<T>(value: T): T {
  if (typeof structuredClone === 'function') {
    return structuredClone(value);
  }

  return JSON.parse(JSON.stringify(value)) as T;
}

export function snapToGrid(value: number, cellSize: number): number {
  return Math.floor(value / cellSize) * cellSize + cellSize / 2;
}

export function normalizePoint(value: unknown, fallback: GridPosition, cellSize: number): GridPosition {
  if (!isRecord(value)) {
    return { x: snapToGrid(fallback.x, cellSize), y: snapToGrid(fallback.y, cellSize) };
  }

  const x = snapToGrid(asNumber(value.x, fallback.x), cellSize);
  const y = snapToGrid(asNumber(value.y, fallback.y), cellSize);
  return { x, y };
}

function clampGridCoordinate(value: number, cellSize: number, limit: number): number {
  const minCenter = cellSize / 2;
  const maxCenter = Math.max(minCenter, limit - cellSize / 2);
  return clamp(value, minCenter, maxCenter);
}

function clampPointToBounds(
  point: GridPosition,
  width: number,
  height: number,
  cellSize: number
): GridPosition {
  return {
    x: clampGridCoordinate(point.x, cellSize, width),
    y: clampGridCoordinate(point.y, cellSize, height)
  };
}

function clampObjectToBounds<TValue extends GridPosition>(
  value: TValue,
  width: number,
  height: number,
  cellSize: number
): TValue {
  const point = clampPointToBounds(value, width, height, cellSize);
  return {
    ...value,
    x: point.x,
    y: point.y
  };
}

function normalizeEnemy(value: unknown, cellSize: number, defaults: LevelSettings): EnemyData | null {
  if (!isRecord(value)) {
    return null;
  }

  const xRaw = asOptionalNumber(value.x);
  const yRaw = asOptionalNumber(value.y);
  if (xRaw === undefined || yRaw === undefined) {
    return null;
  }

  const normalized: EnemyData = {
    x: snapToGrid(xRaw, cellSize),
    y: snapToGrid(yRaw, cellSize)
  };

  const optionalNumberFields: Array<
    keyof Pick<
      EnemyData,
      | 'sightWidth'
      | 'sightHeight'
      | 'chaseWidth'
      | 'chaseHeight'
      | 'wanderRadius'
      | 'enemyWidthScale'
      | 'enemyHeightScale'
    >
  > = [
    'sightWidth',
    'sightHeight',
    'chaseWidth',
    'chaseHeight',
    'wanderRadius',
    'enemyWidthScale',
    'enemyHeightScale'
  ];

  optionalNumberFields.forEach((field) => {
    const parsed = asOptionalNumber(value[field]);
    if (parsed !== undefined) {
      normalized[field] = parsed;
    }
  });

  if (typeof value.enemyColor === 'string') {
    normalized.enemyColor = asColor(value.enemyColor, defaults.enemyColor);
  }

  if (typeof value.id === 'string' && value.id.trim().length > 0) {
    normalized.id = value.id.trim().toLowerCase();
  }

  if (typeof value.name === 'string' && value.name.trim().length > 0) {
    normalized.name = value.name.trim().slice(0, 48);
  }

  if (typeof value.behaviorType === 'string') {
    normalized.behaviorType = asEnemyBehaviorType(value.behaviorType, defaults.enemyBehaviorType);
  }

  return normalized;
}

function normalizeObstacle(value: unknown, cellSize: number, defaults: LevelSettings): ObstacleData | null {
  if (!isRecord(value)) {
    return null;
  }

  const xRaw = asOptionalNumber(value.x);
  const yRaw = asOptionalNumber(value.y);
  if (xRaw === undefined || yRaw === undefined) {
    return null;
  }

  const type = asObstacleType(value.type, 'wall');
  const normalized: ObstacleData = {
    type,
    x: snapToGrid(xRaw, cellSize),
    y: snapToGrid(yRaw, cellSize)
  };

  if (typeof value.color === 'string') {
    const defaultColor = resolveObstacleDefaultColor(type, defaults);
    const color = asColor(value.color, defaultColor);
    if (color !== defaultColor) {
      normalized.color = color;
    }
  }

  if (typeof value.collidable === 'boolean') {
    normalized.collidable = value.collidable;
  }

  if (typeof value.lethal === 'boolean') {
    normalized.lethal = value.lethal;
  }

  if (type === 'bomb') {
    const delayed = asOptionalBoolean(value.delayed);
    if (delayed !== undefined) {
      normalized.delayed = delayed;
    }

    const delaySeconds = asOptionalNumber(value.delaySeconds);
    if (delaySeconds !== undefined) {
      normalized.delaySeconds = clamp(delaySeconds, MIN_BOMB_DELAY_SECONDS, MAX_BOMB_DELAY_SECONDS);
    }

    const freezeSeconds = asOptionalNumber(value.freezeSeconds);
    if (freezeSeconds !== undefined) {
      normalized.freezeSeconds = clamp(freezeSeconds, MIN_BOMB_FREEZE_SECONDS, MAX_BOMB_FREEZE_SECONDS);
    }

    const sprayRadiusTiles = asOptionalNumber(value.sprayRadiusTiles);
    if (sprayRadiusTiles !== undefined) {
      normalized.sprayRadiusTiles = Math.round(
        clamp(sprayRadiusTiles, MIN_BOMB_SPRAY_RADIUS, MAX_BOMB_SPRAY_RADIUS)
      );
    }

    const singleUse = asOptionalBoolean(value.singleUse);
    if (singleUse !== undefined) {
      normalized.singleUse = singleUse;
    }

    const bombPaintDecay = asOptionalBoolean(value.bombPaintDecay);
    if (bombPaintDecay !== undefined) {
      normalized.bombPaintDecay = bombPaintDecay;
    }

    const bombPaintDuration = asOptionalNumber(value.bombPaintDuration);
    if (bombPaintDuration !== undefined) {
      normalized.bombPaintDuration = clamp(
        bombPaintDuration,
        MIN_PAINT_DURATION_SECONDS,
        MAX_PAINT_DURATION_SECONDS
      );
    }

    if (typeof value.bombFadeMode === 'string') {
      normalized.bombFadeMode = asBombFadeMode(value.bombFadeMode, defaults.bombFadeModeDefault);
    }
  }

  return normalized;
}

export function createDefaultWalls(cellSize: number): GridPosition[] {
  const walls: GridPosition[] = [];
  const tilesWide = Math.max(1, Math.floor(CONSTANTS.WIDTH / cellSize));
  const floorY = snapToGrid(CONSTANTS.HEIGHT - cellSize / 2, cellSize);

  for (let i = 0; i < tilesWide; i += 1) {
    walls.push({ x: snapToGrid(cellSize / 2 + i * cellSize, cellSize), y: floorY });
  }

  return walls;
}

export function createDefaultSettings(): LevelSettings {
  return {
    ...DEFAULT_LEVEL_SETTINGS,
    targetThresholds: [...DEFAULT_LEVEL_SETTINGS.targetThresholds],
    goalComposition: DEFAULT_LEVEL_SETTINGS.goalComposition.map((entry) => ({ ...entry }))
  };
}

export function createDefaultIdentity(index = 0): Pick<LevelData, 'id' | 'name'> {
  const displayIndex = index + 1;
  return {
    id: `level-${displayIndex}`,
    name: `Level ${displayIndex}`
  };
}

export function createDefaultLevel(index: number, cellSize: number): LevelData {
  const playerStart = {
    x: snapToGrid(CONSTANTS.WIDTH * 0.2, cellSize),
    y: snapToGrid(CONSTANTS.HEIGHT - cellSize * 2, cellSize)
  };
  const exit = {
    x: snapToGrid(CONSTANTS.WIDTH * 0.8, cellSize),
    y: snapToGrid(CONSTANTS.HEIGHT - cellSize * 2, cellSize)
  };

  return {
    ...createDefaultIdentity(index),
    width: CONSTANTS.WIDTH,
    height: CONSTANTS.HEIGHT,
    cellSize,
    obstacles: [],
    walls: createDefaultWalls(cellSize),
    enemies: [],
    playerStart,
    exit,
    settings: createDefaultSettings()
  };
}

export function clampLevelIndex(index: number, levelCount: number): number {
  if (levelCount <= 1) {
    return 0;
  }

  return Math.min(Math.max(index, 0), levelCount - 1);
}

export function parseCatalogPayload(source: unknown): LevelCatalogPayload | null {
  if (!isRecord(source) || source.schemaVersion !== LEVEL_SCHEMA_VERSION || !Array.isArray(source.levels)) {
    return null;
  }

  return {
    schemaVersion: LEVEL_SCHEMA_VERSION,
    levels: source.levels,
    currentLevelIndex: Math.floor(asNumber(source.currentLevelIndex, 0))
  };
}

export function normalizeLevelData(source: unknown, fallback: LevelData): LevelData {
  if (!isRecord(source)) {
    return deepClone(fallback);
  }

  const baseSettings = createDefaultSettings();
  const rawSettings = isRecord(source.settings) ? source.settings : {};
  const resolvedPlayerColor = asColor(rawSettings.playerColor, baseSettings.playerColor);
  const resolvedEnemyColor = asColor(rawSettings.enemyColor, baseSettings.enemyColor);
  const fallbackTargetPercent = clamp(
    asNumber(rawSettings.targetPercent, baseSettings.targetPercent),
    MIN_TARGET_THRESHOLD_PERCENT,
    MAX_TARGET_THRESHOLD_PERCENT
  );
  const targetThresholds = normalizeTargetThresholds(
    rawSettings.targetThresholds,
    [fallbackTargetPercent],
    GOAL_NORMALIZATION_LIMITS
  );
  const resolvedTargetPercent = targetThresholds[targetThresholds.length - 1] ?? fallbackTargetPercent;
  const parsedGoalRangeLowerPercent = clamp(
    asNumber(rawSettings.goalRangeLowerPercent, baseSettings.goalRangeLowerPercent),
    MIN_TARGET_THRESHOLD_PERCENT,
    MAX_TARGET_THRESHOLD_PERCENT
  );
  const parsedGoalRangeUpperPercent = clamp(
    asNumber(rawSettings.goalRangeUpperPercent, baseSettings.goalRangeUpperPercent),
    MIN_TARGET_THRESHOLD_PERCENT,
    MAX_TARGET_THRESHOLD_PERCENT
  );
  const goalRangeLowerPercent = Math.min(parsedGoalRangeLowerPercent, parsedGoalRangeUpperPercent);
  const goalRangeUpperPercent = Math.max(parsedGoalRangeLowerPercent, parsedGoalRangeUpperPercent);
  const goalComposition = normalizeGoalComposition(
    rawSettings.goalComposition,
    [{ color: resolvedEnemyColor, percent: resolvedTargetPercent }],
    { playerColor: resolvedPlayerColor, enemyColor: resolvedEnemyColor },
    GOAL_NORMALIZATION_LIMITS
  );

  const settings: LevelSettings = {
    ...baseSettings,
    playerColor: resolvedPlayerColor,
    enemyColor: resolvedEnemyColor,
    wallColorDefault: asColor(rawSettings.wallColorDefault, baseSettings.wallColorDefault),
    spikeColorDefault: asColor(rawSettings.spikeColorDefault, baseSettings.spikeColorDefault),
    bombColorDefault: asColor(rawSettings.bombColorDefault, baseSettings.bombColorDefault),
    enemyBehaviorType: asEnemyBehaviorType(rawSettings.enemyBehaviorType, baseSettings.enemyBehaviorType),
    playerBehaviorType: asPlayerBehaviorType(rawSettings.playerBehaviorType, baseSettings.playerBehaviorType),
    targetPercent: resolvedTargetPercent,
    targetThresholds,
    goalTeam: rawSettings.goalTeam === 'player' ? 'player' : 'enemy',
    goalComposition,
    goalRangeLowerPercent,
    goalRangeUpperPercent,
    exitRuleMode: asExitRuleMode(rawSettings.exitRuleMode, baseSettings.exitRuleMode),
    playerPaintDecay: asBoolean(rawSettings.playerPaintDecay, baseSettings.playerPaintDecay),
    playerPaintDuration: clamp(
      asNumber(rawSettings.playerPaintDuration, baseSettings.playerPaintDuration),
      MIN_PAINT_DURATION_SECONDS,
      MAX_PAINT_DURATION_SECONDS
    ),
    enemyTrailDecay: asBoolean(rawSettings.enemyTrailDecay, baseSettings.enemyTrailDecay),
    enemyTrailDuration: clamp(
      asNumber(rawSettings.enemyTrailDuration, baseSettings.enemyTrailDuration),
      MIN_PAINT_DURATION_SECONDS,
      MAX_PAINT_DURATION_SECONDS
    ),
    bombDelayedDefault: asBoolean(rawSettings.bombDelayedDefault, baseSettings.bombDelayedDefault),
    bombDelaySecondsDefault: clamp(
      asNumber(rawSettings.bombDelaySecondsDefault, baseSettings.bombDelaySecondsDefault),
      MIN_BOMB_DELAY_SECONDS,
      MAX_BOMB_DELAY_SECONDS
    ),
    bombFreezeSecondsDefault: clamp(
      asNumber(rawSettings.bombFreezeSecondsDefault, baseSettings.bombFreezeSecondsDefault),
      MIN_BOMB_FREEZE_SECONDS,
      MAX_BOMB_FREEZE_SECONDS
    ),
    bombSprayRadiusTilesDefault: Math.round(
      clamp(
        asNumber(rawSettings.bombSprayRadiusTilesDefault, baseSettings.bombSprayRadiusTilesDefault),
        MIN_BOMB_SPRAY_RADIUS,
        MAX_BOMB_SPRAY_RADIUS
      )
    ),
    bombSingleUseDefault: asBoolean(rawSettings.bombSingleUseDefault, baseSettings.bombSingleUseDefault),
    bombPaintDecayDefault: asBoolean(rawSettings.bombPaintDecayDefault, baseSettings.bombPaintDecayDefault),
    bombPaintDurationDefault: clamp(
      asNumber(rawSettings.bombPaintDurationDefault, baseSettings.bombPaintDurationDefault),
      MIN_PAINT_DURATION_SECONDS,
      MAX_PAINT_DURATION_SECONDS
    ),
    bombFadeModeDefault: asBombFadeMode(rawSettings.bombFadeModeDefault, baseSettings.bombFadeModeDefault),
    debugAI: asBoolean(rawSettings.debugAI, baseSettings.debugAI),
    physicsEngine: asPhysicsEngineType(rawSettings.physicsEngine, baseSettings.physicsEngine),
    worldGravityY: clamp(
      asNumber(rawSettings.worldGravityY, baseSettings.worldGravityY),
      MIN_GRAVITY_VALUE,
      MAX_GRAVITY_VALUE
    ),
    maxFallSpeed: clamp(asNumber(rawSettings.maxFallSpeed, baseSettings.maxFallSpeed), 1, MAX_MOVEMENT_VALUE),
    fireIntervalMs: clamp(
      asNumber(rawSettings.fireIntervalMs, baseSettings.fireIntervalMs),
      MIN_TIMING_MS,
      MAX_TIMING_MS
    ),
    projectileSpeed: clamp(
      asNumber(rawSettings.projectileSpeed, baseSettings.projectileSpeed),
      MIN_PROJECTILE_SPEED,
      MAX_PROJECTILE_SPEED
    ),
    projectileLifetimeMs: clamp(
      asNumber(rawSettings.projectileLifetimeMs, baseSettings.projectileLifetimeMs),
      100,
      MAX_TIMING_MS
    ),
    sightWidth: clamp(asNumber(rawSettings.sightWidth, baseSettings.sightWidth), 1),
    sightHeight: clamp(asNumber(rawSettings.sightHeight, baseSettings.sightHeight), 1),
    chaseWidth: clamp(asNumber(rawSettings.chaseWidth, baseSettings.chaseWidth), 1),
    chaseHeight: clamp(asNumber(rawSettings.chaseHeight, baseSettings.chaseHeight), 1),
    wanderRadius: clamp(asNumber(rawSettings.wanderRadius, baseSettings.wanderRadius), 1),
    playerSpeed: clamp(asNumber(rawSettings.playerSpeed, baseSettings.playerSpeed), 1),
    playerJump: clamp(asNumber(rawSettings.playerJump, baseSettings.playerJump), 1),
    playerAirControl: Math.min(
      1,
      clamp(asNumber(rawSettings.playerAirControl, baseSettings.playerAirControl), 0)
    ),
    playerAcceleration: clamp(
      asNumber(
        rawSettings.playerAcceleration,
        asNumber(rawSettings.playerSpeed, baseSettings.playerSpeed) * 8
      ),
      0,
      MAX_MOVEMENT_VALUE * 2
    ),
    playerGroundDrag: clamp(
      asNumber(rawSettings.playerGroundDrag, asNumber(rawSettings.playerSpeed, baseSettings.playerSpeed) * 4),
      0,
      MAX_MOVEMENT_VALUE * 2
    ),
    playerCoyoteTimeMs: clamp(
      asNumber(rawSettings.playerCoyoteTimeMs, baseSettings.playerCoyoteTimeMs),
      MIN_TIMING_MS,
      5000
    ),
    playerJumpBufferMs: clamp(
      asNumber(rawSettings.playerJumpBufferMs, baseSettings.playerJumpBufferMs),
      MIN_TIMING_MS,
      5000
    ),
    enemyWanderSpeed: clamp(
      asNumber(rawSettings.enemyWanderSpeed, baseSettings.enemyWanderSpeed),
      0,
      MAX_MOVEMENT_VALUE
    ),
    enemyChaseSpeed: clamp(
      asNumber(rawSettings.enemyChaseSpeed, baseSettings.enemyChaseSpeed),
      0,
      MAX_MOVEMENT_VALUE
    ),
    enemySentrySpeed: clamp(
      asNumber(rawSettings.enemySentrySpeed, baseSettings.enemySentrySpeed),
      0,
      MAX_MOVEMENT_VALUE
    ),
    enemyAcceleration: clamp(
      asNumber(rawSettings.enemyAcceleration, baseSettings.enemyAcceleration),
      0,
      MAX_MOVEMENT_VALUE * 2
    ),
    enemySentryAcceleration: clamp(
      asNumber(rawSettings.enemySentryAcceleration, baseSettings.enemySentryAcceleration),
      0,
      MAX_MOVEMENT_VALUE * 2
    ),
    enemyAttractSpeed: clamp(
      asNumber(rawSettings.enemyAttractSpeed, baseSettings.enemyAttractSpeed),
      0,
      MAX_MOVEMENT_VALUE
    ),
    enemyJumpVelocity: clamp(
      asNumber(
        rawSettings.enemyJumpVelocity,
        asNumber(rawSettings.playerJump, baseSettings.playerJump) * 0.75
      ),
      0,
      MAX_MOVEMENT_VALUE
    ),
    enemyJumpCooldownMs: clamp(
      asNumber(rawSettings.enemyJumpCooldownMs, baseSettings.enemyJumpCooldownMs),
      MIN_TIMING_MS,
      MAX_TIMING_MS
    ),
    playerWidthScale: clamp(asNumber(rawSettings.playerWidthScale, baseSettings.playerWidthScale), 0.1),
    playerHeightScale: clamp(asNumber(rawSettings.playerHeightScale, baseSettings.playerHeightScale), 0.1),
    enemyWidthScale: clamp(asNumber(rawSettings.enemyWidthScale, baseSettings.enemyWidthScale), 0.1),
    enemyHeightScale: clamp(asNumber(rawSettings.enemyHeightScale, baseSettings.enemyHeightScale), 0.1),
    wallWidthScale: clamp(asNumber(rawSettings.wallWidthScale, baseSettings.wallWidthScale), 0.1),
    wallHeightScale: clamp(asNumber(rawSettings.wallHeightScale, baseSettings.wallHeightScale), 0.1),
    spikeWidthScale: clamp(asNumber(rawSettings.spikeWidthScale, baseSettings.spikeWidthScale), 0.1),
    spikeHeightScale: clamp(asNumber(rawSettings.spikeHeightScale, baseSettings.spikeHeightScale), 0.1),
    exitWidthScale: clamp(asNumber(rawSettings.exitWidthScale, baseSettings.exitWidthScale), 0.1),
    exitHeightScale: clamp(asNumber(rawSettings.exitHeightScale, baseSettings.exitHeightScale), 0.1)
  };

  const cellSize = clamp(asNumber(source.cellSize, fallback.cellSize), MIN_GRID_SIZE, MAX_GRID_SIZE);
  const snapDimensionToGrid = (dimension: number): number =>
    clamp(Math.round(dimension / cellSize) * cellSize, cellSize * MIN_MAP_TILES, cellSize * MAX_MAP_TILES);
  const width = snapDimensionToGrid(asNumber(source.width, fallback.width));
  const height = snapDimensionToGrid(asNumber(source.height, fallback.height));

  const wallsSource = Array.isArray(source.walls) ? source.walls : fallback.walls;
  const enemiesSource = Array.isArray(source.enemies) ? source.enemies : fallback.enemies;
  const obstaclesSource = Array.isArray(source.obstacles) ? source.obstacles : fallback.obstacles;

  const walls = wallsSource
    .map((wall) => normalizePoint(wall, { x: cellSize / 2, y: cellSize / 2 }, cellSize))
    .map((wall) => clampPointToBounds(wall, width, height, cellSize));

  const enemies = enemiesSource
    .map((enemy) => normalizeEnemy(enemy, cellSize, settings))
    .filter((enemy): enemy is EnemyData => enemy !== null)
    .map((enemy) => clampObjectToBounds(enemy, width, height, cellSize));
  ensureEnemyIdentity(enemies);

  const obstacles = obstaclesSource
    .map((obstacle) => normalizeObstacle(obstacle, cellSize, settings))
    .filter((obstacle): obstacle is ObstacleData => obstacle !== null)
    .map((obstacle) => clampObjectToBounds(obstacle, width, height, cellSize));

  const playerStart = clampPointToBounds(
    normalizePoint(source.playerStart, fallback.playerStart, cellSize),
    width,
    height,
    cellSize
  );
  const exit = clampPointToBounds(
    normalizePoint(source.exit, fallback.exit, cellSize),
    width,
    height,
    cellSize
  );

  const fallbackIdentity = createDefaultIdentity(0);
  const id = sanitizeLevelId(asString(source.id, fallback.id || fallbackIdentity.id), fallbackIdentity.id);
  const name = asString(source.name, fallback.name || fallbackIdentity.name);

  return {
    id,
    name,
    width,
    height,
    cellSize,
    obstacles,
    walls,
    enemies,
    playerStart,
    exit,
    settings
  };
}

type EnemyOverrideKey = keyof Pick<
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

export function normalizeEnemyOverrideValue<TKey extends EnemyOverrideKey>(
  key: TKey,
  value: unknown,
  settings: LevelSettings
): EnemyData[TKey] {
  switch (key) {
    case 'sightWidth':
      return clamp(asNumber(value, settings.sightWidth), 1, MAX_TUNING_CELLS) as EnemyData[TKey];
    case 'sightHeight':
      return clamp(asNumber(value, settings.sightHeight), 1, MAX_TUNING_CELLS) as EnemyData[TKey];
    case 'chaseWidth':
      return clamp(asNumber(value, settings.chaseWidth), 1, MAX_TUNING_CELLS) as EnemyData[TKey];
    case 'chaseHeight':
      return clamp(asNumber(value, settings.chaseHeight), 1, MAX_TUNING_CELLS) as EnemyData[TKey];
    case 'wanderRadius':
      return clamp(asNumber(value, settings.wanderRadius), 1, MAX_TUNING_CELLS) as EnemyData[TKey];
    case 'enemyWidthScale':
      return clamp(asNumber(value, settings.enemyWidthScale), 0.1, MAX_SCALE_VALUE) as EnemyData[TKey];
    case 'enemyHeightScale':
      return clamp(asNumber(value, settings.enemyHeightScale), 0.1, MAX_SCALE_VALUE) as EnemyData[TKey];
    case 'enemyColor':
      return asColor(value, settings.enemyColor) as EnemyData[TKey];
    default:
      return settings.enemyColor as EnemyData[TKey];
  }
}

export type { ObstacleOverrideKey } from '../../utils/ObstacleOverrideDefaults.js';

export function resolveObstacleOverrideBaseline<TKey extends SharedObstacleOverrideKey>(
  key: TKey,
  obstacleType: ObstacleType,
  settings: LevelSettings
): ObstacleData[TKey] | undefined {
  return resolveObstacleOverrideBaselineFromDefaults(key, obstacleType, settings);
}

export function normalizeObstacleOverrideValue<TKey extends SharedObstacleOverrideKey>(
  key: TKey,
  value: unknown,
  obstacleType: ObstacleType,
  settings: LevelSettings
): ObstacleData[TKey] | undefined {
  if (key === 'color') {
    return asColor(value, resolveObstacleDefaultColor(obstacleType, settings)) as ObstacleData[TKey];
  }

  if (obstacleType !== 'bomb') {
    return undefined;
  }

  switch (key) {
    case 'delayed':
      return asBoolean(value, settings.bombDelayedDefault) as ObstacleData[TKey];
    case 'delaySeconds':
      return clamp(
        asNumber(value, settings.bombDelaySecondsDefault),
        MIN_BOMB_DELAY_SECONDS,
        MAX_BOMB_DELAY_SECONDS
      ) as ObstacleData[TKey];
    case 'freezeSeconds':
      return clamp(
        asNumber(value, settings.bombFreezeSecondsDefault),
        MIN_BOMB_FREEZE_SECONDS,
        MAX_BOMB_FREEZE_SECONDS
      ) as ObstacleData[TKey];
    case 'sprayRadiusTiles':
      return Math.round(
        clamp(
          asNumber(value, settings.bombSprayRadiusTilesDefault),
          MIN_BOMB_SPRAY_RADIUS,
          MAX_BOMB_SPRAY_RADIUS
        )
      ) as ObstacleData[TKey];
    case 'singleUse':
      return asBoolean(value, settings.bombSingleUseDefault) as ObstacleData[TKey];
    case 'bombPaintDecay':
      return asBoolean(value, settings.bombPaintDecayDefault) as ObstacleData[TKey];
    case 'bombPaintDuration':
      return clamp(
        asNumber(value, settings.bombPaintDurationDefault),
        MIN_PAINT_DURATION_SECONDS,
        MAX_PAINT_DURATION_SECONDS
      ) as ObstacleData[TKey];
    case 'bombFadeMode':
      return asBombFadeMode(value, settings.bombFadeModeDefault) as ObstacleData[TKey];
    default:
      return undefined;
  }
}

type SettingValueNormalizer = (value: unknown, current: LevelSettings) => LevelSettings[keyof LevelSettings];

function normalizeClampedNumber(
  value: unknown,
  fallback: number,
  min: number,
  max = Number.POSITIVE_INFINITY
): number {
  return clamp(asNumber(value, fallback), min, max);
}

function normalizeRoundedClampedNumber(value: unknown, fallback: number, min: number, max: number): number {
  return Math.round(normalizeClampedNumber(value, fallback, min, max));
}

const LEVEL_SETTING_NORMALIZERS: Readonly<Partial<Record<keyof LevelSettings, SettingValueNormalizer>>> =
  Object.freeze({
    playerColor: (value, current) => asColor(value, current.playerColor),
    enemyColor: (value, current) => asColor(value, current.enemyColor),
    wallColorDefault: (value, current) => asColor(value, current.wallColorDefault),
    spikeColorDefault: (value, current) => asColor(value, current.spikeColorDefault),
    bombColorDefault: (value, current) => asColor(value, current.bombColorDefault),
    enemyBehaviorType: (value, current) => asEnemyBehaviorType(value, current.enemyBehaviorType),
    playerBehaviorType: (value, current) => asPlayerBehaviorType(value, current.playerBehaviorType),
    targetPercent: (value, current) =>
      normalizeClampedNumber(
        value,
        current.targetPercent,
        MIN_TARGET_THRESHOLD_PERCENT,
        MAX_TARGET_THRESHOLD_PERCENT
      ),
    targetThresholds: (value, current) =>
      normalizeTargetThresholds(
        value,
        current.targetThresholds.length ? current.targetThresholds : [current.targetPercent],
        GOAL_NORMALIZATION_LIMITS
      ),
    goalTeam: (value, current) => asTeam(value, current.goalTeam),
    goalComposition: (value, current) =>
      normalizeGoalComposition(
        value,
        current.goalComposition,
        { playerColor: current.playerColor, enemyColor: current.enemyColor },
        GOAL_NORMALIZATION_LIMITS
      ),
    goalRangeLowerPercent: (value, current) =>
      Math.min(
        normalizeClampedNumber(
          value,
          current.goalRangeLowerPercent,
          MIN_TARGET_THRESHOLD_PERCENT,
          MAX_TARGET_THRESHOLD_PERCENT
        ),
        current.goalRangeUpperPercent
      ),
    goalRangeUpperPercent: (value, current) =>
      Math.max(
        normalizeClampedNumber(
          value,
          current.goalRangeUpperPercent,
          MIN_TARGET_THRESHOLD_PERCENT,
          MAX_TARGET_THRESHOLD_PERCENT
        ),
        current.goalRangeLowerPercent
      ),
    exitRuleMode: (value, current) => asExitRuleMode(value, current.exitRuleMode),
    playerPaintDecay: (value, current) => asBoolean(value, current.playerPaintDecay),
    playerPaintDuration: (value, current) =>
      normalizeClampedNumber(
        value,
        current.playerPaintDuration,
        MIN_PAINT_DURATION_SECONDS,
        MAX_PAINT_DURATION_SECONDS
      ),
    enemyTrailDecay: (value, current) => asBoolean(value, current.enemyTrailDecay),
    enemyTrailDuration: (value, current) =>
      normalizeClampedNumber(
        value,
        current.enemyTrailDuration,
        MIN_PAINT_DURATION_SECONDS,
        MAX_PAINT_DURATION_SECONDS
      ),
    bombDelayedDefault: (value, current) => asBoolean(value, current.bombDelayedDefault),
    bombDelaySecondsDefault: (value, current) =>
      normalizeClampedNumber(
        value,
        current.bombDelaySecondsDefault,
        MIN_BOMB_DELAY_SECONDS,
        MAX_BOMB_DELAY_SECONDS
      ),
    bombFreezeSecondsDefault: (value, current) =>
      normalizeClampedNumber(
        value,
        current.bombFreezeSecondsDefault,
        MIN_BOMB_FREEZE_SECONDS,
        MAX_BOMB_FREEZE_SECONDS
      ),
    bombSprayRadiusTilesDefault: (value, current) =>
      normalizeRoundedClampedNumber(
        value,
        current.bombSprayRadiusTilesDefault,
        MIN_BOMB_SPRAY_RADIUS,
        MAX_BOMB_SPRAY_RADIUS
      ),
    bombSingleUseDefault: (value, current) => asBoolean(value, current.bombSingleUseDefault),
    bombPaintDecayDefault: (value, current) => asBoolean(value, current.bombPaintDecayDefault),
    bombPaintDurationDefault: (value, current) =>
      normalizeClampedNumber(
        value,
        current.bombPaintDurationDefault,
        MIN_PAINT_DURATION_SECONDS,
        MAX_PAINT_DURATION_SECONDS
      ),
    bombFadeModeDefault: (value, current) => asBombFadeMode(value, current.bombFadeModeDefault),
    debugAI: (value, current) => asBoolean(value, current.debugAI),
    physicsEngine: (value, current) => asPhysicsEngineType(value, current.physicsEngine),
    worldGravityY: (value, current) =>
      normalizeClampedNumber(value, current.worldGravityY, MIN_GRAVITY_VALUE, MAX_GRAVITY_VALUE),
    maxFallSpeed: (value, current) =>
      normalizeClampedNumber(value, current.maxFallSpeed, 1, MAX_MOVEMENT_VALUE),
    fireIntervalMs: (value, current) =>
      normalizeClampedNumber(value, current.fireIntervalMs, MIN_TIMING_MS, MAX_TIMING_MS),
    projectileSpeed: (value, current) =>
      normalizeClampedNumber(value, current.projectileSpeed, MIN_PROJECTILE_SPEED, MAX_PROJECTILE_SPEED),
    projectileLifetimeMs: (value, current) =>
      normalizeClampedNumber(value, current.projectileLifetimeMs, 100, MAX_TIMING_MS),
    sightWidth: (value, current) => normalizeClampedNumber(value, current.sightWidth, 1, MAX_TUNING_CELLS),
    sightHeight: (value, current) => normalizeClampedNumber(value, current.sightHeight, 1, MAX_TUNING_CELLS),
    chaseWidth: (value, current) => normalizeClampedNumber(value, current.chaseWidth, 1, MAX_TUNING_CELLS),
    chaseHeight: (value, current) => normalizeClampedNumber(value, current.chaseHeight, 1, MAX_TUNING_CELLS),
    wanderRadius: (value, current) =>
      normalizeClampedNumber(value, current.wanderRadius, 1, MAX_TUNING_CELLS),
    playerSpeed: (value, current) =>
      normalizeClampedNumber(value, current.playerSpeed, 1, MAX_MOVEMENT_VALUE),
    playerJump: (value, current) => normalizeClampedNumber(value, current.playerJump, 1, MAX_MOVEMENT_VALUE),
    playerAirControl: (value, current) => normalizeClampedNumber(value, current.playerAirControl, 0, 1),
    playerAcceleration: (value, current) =>
      normalizeClampedNumber(value, current.playerAcceleration, 0, MAX_MOVEMENT_VALUE * 2),
    playerGroundDrag: (value, current) =>
      normalizeClampedNumber(value, current.playerGroundDrag, 0, MAX_MOVEMENT_VALUE * 2),
    playerCoyoteTimeMs: (value, current) =>
      normalizeClampedNumber(value, current.playerCoyoteTimeMs, MIN_TIMING_MS, 5000),
    playerJumpBufferMs: (value, current) =>
      normalizeClampedNumber(value, current.playerJumpBufferMs, MIN_TIMING_MS, 5000),
    enemyWanderSpeed: (value, current) =>
      normalizeClampedNumber(value, current.enemyWanderSpeed, 0, MAX_MOVEMENT_VALUE),
    enemyChaseSpeed: (value, current) =>
      normalizeClampedNumber(value, current.enemyChaseSpeed, 0, MAX_MOVEMENT_VALUE),
    enemySentrySpeed: (value, current) =>
      normalizeClampedNumber(value, current.enemySentrySpeed, 0, MAX_MOVEMENT_VALUE),
    enemyAcceleration: (value, current) =>
      normalizeClampedNumber(value, current.enemyAcceleration, 0, MAX_MOVEMENT_VALUE * 2),
    enemySentryAcceleration: (value, current) =>
      normalizeClampedNumber(value, current.enemySentryAcceleration, 0, MAX_MOVEMENT_VALUE * 2),
    enemyAttractSpeed: (value, current) =>
      normalizeClampedNumber(value, current.enemyAttractSpeed, 0, MAX_MOVEMENT_VALUE),
    enemyJumpVelocity: (value, current) =>
      normalizeClampedNumber(value, current.enemyJumpVelocity, 0, MAX_MOVEMENT_VALUE),
    enemyJumpCooldownMs: (value, current) =>
      normalizeClampedNumber(value, current.enemyJumpCooldownMs, MIN_TIMING_MS, MAX_TIMING_MS),
    playerWidthScale: (value, current) =>
      normalizeClampedNumber(value, current.playerWidthScale, 0.1, MAX_SCALE_VALUE),
    playerHeightScale: (value, current) =>
      normalizeClampedNumber(value, current.playerHeightScale, 0.1, MAX_SCALE_VALUE),
    enemyWidthScale: (value, current) =>
      normalizeClampedNumber(value, current.enemyWidthScale, 0.1, MAX_SCALE_VALUE),
    enemyHeightScale: (value, current) =>
      normalizeClampedNumber(value, current.enemyHeightScale, 0.1, MAX_SCALE_VALUE),
    wallWidthScale: (value, current) =>
      normalizeClampedNumber(value, current.wallWidthScale, 0.1, MAX_SCALE_VALUE),
    wallHeightScale: (value, current) =>
      normalizeClampedNumber(value, current.wallHeightScale, 0.1, MAX_SCALE_VALUE),
    spikeWidthScale: (value, current) =>
      normalizeClampedNumber(value, current.spikeWidthScale, 0.1, MAX_SCALE_VALUE),
    spikeHeightScale: (value, current) =>
      normalizeClampedNumber(value, current.spikeHeightScale, 0.1, MAX_SCALE_VALUE),
    exitWidthScale: (value, current) =>
      normalizeClampedNumber(value, current.exitWidthScale, 0.1, MAX_SCALE_VALUE),
    exitHeightScale: (value, current) =>
      normalizeClampedNumber(value, current.exitHeightScale, 0.1, MAX_SCALE_VALUE)
  });

export function normalizeSettingValue<TKey extends keyof LevelSettings>(
  key: TKey,
  value: unknown,
  current: LevelSettings
): LevelSettings[TKey] {
  const normalizer = LEVEL_SETTING_NORMALIZERS[key];
  if (normalizer) {
    return normalizer(value, current) as LevelSettings[TKey];
  }
  return current[key];
}
