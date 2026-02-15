import { runtimeConfig } from '../utils/Constants.js';
import { logger } from '../utils/Logger.js';
import {
  LEVEL_SCHEMA_VERSION,
  MAX_GRID_SIZE,
  MAX_MAP_TILES,
  MIN_GRID_SIZE,
  MIN_MAP_TILES,
  clamp,
  clampLevelIndex,
  createDefaultLevel,
  deepClone,
  normalizeSettingValue,
  normalizeLevelData,
  normalizePoint,
  parseCatalogPayload,
  snapToGrid
} from './level/LevelSchema.js';

import type {
  EnemyData,
  GoalRequirement,
  HexColor,
  LevelData,
  LevelSettings,
  ObstacleData,
  Tool
} from '../types/domain.js';

const MAX_HISTORY = 50;
const CATALOG_FILENAME = 'recolor-level-catalog.json';

interface SnapshotHistoryEntry {
  kind: 'snapshot';
  data: LevelData;
}

interface DeltaHistoryEntry {
  kind: 'delta';
  undo: () => void;
}

type HistoryEntry = SnapshotHistoryEntry | DeltaHistoryEntry;

function positionKey(x: number, y: number): string {
  return `${x}:${y}`;
}

function asNumberArray(value: unknown): number[] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const numbers = value.filter((item): item is number => typeof item === 'number' && Number.isFinite(item));
  return numbers.length === value.length ? numbers : null;
}

function asGoalRequirementArray(value: unknown): GoalRequirement[] | null {
  if (!Array.isArray(value)) {
    return null;
  }

  const requirements = value.filter(
    (item): item is GoalRequirement =>
      typeof item === 'object' &&
      item !== null &&
      typeof item.color === 'string' &&
      /^#[0-9a-f]{6}$/i.test(item.color) &&
      typeof item.percent === 'number' &&
      Number.isFinite(item.percent)
  );

  return requirements.length === value.length ? requirements : null;
}

function cloneGoalComposition(goalComposition: readonly GoalRequirement[]): GoalRequirement[] {
  return goalComposition.map((entry) => ({ ...entry }));
}

function areGoalCompositionsEqual(
  left: readonly GoalRequirement[],
  right: readonly GoalRequirement[]
): boolean {
  if (left.length !== right.length) {
    return false;
  }

  return left.every((entry, index) => {
    const other = right[index];
    return other?.color === entry.color && other?.percent === entry.percent;
  });
}

function areSettingValuesEqual(left: unknown, right: unknown): boolean {
  const leftArray = asNumberArray(left);
  const rightArray = asNumberArray(right);
  if (leftArray && rightArray) {
    if (leftArray.length !== rightArray.length) {
      return false;
    }

    return leftArray.every((value, index) => value === rightArray[index]);
  }

  return left === right;
}

function resolveObstacleTypeForColorDefaultSetting(key: keyof LevelSettings): ObstacleData['type'] | null {
  if (key === 'wallColorDefault') {
    return 'wall';
  }
  if (key === 'spikeColorDefault') {
    return 'spike';
  }
  if (key === 'bombColorDefault') {
    return 'bomb';
  }
  return null;
}

export class LevelManager {
  data: LevelData;

  activeTool: Tool;

  private readonly history: HistoryEntry[];

  private readonly maxHistory: number;

  private levels: LevelData[];

  private currentLevelIndex: number;

  constructor() {
    const defaultLevel = this.getDefaultLevel(0);
    this.data = deepClone(defaultLevel);
    this.activeTool = 'wall';
    this.history = [];
    this.maxHistory = MAX_HISTORY;
    this.levels = [deepClone(defaultLevel)];
    this.currentLevelIndex = 0;
  }

  saveHistory(): void {
    this.pushHistoryEntry({
      kind: 'snapshot',
      data: deepClone(this.data)
    });
  }

  saveHistoryDelta(undo: () => void): void {
    this.pushHistoryEntry({
      kind: 'delta',
      undo
    });
  }

  undo(): boolean {
    const entry = this.history.pop();
    if (!entry) {
      return false;
    }

    if (entry.kind === 'snapshot') {
      this.data = entry.data;
    } else {
      entry.undo();
    }

    this.syncRuntimeGrid(this.data.cellSize);
    return true;
  }

