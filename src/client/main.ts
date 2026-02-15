import {
  GLOBAL_SETTING_INPUT_MAP,
  LOCAL_ENEMY_INPUT_MAP,
  LOCAL_OBSTACLE_INPUT_MAP,
  OTHER_SETTING_INPUT_MAP,
  type EnemyContextKey,
  type ObstacleContextKey
} from './config/SettingBindings.js';
import {
  getCurrentMode,
  getLevelManager,
  getSelectedObject,
  getUIManager,
  initializeAppContext,
  setCurrentMode
} from './core/AppContext.js';
import {
  normalizeEnemyOverrideValue,
  normalizeObstacleOverrideValue,
  resolveObstacleOverrideBaseline
} from './managers/level/LevelSchema.js';
import { LevelManager } from './managers/LevelManager.js';
import { UIManager } from './managers/UIManager.js';
import { createGameConfig } from './physics/PhysicsAdapterRegistry.js';
import { findSceneByKey } from './scenes/runtime/RuntimeSceneBridge.js';
import { runtimeConfig, TOOLS } from './utils/Constants.js';
import { createUniqueEnemyName } from './utils/EnemyIdentity.js';
import { logger } from './utils/Logger.js';
import { resolveObstacleOverrideDefaultSettingKey } from './utils/ObstacleOverrideDefaults.js';

import type { EnemyData, LevelSettings, ObstacleData } from './types/domain.js';
import type { ContextActionScope, ContextActionType, InventorySelectEvent } from './types/events.js';

type EnemyContextActionType = 'enemy-sight' | 'enemy-chase' | 'enemy-wander' | 'enemy-size' | 'enemy-color';
type ObstacleContextActionType =
  | 'obstacle-color'
  | 'bomb-delayed'
  | 'bomb-delay'
  | 'bomb-freeze'
  | 'bomb-spray-radius'
  | 'bomb-single-use'
  | 'bomb-fade-mode'
  | 'bomb-paint-decay'
  | 'bomb-paint-duration';

const ENEMY_CONTEXT_PROP_MAP: Readonly<Record<EnemyContextActionType, readonly EnemyContextKey[]>> =
  Object.freeze({
    'enemy-sight': ['sightWidth', 'sightHeight'],
    'enemy-chase': ['chaseWidth', 'chaseHeight'],
    'enemy-wander': ['wanderRadius'],
    'enemy-size': ['enemyWidthScale', 'enemyHeightScale'],
    'enemy-color': ['enemyColor']
  });

const OBSTACLE_CONTEXT_PROP_MAP: Readonly<Record<ObstacleContextActionType, readonly ObstacleContextKey[]>> =
  Object.freeze({
    'obstacle-color': ['color'],
    'bomb-delayed': ['delayed'],
    'bomb-delay': ['delaySeconds'],
    'bomb-freeze': ['freezeSeconds'],
    'bomb-spray-radius': ['sprayRadiusTiles'],
    'bomb-single-use': ['singleUse'],
    'bomb-fade-mode': ['bombFadeMode'],
    'bomb-paint-decay': ['bombPaintDecay'],
    'bomb-paint-duration': ['bombPaintDuration']
  });

const LIVE_APPLICABLE_SETTING_KEYS: ReadonlySet<keyof LevelSettings> = new Set([
  'worldGravityY',
  'maxFallSpeed',
  'fireIntervalMs',
  'projectileSpeed',
  'projectileLifetimeMs',
  'playerSpeed',
  'playerJump',
  'playerAirControl',
  'playerAcceleration',
  'playerGroundDrag',
  'playerCoyoteTimeMs',
  'playerJumpBufferMs',
  'enemyWanderSpeed',
  'enemyChaseSpeed',
  'enemySentrySpeed',
  'enemyAcceleration',
  'enemySentryAcceleration',
  'enemyAttractSpeed',
  'enemyJumpVelocity',
  'enemyJumpCooldownMs',
  'playerPaintDecay',
  'playerPaintDuration',
  'enemyTrailDecay',
  'enemyTrailDuration',
  'wallColorDefault',
  'spikeColorDefault',
  'bombColorDefault',
  'bombDelayedDefault',
  'bombDelaySecondsDefault',
  'bombFreezeSecondsDefault',
  'bombSprayRadiusTilesDefault',
  'bombSingleUseDefault',
  'bombPaintDecayDefault',
  'bombPaintDurationDefault',
  'bombFadeModeDefault',
  'debugAI',
  'goalComposition',
  'goalTeam',
  'goalRangeLowerPercent',
  'goalRangeUpperPercent',
  'exitRuleMode',
  'targetPercent',
  'targetThresholds'
]);

const SIZE_PIXEL_TO_SETTING_KEY: Readonly<Partial<Record<string, keyof LevelSettings>>> = Object.freeze({
  'input-player-w-px': 'playerWidthScale',
  'input-player-h-px': 'playerHeightScale',
  'input-global-enemy-w-px': 'enemyWidthScale',
  'input-global-enemy-h-px': 'enemyHeightScale',
  'input-wall-w-px': 'wallWidthScale',
  'input-wall-h-px': 'wallHeightScale',
  'input-spike-w-px': 'spikeWidthScale',
  'input-spike-h-px': 'spikeHeightScale',
  'input-exit-w-px': 'exitWidthScale',
  'input-exit-h-px': 'exitHeightScale'
});

const LOCAL_SIZE_PIXEL_TO_SETTING_KEY: Readonly<Partial<Record<string, EnemyContextKey>>> = Object.freeze({
  'input-local-enemy-w-px': 'enemyWidthScale',
  'input-local-enemy-h-px': 'enemyHeightScale'
});

interface RuntimeSceneBridge {
  restartGame?: () => void;
  applyRuntimeSettingChanges?: (changedKeys: readonly (keyof LevelSettings)[]) => void;
  refreshEditorGridTheme?: () => void;
  refreshObstacleVisuals?: () => void;
  selectInventoryTarget?: (target: InventorySelectEvent) => boolean;
}

function parseInputValue(element: HTMLInputElement | HTMLSelectElement): string | number | boolean | null {
  if (element instanceof HTMLInputElement && element.type === 'checkbox') {
    return element.checked;
  }

  if (element instanceof HTMLInputElement && element.type === 'number') {
    if (element.value.trim().length === 0) {
      return null;
    }
    const parsed = Number.parseFloat(element.value);
    return Number.isFinite(parsed) ? parsed : null;
  }

  return element.value;
}

function toScaleFromPixels(value: number, cellSize: number): number {
  const safeCellSize = Math.max(1, cellSize);
  return value / safeCellSize;
}

function syncRuntimeGrid(): void {
  const data = getLevelManager().data;
  runtimeConfig.GRID_SIZE = data.cellSize || 40;
  runtimeConfig.TILE_SIZE = Math.max(2, runtimeConfig.GRID_SIZE / 4);
}

let game: Phaser.Game;

function syncLevelDisplay(): void {
  const levelManager = getLevelManager();
  getUIManager().updateLevelDisplay(
    levelManager.data.name,
    levelManager.getCurrentLevelIndex() + 1,
    levelManager.getLevelCount()
  );
}

function setEnemyValue<TKey extends EnemyContextKey>(
  enemy: EnemyData,
  key: TKey,
  value: EnemyData[TKey]
): void {
  enemy[key] = value;
}

function setObstacleValue<TKey extends ObstacleContextKey>(
  obstacle: ObstacleData,
  key: TKey,
  value: ObstacleData[TKey]
): void {
  obstacle[key] = value;
}

function setLevelSetting<TKey extends keyof LevelSettings>(
  settings: LevelSettings,
  key: TKey,
  value: LevelSettings[TKey]
): void {
  settings[key] = value;
}

function cloneSettingValue<TValue>(value: TValue): TValue {
  if (Array.isArray(value)) {
    return [...value] as TValue;
  }
  return value;
}

function areSettingValuesEqual(left: unknown, right: unknown): boolean {
  if (Array.isArray(left) && Array.isArray(right)) {
    if (left.length !== right.length) {
      return false;
    }

    return left.every((value, index) => value === right[index]);
  }

  return left === right;
}