  getDefaultLevel(index = 0): LevelData {
    return createDefaultLevel(index, runtimeConfig.GRID_SIZE);
  }

  getLevelCount(): number {
    return this.levels.length;
  }

  getCurrentLevelIndex(): number {
    return this.currentLevelIndex;
  }

  hasNextLevel(): boolean {
    return this.currentLevelIndex < this.levels.length - 1;
  }

  hasPreviousLevel(): boolean {
    return this.currentLevelIndex > 0;
  }

  setCurrentLevel(index: number): boolean {
    if (index < 0 || index >= this.levels.length) {
      return false;
    }

    this.persistCurrentLevel();

    const next = this.levels[index];
    if (!next) {
      return false;
    }

    this.currentLevelIndex = index;
    this.data = deepClone(next);
    this.syncRuntimeGrid(this.data.cellSize);
    this.history.length = 0;
    return true;
  }

  nextLevel(): boolean {
    return this.setCurrentLevel(this.currentLevelIndex + 1);
  }

  previousLevel(): boolean {
    return this.setCurrentLevel(this.currentLevelIndex - 1);
  }

  createLevelAfterCurrent(): boolean {
    this.persistCurrentLevel();

    const nextIndex = this.currentLevelIndex + 1;
    const newLevel = this.createUniqueDefaultLevel();
    this.levels.splice(nextIndex, 0, deepClone(newLevel));
    this.currentLevelIndex = nextIndex;
    this.data = deepClone(newLevel);
    this.syncRuntimeGrid(this.data.cellSize);
    this.history.length = 0;
    return true;
  }

  duplicateCurrentLevel(): boolean {
    this.persistCurrentLevel();

    const source = this.levels[this.currentLevelIndex];
    if (!source) {
      return false;
    }

    const duplicate = deepClone(source);
    const duplicateName = this.createUniqueLevelName(`${source.name} Copy`);
    const duplicateId = this.createUniqueLevelId(`${source.id}-copy`);
    duplicate.name = duplicateName;
    duplicate.id = duplicateId;

    const nextIndex = this.currentLevelIndex + 1;
    this.levels.splice(nextIndex, 0, duplicate);
    this.currentLevelIndex = nextIndex;
    this.data = deepClone(duplicate);
    this.syncRuntimeGrid(this.data.cellSize);
    this.history.length = 0;
    return true;
  }

  removeCurrentLevel(): boolean {
    this.persistCurrentLevel();

    if (this.levels.length <= 1) {
      const replacement = this.getDefaultLevel(0);
      this.levels = [deepClone(replacement)];
      this.currentLevelIndex = 0;
      this.data = deepClone(replacement);
      this.syncRuntimeGrid(this.data.cellSize);
      this.history.length = 0;
      return true;
    }

    this.levels.splice(this.currentLevelIndex, 1);
    this.currentLevelIndex = clampLevelIndex(this.currentLevelIndex, this.levels.length);
    const next = this.levels[this.currentLevelIndex];
    if (!next) {
      return false;
    }

    this.data = deepClone(next);
    this.syncRuntimeGrid(this.data.cellSize);
    this.history.length = 0;
    return true;
  }

  setLevels(levels: LevelData[], startIndex = 0): boolean {
    if (!levels.length) {
      return false;
    }

    const snapshot = levels.map((level) => deepClone(level));
    const nextIndex = clampLevelIndex(Math.floor(startIndex), snapshot.length);
    const activeLevel = snapshot[nextIndex];
    if (!activeLevel) {
      return false;
    }

    this.levels = snapshot;
    this.currentLevelIndex = nextIndex;
    this.data = deepClone(activeLevel);
    this.syncRuntimeGrid(this.data.cellSize);
    this.history.length = 0;
    return true;
  }