function updateMappedSetting<TKey extends keyof LevelSettings>(
  key: TKey | undefined,
  value: unknown,
  levelManager: LevelManager
): TKey | null {
  if (!key) {
    return null;
  }

  const typedValue = value as LevelSettings[TKey];
  const before = cloneSettingValue(levelManager.data.settings[key]);

  levelManager.updateSetting(key, typedValue);
  return areSettingValuesEqual(before, levelManager.data.settings[key]) ? null : key;
}

type SettingsChangedDetail = { id: string };

interface SettingsChangeTracker {
  hasChanges: boolean;
  hasGridChanges: boolean;
  hasLocalEnemyChanges: boolean;
  hasLocalObstacleChanges: boolean;
  changedSettings: Set<keyof LevelSettings>;
}

function createSettingsChangeTracker(): SettingsChangeTracker {
  return {
    hasChanges: false,
    hasGridChanges: false,
    hasLocalEnemyChanges: false,
    hasLocalObstacleChanges: false,
    changedSettings: new Set<keyof LevelSettings>()
  };
}

function resolveLocalEnemySettingKey(detailId: string): EnemyContextKey | null {
  return LOCAL_ENEMY_INPUT_MAP[detailId] ?? LOCAL_SIZE_PIXEL_TO_SETTING_KEY[detailId] ?? null;
}

function applyLocalEnemySettingChange(
  detailId: string,
  value: string | number | boolean,
  levelManager: LevelManager
): boolean {
  const resolvedLocalKey = resolveLocalEnemySettingKey(detailId);
  if (!resolvedLocalKey) {
    return false;
  }

  const selected = getSelectedObject();
  if (selected?.type !== 'enemy') {
    return false;
  }

  const rawLocalValue =
    resolvedLocalKey === 'enemyColor'
      ? String(value)
      : Object.prototype.hasOwnProperty.call(LOCAL_SIZE_PIXEL_TO_SETTING_KEY, detailId)
        ? toScaleFromPixels(Number(value), levelManager.data.cellSize)
        : Number(value);
  const normalizedLocalValue = normalizeEnemyOverrideValue(
    resolvedLocalKey,
    rawLocalValue,
    levelManager.data.settings
  );
  if (selected.obj[resolvedLocalKey] === normalizedLocalValue) {
    return false;
  }

  const hadValue = Object.prototype.hasOwnProperty.call(selected.obj, resolvedLocalKey);
  const previousValue = selected.obj[resolvedLocalKey];
  levelManager.saveHistoryDelta(() => {
    if (hadValue) {
      setEnemyValue(selected.obj, resolvedLocalKey, previousValue as EnemyData[typeof resolvedLocalKey]);
      return;
    }

    delete selected.obj[resolvedLocalKey];
  });
  setEnemyValue(selected.obj, resolvedLocalKey, normalizedLocalValue);
  return true;
}

function applyLocalObstacleSettingChange(
  detailId: string,
  value: string | number | boolean,
  levelManager: LevelManager
): boolean {
  const localObstacleKey = LOCAL_OBSTACLE_INPUT_MAP[detailId];
  if (!localObstacleKey) {
    return false;
  }

  const selected = getSelectedObject();
  if (selected?.type !== 'obstacle' || selected.obstacleType === 'wall') {
    return false;
  }

  const obstacle = selected.obj as ObstacleData;
  const normalizedLocalValue = normalizeObstacleOverrideValue(
    localObstacleKey,
    value,
    selected.obstacleType,
    levelManager.data.settings
  );
  const baselineValue = resolveObstacleOverrideBaseline(
    localObstacleKey,
    selected.obstacleType,
    levelManager.data.settings
  );
  if (normalizedLocalValue === undefined || baselineValue === undefined) {
    return false;
  }

  const hadValue = Object.prototype.hasOwnProperty.call(obstacle, localObstacleKey);
  const previousValue = obstacle[localObstacleKey];
  const shouldClearOverride = normalizedLocalValue === baselineValue;
  if (shouldClearOverride) {
    if (!hadValue) {
      return false;
    }

    levelManager.saveHistoryDelta(() => {
      setObstacleValue(obstacle, localObstacleKey, previousValue as ObstacleData[typeof localObstacleKey]);
    });
    delete obstacle[localObstacleKey];
    return true;
  }

  if (hadValue && obstacle[localObstacleKey] === normalizedLocalValue) {
    return false;
  }

  levelManager.saveHistoryDelta(() => {
    if (hadValue) {
      setObstacleValue(obstacle, localObstacleKey, previousValue as ObstacleData[typeof localObstacleKey]);
      return;
    }

    delete obstacle[localObstacleKey];
  });
  setObstacleValue(obstacle, localObstacleKey, normalizedLocalValue as ObstacleData[typeof localObstacleKey]);
  return true;
}