  loadData(json: string | unknown): boolean {
    try {
      const parsed = typeof json === 'string' ? (JSON.parse(json) as unknown) : json;
      const hasLevelsArray =
        typeof parsed === 'object' &&
        parsed !== null &&
        Array.isArray((parsed as { levels?: unknown }).levels);
      const catalogPayload = parseCatalogPayload(parsed);

      if (catalogPayload) {
        const normalizedLevels = catalogPayload.levels.map((level, index) =>
          normalizeLevelData(level, this.getDefaultLevel(index))
        );

        if (!normalizedLevels.length) {
          normalizedLevels.push(this.getDefaultLevel(0));
        }

        const activeIndex = clampLevelIndex(catalogPayload.currentLevelIndex, normalizedLevels.length);
        return this.setLevels(normalizedLevels, activeIndex);
      }

      if (hasLevelsArray) {
        logger.error(
          'Load Error',
          new Error(`Unsupported catalog schema version; expected v${LEVEL_SCHEMA_VERSION}.`)
        );
        return false;
      }

      const normalizedLevel = normalizeLevelData(parsed, this.getDefaultLevel(0));
      return this.setLevels([normalizedLevel], 0);
    } catch (error) {
      logger.error('Load Error', error);
      return false;
    }
  }

  exportJSON(): string {
    this.persistCurrentLevel();

    const snapshot = this.levels.map((level) => deepClone(level));
    return JSON.stringify(
      {
        schemaVersion: LEVEL_SCHEMA_VERSION,
        currentLevelIndex: this.currentLevelIndex,
        levels: snapshot
      },
      null,
      2
    );
  }