function applyMappedSettingChange(
  detailId: string,
  value: string | number | boolean,
  levelManager: LevelManager,
  changedSettings: Set<keyof LevelSettings>
): boolean {
  const pixelScaleSettingKey = SIZE_PIXEL_TO_SETTING_KEY[detailId];
  const mappedValue =
    pixelScaleSettingKey && typeof value === 'number'
      ? toScaleFromPixels(value, levelManager.data.cellSize)
      : value;
  const globalChangedKey = updateMappedSetting(
    GLOBAL_SETTING_INPUT_MAP[detailId] ?? pixelScaleSettingKey,
    mappedValue,
    levelManager
  );
  const otherChangedKey = updateMappedSetting(OTHER_SETTING_INPUT_MAP[detailId], mappedValue, levelManager);

  if (globalChangedKey) {
    changedSettings.add(globalChangedKey);
  }
  if (otherChangedKey) {
    changedSettings.add(otherChangedKey);
  }

  return Boolean(globalChangedKey || otherChangedKey);
}

function applySettingsChangeResult(result: SettingsChangeTracker, levelManager: LevelManager): void {
  if (!result.hasChanges) {
    return;
  }

  const changedSettingKeys = Array.from(result.changedSettings);
  const canApplyLive =
    !result.hasGridChanges &&
    !result.hasLocalEnemyChanges &&
    !result.hasLocalObstacleChanges &&
    changedSettingKeys.length > 0 &&
    changedSettingKeys.every((key) => LIVE_APPLICABLE_SETTING_KEYS.has(key));

  if (canApplyLive) {
    getUIManager().syncUI(levelManager.data);
    syncLevelDisplay();
    applyRuntimeSettingChanges(changedSettingKeys);
    return;
  }

  const canApplyLocalObstacleLive =
    !result.hasGridChanges && !result.hasLocalEnemyChanges && result.hasLocalObstacleChanges;
  if (canApplyLocalObstacleLive) {
    getUIManager().syncUI(levelManager.data);
    syncLevelDisplay();
    getRuntimeScene()?.refreshObstacleVisuals?.();
    return;
  }

  restart(true);
}

function handleSettingsChanged(detail: SettingsChangedDetail, levelManager: LevelManager): void {
  const inputElement = document.getElementById(detail.id);
  if (
    !inputElement ||
    !(inputElement instanceof HTMLInputElement || inputElement instanceof HTMLSelectElement)
  ) {
    return;
  }

  const value = parseInputValue(inputElement);
  if (value === null) {
    return;
  }

  const result = createSettingsChangeTracker();
  if (typeof value === 'number') {
    result.hasGridChanges = levelManager.updateGridSettings(detail.id, value, game);
    result.hasChanges = result.hasGridChanges;
  }

  const localEnemyKey = resolveLocalEnemySettingKey(detail.id);
  const localObstacleKey = LOCAL_OBSTACLE_INPUT_MAP[detail.id];
  if (localEnemyKey) {
    result.hasLocalEnemyChanges = applyLocalEnemySettingChange(detail.id, value, levelManager);
    result.hasChanges = result.hasChanges || result.hasLocalEnemyChanges;
  } else if (localObstacleKey) {
    result.hasLocalObstacleChanges = applyLocalObstacleSettingChange(detail.id, value, levelManager);
    result.hasChanges = result.hasChanges || result.hasLocalObstacleChanges;
  } else {
    result.hasChanges =
      applyMappedSettingChange(detail.id, value, levelManager, result.changedSettings) || result.hasChanges;
  }

  applySettingsChangeResult(result, levelManager);
}