  download(): void {
    const payload = this.exportJSON();
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    const objectUrl = URL.createObjectURL(blob);
    const node = document.createElement('a');
    node.setAttribute('href', objectUrl);
    node.setAttribute(
      'download',
      this.levels.length > 1 ? CATALOG_FILENAME : `${this.data.id || 'level'}.json`
    );
    document.body.append(node);
    node.click();
    node.remove();
    setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
    }, 0);
  }

  updateSetting<TKey extends keyof LevelSettings>(key: TKey, value: LevelSettings[TKey]): void {
    const normalizedValue = normalizeSettingValue(key, value, this.data.settings);
    const current = this.data.settings[key];

    if (key === 'goalComposition') {
      const normalizedComposition = asGoalRequirementArray(normalizedValue);
      const nextComposition = normalizedComposition
        ? cloneGoalComposition(normalizedComposition)
        : cloneGoalComposition(this.data.settings.goalComposition);
      const previousComposition = cloneGoalComposition(this.data.settings.goalComposition);

      if (areGoalCompositionsEqual(previousComposition, nextComposition)) {
        return;
      }

      this.saveHistoryDelta(() => {
        this.data.settings.goalComposition = cloneGoalComposition(previousComposition);
      });

      this.data.settings.goalComposition = cloneGoalComposition(nextComposition);
      return;
    }

    if (key === 'targetThresholds') {
      const nextThresholds = asNumberArray(normalizedValue) ?? [...this.data.settings.targetThresholds];
      const nextTargetPercent = nextThresholds[nextThresholds.length - 1] ?? this.data.settings.targetPercent;
      const previousThresholds = [...this.data.settings.targetThresholds];
      const previousTargetPercent = this.data.settings.targetPercent;

      if (
        areSettingValuesEqual(previousThresholds, nextThresholds) &&
        previousTargetPercent === nextTargetPercent
      ) {
        return;
      }

      this.saveHistoryDelta(() => {
        this.data.settings.targetThresholds = [...previousThresholds];
        this.data.settings.targetPercent = previousTargetPercent;
      });

      this.data.settings.targetThresholds = [...nextThresholds];
      this.data.settings.targetPercent = nextTargetPercent;
      return;
    }

    if (key === 'targetPercent') {
      const nextTargetPercent =
        typeof normalizedValue === 'number' ? normalizedValue : this.data.settings.targetPercent;
      const nextThresholds = [Math.round(nextTargetPercent)];
      const previousThresholds = [...this.data.settings.targetThresholds];
      const previousTargetPercent = this.data.settings.targetPercent;

      if (
        previousTargetPercent === nextTargetPercent &&
        areSettingValuesEqual(previousThresholds, nextThresholds)
      ) {
        return;
      }

      this.saveHistoryDelta(() => {
        this.data.settings.targetPercent = previousTargetPercent;
        this.data.settings.targetThresholds = [...previousThresholds];
      });

      this.data.settings.targetPercent = nextTargetPercent;
      this.data.settings.targetThresholds = nextThresholds;
      return;
    }

    if (areSettingValuesEqual(current, normalizedValue)) {
      return;
    }

    const obstacleTypeForColorSetting = resolveObstacleTypeForColorDefaultSetting(key);
    const priorObstacleColors: Array<{ obstacle: ObstacleData; previousColor: HexColor }> = [];
    if (
      obstacleTypeForColorSetting &&
      obstacleTypeForColorSetting !== 'wall' &&
      typeof current === 'string'
    ) {
      const previousDefaultColor = current.toLowerCase();
      this.data.obstacles.forEach((obstacle) => {
        if (obstacle.type !== obstacleTypeForColorSetting || typeof obstacle.color !== 'string') {
          return;
        }
        if (obstacle.color.toLowerCase() !== previousDefaultColor) {
          return;
        }
        priorObstacleColors.push({
          obstacle,
          previousColor: obstacle.color as HexColor
        });
      });
    }

    this.saveHistoryDelta(() => {
      this.data.settings[key] = current;
      priorObstacleColors.forEach(({ obstacle, previousColor }) => {
        obstacle.color = previousColor;
      });
    });

    this.data.settings[key] = normalizedValue;

    if (priorObstacleColors.length > 0) {
      priorObstacleColors.forEach(({ obstacle }) => {
        delete obstacle.color;
      });
    }
  }

  updateGridSettings(id: string, value: number, game?: Phaser.Game): boolean {
    if (!Number.isFinite(value)) {
      return false;
    }

    let hasChanges = false;
    let historySaved = false;

    const saveHistoryIfNeeded = (): void => {
      if (historySaved) {
        return;
      }

      this.saveHistory();
      historySaved = true;
    };

    if (id === 'input-cell-size') {
      const previousCellSize = this.data.cellSize;
      const cellSize = clamp(value, MIN_GRID_SIZE, MAX_GRID_SIZE);

      if (cellSize !== previousCellSize) {
        saveHistoryIfNeeded();
        this.syncRuntimeGrid(cellSize);
        this.data.cellSize = cellSize;
        hasChanges = true;

        this.data.walls.forEach((wall) => {
          wall.x = snapToGrid(wall.x, cellSize);
          wall.y = snapToGrid(wall.y, cellSize);
        });

        this.data.obstacles.forEach((obstacle) => {
          obstacle.x = snapToGrid(obstacle.x, cellSize);
          obstacle.y = snapToGrid(obstacle.y, cellSize);
        });

        this.data.enemies.forEach((enemy) => {
          enemy.x = snapToGrid(enemy.x, cellSize);
          enemy.y = snapToGrid(enemy.y, cellSize);
        });

        this.data.playerStart = normalizePoint(this.data.playerStart, this.data.playerStart, cellSize);
        this.data.exit = normalizePoint(this.data.exit, this.data.exit, cellSize);
      }
    }

    if (
      ['input-tiles-w', 'input-tiles-h', 'input-size-w-px', 'input-size-h-px', 'input-cell-size'].includes(id)
    ) {
      const cellSize = this.data.cellSize;
      let width = this.data.width;
      let height = this.data.height;

      if (id === 'input-tiles-w') {
        width = value * cellSize;
      } else if (id === 'input-tiles-h') {
        height = value * cellSize;
      } else if (id === 'input-size-w-px') {
        width = value;
      } else if (id === 'input-size-h-px') {
        height = value;
      }

      const snapDimension = (dimension: number): number => Math.round(dimension / cellSize) * cellSize;
      const nextWidth = clamp(snapDimension(width), cellSize * MIN_MAP_TILES, cellSize * MAX_MAP_TILES);
      const nextHeight = clamp(snapDimension(height), cellSize * MIN_MAP_TILES, cellSize * MAX_MAP_TILES);

      if (nextWidth !== this.data.width || nextHeight !== this.data.height) {
        saveHistoryIfNeeded();
        this.data.width = nextWidth;
        this.data.height = nextHeight;
        hasChanges = true;
      }
    }

    if (hasChanges) {
      this.clampEntitiesToBounds();
      game?.scale.resize(this.data.width, this.data.height);
    }

    return hasChanges;
  }

  private createUniqueDefaultLevel(): LevelData {
    const usedIds = new Set(this.levels.map((level) => level.id));
    let seed = this.levels.length + 1;
    while (usedIds.has(`level-${seed}`)) {
      seed += 1;
    }

    return this.getDefaultLevel(seed - 1);
  }

  private createUniqueLevelId(baseId: string): string {
    const normalizedBase = baseId
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-_]/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
    const fallback = normalizedBase.length > 0 ? normalizedBase : `level-${this.levels.length + 1}`;
    const used = new Set(this.levels.map((level) => level.id));
    if (!used.has(fallback)) {
      return fallback;
    }

    let suffix = 2;
    while (used.has(`${fallback}-${suffix}`)) {
      suffix += 1;
    }
    return `${fallback}-${suffix}`;
  }

  private createUniqueLevelName(baseName: string): string {
    const fallback = baseName.trim().length > 0 ? baseName.trim() : `Level ${this.levels.length + 1}`;
    const used = new Set(this.levels.map((level) => level.name));
    if (!used.has(fallback)) {
      return fallback;
    }

    let suffix = 2;
    while (used.has(`${fallback} (${suffix})`)) {
      suffix += 1;
    }
    return `${fallback} (${suffix})`;
  }

  private pushHistoryEntry(entry: HistoryEntry): void {
    this.history.push(entry);
    if (this.history.length > this.maxHistory) {
      this.history.shift();
    }
  }

  private persistCurrentLevel(): void {
    if (!this.levels[this.currentLevelIndex]) {
      this.levels[this.currentLevelIndex] = deepClone(this.data);
      return;
    }

    this.levels[this.currentLevelIndex] = deepClone(this.data);
  }

  private syncRuntimeGrid(cellSize: number): void {
    runtimeConfig.GRID_SIZE = cellSize;
    runtimeConfig.TILE_SIZE = Math.max(2, cellSize / 4);
  }

  private clampEntitiesToBounds(): void {
    const cellSize = this.data.cellSize;
    const halfCell = cellSize / 2;
    const maxX = Math.max(halfCell, this.data.width - halfCell);
    const maxY = Math.max(halfCell, this.data.height - halfCell);

    const clampCoord = (value: number, max: number): number =>
      clamp(snapToGrid(value, cellSize), halfCell, max);

    const normalizeEnemy = (enemy: EnemyData): EnemyData => ({
      ...enemy,
      x: clampCoord(enemy.x, maxX),
      y: clampCoord(enemy.y, maxY)
    });

    const normalizeObstacle = (obstacle: ObstacleData): ObstacleData => ({
      ...obstacle,
      x: clampCoord(obstacle.x, maxX),
      y: clampCoord(obstacle.y, maxY)
    });

    const dedupeByPosition = <TValue extends { x: number; y: number }>(
      values: readonly TValue[],
      keySelector: (value: TValue) => string = (value) => positionKey(value.x, value.y)
    ): TValue[] => {
      const seen = new Set<string>();
      const deduped: TValue[] = [];
      values.forEach((value) => {
        const key = keySelector(value);
        if (seen.has(key)) {
          return;
        }
        seen.add(key);
        deduped.push(value);
      });
      return deduped;
    };

    this.data.walls = dedupeByPosition(
      this.data.walls.map((wall) => ({
        x: clampCoord(wall.x, maxX),
        y: clampCoord(wall.y, maxY)
      }))
    );

    this.data.obstacles = dedupeByPosition(
      this.data.obstacles.map(normalizeObstacle),
      (obstacle) => `${obstacle.type}:${obstacle.x}:${obstacle.y}`
    );

    this.data.enemies = this.data.enemies.map(normalizeEnemy);
    this.data.playerStart = {
      x: clampCoord(this.data.playerStart.x, maxX),
      y: clampCoord(this.data.playerStart.y, maxY)
    };
    this.data.exit = {
      x: clampCoord(this.data.exit.x, maxX),
      y: clampCoord(this.data.exit.y, maxY)
    };
  }
}