function isEnemyContextActionType(type: ContextActionType): type is EnemyContextActionType {
  return Object.prototype.hasOwnProperty.call(ENEMY_CONTEXT_PROP_MAP, type);
}

function isObstacleContextActionType(type: ContextActionType): type is ObstacleContextActionType {
  return Object.prototype.hasOwnProperty.call(OBSTACLE_CONTEXT_PROP_MAP, type);
}

function getRuntimeScene(): RuntimeSceneBridge | undefined {
  if (!game?.scene) {
    return undefined;
  }

  return findSceneByKey(game.scene, 'MainScene') as RuntimeSceneBridge | undefined;
}

function restart(syncUI = false): void {
  syncRuntimeGrid();
  if (syncUI) {
    getUIManager().syncUI(getLevelManager().data);
  }
  syncLevelDisplay();

  getRuntimeScene()?.restartGame?.();
}

function applyRuntimeSettingChanges(changedKeys: readonly (keyof LevelSettings)[]): void {
  if (!changedKeys.length) {
    return;
  }
  getRuntimeScene()?.applyRuntimeSettingChanges?.(changedKeys);
}

function createGame(): Phaser.Game {
  return new Phaser.Game(createGameConfig(getLevelManager().data));
}

function onDomReady(callback: () => void): void {
  if (document.readyState !== 'loading') {
    callback();
    return;
  }

  window.addEventListener('DOMContentLoaded', callback, { once: true });
}

function wireKeyboardShortcuts(): void {
  window.addEventListener('keydown', (event) => {
    const levelManager = getLevelManager();
    const uiManager = getUIManager();

    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      uiManager.emit('undo');
      return;
    }

    if ((event.ctrlKey || event.metaKey) && event.key === ']') {
      event.preventDefault();
      if (
        levelManager.nextLevel() ||
        (getCurrentMode() === 'EDIT' && levelManager.createLevelAfterCurrent())
      ) {
        restart(true);
      }
      return;
    }

    if ((event.ctrlKey || event.metaKey) && event.key === '[') {
      event.preventDefault();
      if (levelManager.previousLevel()) {
        restart(true);
      }
    }
  });
}

function wireUIEvents(): void {
  const levelManager = getLevelManager();
  const uiManager = getUIManager();

  uiManager.on('mode-changed', (mode) => {
    setCurrentMode(mode);
    restart();
  });

  uiManager.on('theme-changed', () => {
    getRuntimeScene()?.refreshEditorGridTheme?.();
  });

  uiManager.on('reset', () => {
    if (confirm('Clear level?')) {
      const previousLevel = levelManager.data;
      levelManager.saveHistoryDelta(() => {
        levelManager.data = previousLevel;
      });
      levelManager.data = levelManager.getDefaultLevel(levelManager.getCurrentLevelIndex());
      restart(true);
    }
  });

  uiManager.on('undo', () => {
    if (getCurrentMode() === 'PLAY') {
      return;
    }
    if (levelManager.undo()) {
      restart(true);
    }
  });

  uiManager.on('save', () => {
    levelManager.download();
  });

  uiManager.on('load-file', (file) => {
    file
      .text()
      .then((payload) => {
        if (!levelManager.loadData(payload)) {
          alert('Invalid level file. Please load a valid Re:Color JSON.');
          return;
        }
        restart(true);
      })
      .catch((error) => {
        logger.error('Failed to read level file', error);
        alert('Unable to read the selected file.');
      });
  });

  uiManager.on('level-add', () => {
    if (levelManager.createLevelAfterCurrent()) {
      restart(true);
    }
  });

  uiManager.on('level-duplicate', () => {
    if (levelManager.duplicateCurrentLevel()) {
      restart(true);
    }
  });

  uiManager.on('level-delete', () => {
    if (!confirm('Delete current level?')) {
      return;
    }

    if (levelManager.removeCurrentLevel()) {
      restart(true);
    }
  });

  uiManager.on('level-next', () => {
    if (levelManager.nextLevel() || (getCurrentMode() === 'EDIT' && levelManager.createLevelAfterCurrent())) {
      restart(true);
    }
  });

  uiManager.on('level-prev', () => {
    if (levelManager.previousLevel()) {
      restart(true);
    }
  });

  uiManager.on('goal-composition-changed', (detail) => {
    const previousSnapshot = JSON.stringify(levelManager.data.settings.goalComposition);
    levelManager.updateSetting('goalComposition', detail.goals as LevelSettings['goalComposition']);
    const nextSnapshot = JSON.stringify(levelManager.data.settings.goalComposition);
    if (previousSnapshot === nextSnapshot) {
      return;
    }

    getUIManager().syncUI(levelManager.data);
    syncLevelDisplay();
    applyRuntimeSettingChanges(['goalComposition']);
  });

  uiManager.on('inventory-select', (detail) => {
    const runtimeScene = getRuntimeScene();
    if (runtimeScene?.selectInventoryTarget?.(detail)) {
      getUIManager().syncUI(levelManager.data);
    }
  });

  uiManager.on('inventory-enemy-rename', (detail) => {
    const enemy = levelManager.data.enemies.find((candidate) => candidate.id === detail.enemyId);
    if (!enemy) {
      return;
    }

    const usedNames = new Set(
      levelManager.data.enemies
        .filter((candidate) => candidate !== enemy)
        .map((candidate) => candidate.name?.trim().toLowerCase())
        .filter((value): value is string => Boolean(value))
    );
    const nextName = createUniqueEnemyName(usedNames, detail.name);
    const previousName = enemy.name;
    if (previousName === nextName) {
      return;
    }

    levelManager.saveHistoryDelta(() => {
      if (previousName === undefined) {
        delete enemy.name;
        return;
      }

      enemy.name = previousName;
    });
    enemy.name = nextName;
    getUIManager().syncUI(levelManager.data);
  });

  uiManager.on('context-action', (detail) => {
    const data = levelManager.data;
    const settings = data.settings;
    const selected = getSelectedObject();
    const inferredScope: ContextActionScope | null = isEnemyContextActionType(detail.type)
      ? 'enemy'
      : isObstacleContextActionType(detail.type)
        ? 'obstacle'
        : null;
    const scope = detail.scope ?? inferredScope;
    if (!scope) {
      return;
    }

    let hasChanges = false;
    const enemyChanges: Array<{
      enemy: EnemyData;
      key: EnemyContextKey;
      hadValue: boolean;
      previousValue: EnemyData[EnemyContextKey] | undefined;
    }> = [];
    const settingChanges: Array<{
      key: keyof LevelSettings;
      previousValue: LevelSettings[keyof LevelSettings];
    }> = [];
    const obstacleChanges: Array<{
      obstacle: ObstacleData;
      key: ObstacleContextKey;
      hadValue: boolean;
      previousValue: ObstacleData[ObstacleContextKey] | undefined;
    }> = [];

    const recordEnemyChange = (enemy: EnemyData, key: EnemyContextKey): void => {
      enemyChanges.push({
        enemy,
        key,
        hadValue: Object.prototype.hasOwnProperty.call(enemy, key),
        previousValue: enemy[key]
      });
    };

    const recordSettingChange = <TKey extends keyof LevelSettings>(key: TKey): void => {
      settingChanges.push({
        key,
        previousValue: settings[key]
      });
    };

    const recordObstacleChange = (obstacle: ObstacleData, key: ObstacleContextKey): void => {
      obstacleChanges.push({
        obstacle,
        key,
        hadValue: Object.prototype.hasOwnProperty.call(obstacle, key),
        previousValue: obstacle[key]
      });
    };

    if (scope === 'enemy' && isEnemyContextActionType(detail.type)) {
      const keys = ENEMY_CONTEXT_PROP_MAP[detail.type];
      const isLocalEnemy = selected?.type === 'enemy';
      if (detail.action === 'reset' && isLocalEnemy) {
        keys.forEach((key) => {
          if (key in selected.obj) {
            recordEnemyChange(selected.obj, key);
            delete selected.obj[key];
            hasChanges = true;
          }
        });
      } else if (detail.action === 'apply') {
        keys.forEach((key) => {
          const value = (isLocalEnemy ? selected.obj[key] : undefined) ?? settings[key];
          data.enemies.forEach((enemy) => {
            if (enemy[key] !== value) {
              recordEnemyChange(enemy, key);
              setEnemyValue(enemy, key, value as EnemyData[typeof key]);
              hasChanges = true;
            }
          });

          if (settings[key] !== value) {
            recordSettingChange(key);
            setLevelSetting(settings, key, value as LevelSettings[typeof key]);
            hasChanges = true;
          }
        });
      }
    } else if (scope === 'obstacle' && isObstacleContextActionType(detail.type)) {
      if (selected?.type !== 'obstacle' || selected.obstacleType === 'wall') {
        return;
      }

      const keys = OBSTACLE_CONTEXT_PROP_MAP[detail.type];
      const selectedObstacle = selected.obj as ObstacleData;
      const selectedObstacleType = selected.obstacleType;

      keys.forEach((key) => {
        const baseline = resolveObstacleOverrideBaseline(key, selectedObstacleType, settings);
        if (baseline === undefined) {
          return;
        }

        if (detail.action === 'reset') {
          if (Object.prototype.hasOwnProperty.call(selectedObstacle, key)) {
            recordObstacleChange(selectedObstacle, key);
            delete selectedObstacle[key];
            hasChanges = true;
          }
          return;
        }

        const sourceValue = (selectedObstacle[key] ?? baseline) as ObstacleData[typeof key];
        data.obstacles.forEach((obstacle) => {
          if (obstacle.type !== selectedObstacleType || obstacle[key] === sourceValue) {
            return;
          }

          recordObstacleChange(obstacle, key);
          setObstacleValue(obstacle, key, sourceValue);
          hasChanges = true;
        });

        const defaultSettingKey = resolveObstacleOverrideDefaultSettingKey(key, selectedObstacleType);
        if (defaultSettingKey && settings[defaultSettingKey] !== sourceValue) {
          recordSettingChange(defaultSettingKey);
          setLevelSetting(
            settings,
            defaultSettingKey,
            sourceValue as LevelSettings[typeof defaultSettingKey]
          );
          hasChanges = true;
        }
      });
    }

    if (hasChanges) {
      levelManager.saveHistoryDelta(() => {
        for (let i = settingChanges.length - 1; i >= 0; i -= 1) {
          const change = settingChanges[i];
          if (!change) {
            continue;
          }
          setLevelSetting(settings, change.key, change.previousValue as LevelSettings[typeof change.key]);
        }

        for (let i = enemyChanges.length - 1; i >= 0; i -= 1) {
          const change = enemyChanges[i];
          if (!change) {
            continue;
          }

          if (change.hadValue) {
            setEnemyValue(change.enemy, change.key, change.previousValue as EnemyData[typeof change.key]);
            continue;
          }

          delete change.enemy[change.key];
        }

        for (let i = obstacleChanges.length - 1; i >= 0; i -= 1) {
          const change = obstacleChanges[i];
          if (!change) {
            continue;
          }

          if (change.hadValue) {
            setObstacleValue(
              change.obstacle,
              change.key,
              change.previousValue as ObstacleData[typeof change.key]
            );
            continue;
          }

          delete change.obstacle[change.key];
        }
      });
      restart(true);
    }
  });

  uiManager.on('settings-changed', (detail) => {
    handleSettingsChanged(detail, levelManager);
  });
}

function bootstrap(): void {
  logger.info('Re:Color - System Booting...');

  const levelManager = new LevelManager();
  const uiManager = new UIManager();
  initializeAppContext({
    levelManager,
    uiManager,
    mode: 'EDIT',
    selectedObject: null
  });

  syncRuntimeGrid();
  game = createGame();
  wireKeyboardShortcuts();
  wireUIEvents();

  onDomReady(() => {
    syncRuntimeGrid();
    getUIManager().syncUI(getLevelManager().data);
    syncLevelDisplay();
    const firstTool = document.querySelector<HTMLElement>(`.tool-btn[data-tool="${TOOLS.WALL}"]`);
    getUIManager().setActiveTool(firstTool);
  });
}

try {
  bootstrap();
} catch (error) {
  logger.error('Init Error', error);
}
