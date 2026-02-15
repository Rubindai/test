import {
  addObstacle,
  createObstacleOccupancy,
  getLevelObstacles,
  hasObjectsInBounds,
  removeObjectsInBounds
} from '../content/LevelObjects.js';
import { getLevelManager, getUIManager, getSelectedObject, setSelectedObject } from '../core/AppContext.js';
import { runtimeConfig, TOOLS } from '../utils/Constants.js';
import { createUniqueEnemyId, createUniqueEnemyName } from '../utils/EnemyIdentity.js';
import { resolveObstacleColor, resolveObstacleDefaultColor } from '../utils/ObstacleColors.js';
import {
  findHandleFromEnemies,
  resolveHandleSearchDistanceWithOverrides,
  type EnemyHandle
} from './editor/EnemyHandleQuery.js';
import { EnemySpatialIndex } from './editor/EnemySpatialIndex.js';

import type {
  EnemyData,
  LevelData,
  LevelSettings,
  ObstacleType,
  SelectedObject,
  Tool
} from '../types/domain.js';

type EditorSceneBridge = Phaser.Scene;

export interface EditorSystemCallbacks {
  onSelectionMoved?: (selection: SelectedObject) => void;
  onEnemyAdded?: (enemy: EnemyData) => void;
  onEnemiesRemoved?: (enemies: EnemyData[]) => void;
  onObstaclesChanged?: () => void;
}

const SELECT_DISTANCE = 30;
const ENEMY_PLACE_BLOCK_DISTANCE = 20;
const RESIZE_TUNING_KEYS = [
  'sightWidth',
  'sightHeight',
  'chaseWidth',
  'chaseHeight',
  'wanderRadius'
] as const;
const CELL_EPSILON = 0.001;

type ResizeTuningKey = (typeof RESIZE_TUNING_KEYS)[number];

export class EditorSystem {
  private readonly scene: EditorSceneBridge;

  private readonly data: LevelData;

  private currentTool: Tool;

  private isDragging: boolean;

  private isResizing: EnemyHandle['type'] | null;

  private isMovingObject: boolean;

  private dragStart: { x: number; y: number };

  private resizeTarget: { x: number; y: number } | null;

  private selectedObject: SelectedObject | null;

  private readonly marker: Phaser.GameObjects.Graphics;

  private readonly dragBox: Phaser.GameObjects.Graphics;

  private readonly selectionBox: Phaser.GameObjects.Graphics;

  private readonly obstacleHighlightBox: Phaser.GameObjects.Graphics;

  private hasTransformHistorySnapshot: boolean;

  private hasTransformChanges: boolean;

  private pendingUISyncFrame: number | null;

  private readonly enemySpatialIndex: EnemySpatialIndex;

  private readonly callbacks: EditorSystemCallbacks;

  private maxEnemyOverrideHandleCells: number;

  private readonly pointerDownHandler: (pointer: Phaser.Input.Pointer) => void;

  private readonly pointerUpHandler: (pointer: Phaser.Input.Pointer) => void;

  private readonly pointerMoveHandler: (pointer: Phaser.Input.Pointer) => void;

  private highlightedObstacleGroup: { type: ObstacleType; color: string } | null;

  private readonly obstacleGroupCycleIndex: Map<string, number>;

  constructor(scene: EditorSceneBridge, levelData: LevelData, callbacks: EditorSystemCallbacks = {}) {
    this.scene = scene;
    this.data = levelData;
    this.callbacks = callbacks;
    this.currentTool = getLevelManager().activeTool;

    this.isDragging = false;
    this.isResizing = null;
    this.isMovingObject = false;
    this.dragStart = { x: 0, y: 0 };
    this.resizeTarget = null;

    this.selectedObject = getSelectedObject();

    this.marker = this.scene.add.graphics().setDepth(100);
    this.dragBox = this.scene.add.graphics().setDepth(90);
    this.selectionBox = this.scene.add.graphics().setDepth(95);
    this.obstacleHighlightBox = this.scene.add.graphics().setDepth(94);
    this.hasTransformHistorySnapshot = false;
    this.hasTransformChanges = false;
    this.pendingUISyncFrame = null;
    this.enemySpatialIndex = new EnemySpatialIndex(this.gridSize);
    this.enemySpatialIndex.rebuild(this.data.enemies);
    this.maxEnemyOverrideHandleCells = 1;
    this.recomputeMaxEnemyOverrideHandleCells();
    this.pointerDownHandler = (pointer: Phaser.Input.Pointer) => this.onDown(pointer);
    this.pointerUpHandler = (pointer: Phaser.Input.Pointer) => this.onUp(pointer);
    this.pointerMoveHandler = (pointer: Phaser.Input.Pointer) => this.onMove(pointer);
    this.highlightedObstacleGroup = null;
    this.obstacleGroupCycleIndex = new Map();

    this.setupInput();
    this.drawSelection();
    this.scene.events.once('shutdown', () => {
      this.teardownInput();
      this.cancelPendingUISync();
    });
  }

  private get gridSize(): number {
    return runtimeConfig.GRID_SIZE;
  }

  private snap(value: number): number {
    return Math.floor(value / this.gridSize) * this.gridSize + this.gridSize / 2;
  }

  private isSameCell(position: { x: number; y: number }, x: number, y: number): boolean {
    return Math.abs(position.x - x) <= CELL_EPSILON && Math.abs(position.y - y) <= CELL_EPSILON;
  }

  private getSelectableAtCell(worldX: number, worldY: number): SelectedObject | null {
    const x = this.snap(worldX);
    const y = this.snap(worldY);

    const enemyIndex = this.data.enemies.findIndex((candidate) => this.isSameCell(candidate, x, y));
    if (enemyIndex >= 0) {
      const enemy = this.data.enemies[enemyIndex];
      if (enemy) {
        return { type: 'enemy', index: enemyIndex, obj: enemy };
      }
    }

    if (this.isSameCell(this.data.playerStart, x, y)) {
      return { type: 'player', obj: this.data.playerStart };
    }

    if (this.isSameCell(this.data.exit, x, y)) {
      return { type: 'exit', obj: this.data.exit };
    }

    const wallIndex = this.data.walls.findIndex((candidate) => this.isSameCell(candidate, x, y));
    if (wallIndex >= 0) {
      const wall = this.data.walls[wallIndex];
      if (!wall) {
        return null;
      }
      return {
        type: 'obstacle',
        obstacleType: 'wall',
        index: wallIndex,
        color: resolveObstacleDefaultColor('wall', this.data.settings),
        obj: wall
      };
    }

    const obstacleIndex = this.data.obstacles.findIndex((candidate) => this.isSameCell(candidate, x, y));
    if (obstacleIndex < 0) {
      return null;
    }
    const obstacle = this.data.obstacles[obstacleIndex];
    if (!obstacle) {
      return null;
    }

    return {
      type: 'obstacle',
      obstacleType: obstacle.type,
      index: obstacleIndex,
      color: resolveObstacleColor(obstacle, this.data.settings),
      obj: obstacle
    };
  }

  private setupInput(): void {
    this.scene.input.on('pointerdown', this.pointerDownHandler);
    this.scene.input.on('pointerup', this.pointerUpHandler);
    this.scene.input.on('pointermove', this.pointerMoveHandler);
  }

  private teardownInput(): void {
    this.scene.input.off('pointerdown', this.pointerDownHandler);
    this.scene.input.off('pointerup', this.pointerUpHandler);
    this.scene.input.off('pointermove', this.pointerMoveHandler);
  }

  private saveTransformHistory(): void {
    if (this.hasTransformHistorySnapshot) {
      return;
    }

    const undo = this.createTransformUndo();
    if (undo) {
      getLevelManager().saveHistoryDelta(undo);
    } else {
      getLevelManager().saveHistory();
    }
    this.hasTransformHistorySnapshot = true;
  }

  private resetTransformTracking(): void {
    this.hasTransformHistorySnapshot = false;
    this.hasTransformChanges = false;
  }

  private getEnemyOverrideHandleCells(enemy: EnemyData): number {
    return Math.max(
      0,
      enemy.sightWidth ?? 0,
      enemy.sightHeight ?? 0,
      enemy.chaseWidth ?? 0,
      enemy.chaseHeight ?? 0,
      enemy.wanderRadius ?? 0
    );
  }

  private trackEnemyOverrideHandleCells(enemy: EnemyData): void {
    this.maxEnemyOverrideHandleCells = Math.max(
      this.maxEnemyOverrideHandleCells,
      this.getEnemyOverrideHandleCells(enemy)
    );
  }

  private recomputeMaxEnemyOverrideHandleCells(): void {
    this.maxEnemyOverrideHandleCells = 1;
    this.data.enemies.forEach((enemy) => {
      this.trackEnemyOverrideHandleCells(enemy);
    });
  }

  private resolveCandidateHandleSearchDistance(settings: LevelSettings): number {
    return resolveHandleSearchDistanceWithOverrides(
      settings,
      this.gridSize,
      this.maxEnemyOverrideHandleCells
    );
  }

  private captureResizeSnapshot(
    target: EnemyData | LevelSettings
  ): Record<ResizeTuningKey, number | undefined> {
    return {
      sightWidth: target.sightWidth,
      sightHeight: target.sightHeight,
      chaseWidth: target.chaseWidth,
      chaseHeight: target.chaseHeight,
      wanderRadius: target.wanderRadius
    };
  }

  private restoreResizeSnapshot(
    target: EnemyData | LevelSettings,
    snapshot: Record<ResizeTuningKey, number | undefined>
  ): void {
    RESIZE_TUNING_KEYS.forEach((key) => {
      const value = snapshot[key];
      if (value !== undefined) {
        target[key] = value;
        return;
      }

      if ('x' in target) {
        delete target[key];
      }
    });
  }

  private createTransformUndo(): (() => void) | null {
    if (this.isMovingObject && this.selectedObject) {
      const target = this.selectedObject.obj;
      const previousX = target.x;
      const previousY = target.y;
      return () => {
        target.x = previousX;
        target.y = previousY;
      };
    }

    if (this.isResizing) {
      const target: EnemyData | LevelSettings =
        this.selectedObject?.type === 'enemy' ? this.selectedObject.obj : this.data.settings;
      const snapshot = this.captureResizeSnapshot(target);
      return () => {
        this.restoreResizeSnapshot(target, snapshot);
      };
    }

    return null;
  }

  private scheduleUISync(): void {
    if (this.pendingUISyncFrame !== null) {
      return;
    }

    this.pendingUISyncFrame = window.requestAnimationFrame(() => {
      this.pendingUISyncFrame = null;
      getUIManager().syncUI(this.data);
    });
  }

  private cancelPendingUISync(): void {
    if (this.pendingUISyncFrame === null) {
      return;
    }

    window.cancelAnimationFrame(this.pendingUISyncFrame);
    this.pendingUISyncFrame = null;
  }

  setTool(tool: Tool): void {
    this.currentTool = tool;
    getLevelManager().activeTool = tool;

    if (tool !== TOOLS.SELECT) {
      this.clearObstacleGroupHighlight();
    }

    if (tool !== TOOLS.SELECT && tool !== TOOLS.ENEMY) {
      this.selectedObject = null;
      setSelectedObject(null);
      this.selectionBox.clear();
    }

    getUIManager().updateContextPanel(tool);
  }

  selectEnemyById(enemyId: string): boolean {
    const enemyIndex = this.data.enemies.findIndex((enemy) => enemy.id === enemyId);
    const enemy = enemyIndex >= 0 ? this.data.enemies[enemyIndex] : null;
    if (!enemy) {
      return false;
    }

    this.handleSelection({ type: 'enemy', index: enemyIndex, obj: enemy });
    return true;
  }

  selectWallByIndex(wallIndex: number): boolean {
    const wall = this.data.walls[wallIndex];
    if (!wall) {
      return false;
    }

    this.handleSelection({
      type: 'obstacle',
      obstacleType: 'wall',
      index: wallIndex,
      color: resolveObstacleDefaultColor('wall', this.data.settings),
      obj: wall
    });
    return true;
  }

  selectObstacleByIndex(type: 'spike' | 'bomb', obstacleIndex: number): boolean {
    const obstacle = this.data.obstacles[obstacleIndex];
    if (!obstacle || obstacle.type !== type) {
      return false;
    }

    this.handleSelection({
      type: 'obstacle',
      obstacleType: type,
      index: obstacleIndex,
      color: resolveObstacleColor(obstacle, this.data.settings),
      obj: obstacle
    });
    return true;
  }

  selectPlayer(): void {
    this.handleSelection({ type: 'player', obj: this.data.playerStart });
  }

  selectExit(): void {
    this.handleSelection({ type: 'exit', obj: this.data.exit });
  }

  clearObstacleGroupHighlight(): void {
    this.highlightedObstacleGroup = null;
    this.obstacleHighlightBox.clear();
  }

  highlightObstacleGroup(type: ObstacleType, color: string, cycle = false): boolean {
    const normalizedColor = color.trim().toLowerCase();
    const candidates = this.resolveObstacleGroupCandidates(type, normalizedColor);
    if (!candidates.length) {
      this.clearObstacleGroupHighlight();
      return false;
    }

    const groupKey = `${type}:${normalizedColor}`;
    const previousIndex = this.obstacleGroupCycleIndex.get(groupKey) ?? 0;
    const nextIndex = cycle
      ? (previousIndex + 1) % candidates.length
      : Math.min(previousIndex, candidates.length - 1);
    this.obstacleGroupCycleIndex.set(groupKey, nextIndex);
    this.highlightedObstacleGroup = {
      type,
      color: normalizedColor
    };
    this.renderObstacleGroupHighlight(candidates, nextIndex);
    return true;
  }

  private onDown(pointer: Phaser.Input.Pointer): void {
    if (this.currentTool === TOOLS.ENEMY || this.currentTool === TOOLS.SELECT) {
      const handle = this.getHandleAt(pointer.worldX, pointer.worldY);
      if (handle) {
        this.isResizing = handle.type;
        this.resizeTarget = { x: handle.x, y: handle.y };
        this.resetTransformTracking();
        return;
      }
    }

    if (this.currentTool === TOOLS.SELECT) {
      const selection = this.getSelectableAtCell(pointer.worldX, pointer.worldY);
      if (!selection) {
        this.handleSelection(null);
        return;
      }

      this.handleSelection(selection);
      this.isMovingObject = true;
      this.resetTransformTracking();
      return;
    } else if (this.currentTool === TOOLS.ENEMY) {
      const nearestEnemy = this.getNearestEnemy(pointer.worldX, pointer.worldY, SELECT_DISTANCE);
      if (nearestEnemy) {
        this.handleSelection(nearestEnemy);
        return;
      }
    }

    if (
      this.currentTool === TOOLS.WALL ||
      this.currentTool === TOOLS.SPIKE ||
      this.currentTool === TOOLS.BOMB ||
      this.currentTool === TOOLS.ERASER
    ) {
      this.isDragging = true;
      this.dragStart = { x: pointer.worldX, y: pointer.worldY };
      return;
    }

    this.handleClick(pointer);
  }

  private onMove(pointer: Phaser.Input.Pointer): void {
    if (this.isResizing && this.resizeTarget) {
      const dx = Math.abs(pointer.worldX - this.resizeTarget.x);
      const dy = Math.abs(pointer.worldY - this.resizeTarget.y);

      const target: EnemyData | LevelSettings =
        this.selectedObject?.type === 'enemy' ? this.selectedObject.obj : this.data.settings;

      if (this.isResizing === 'sight') {
        const nextSightWidth = Math.max(1, Math.round((dx - this.gridSize / 2) / this.gridSize));
        const nextSightHeight = Math.max(1, Math.round((dy - this.gridSize / 2) / this.gridSize));
        if (target.sightWidth !== nextSightWidth || target.sightHeight !== nextSightHeight) {
          this.saveTransformHistory();
          target.sightWidth = nextSightWidth;
          target.sightHeight = nextSightHeight;
          this.hasTransformChanges = true;
          this.scheduleUISync();
        }
      } else if (this.isResizing === 'chase') {
        const nextChaseWidth = Math.max(1, Math.round((dx - this.gridSize / 2) / this.gridSize));
        const nextChaseHeight = Math.max(1, Math.round((dy - this.gridSize / 2) / this.gridSize));
        if (target.chaseWidth !== nextChaseWidth || target.chaseHeight !== nextChaseHeight) {
          this.saveTransformHistory();
          target.chaseWidth = nextChaseWidth;
          target.chaseHeight = nextChaseHeight;
          this.hasTransformChanges = true;
          this.scheduleUISync();
        }
      } else {
        const nextWanderRadius = Math.max(1, Math.round(dx / this.gridSize));
        if (target.wanderRadius !== nextWanderRadius) {
          this.saveTransformHistory();
          target.wanderRadius = nextWanderRadius;
          this.hasTransformChanges = true;
          this.scheduleUISync();
        }
      }
      return;
    }

    const gx = Math.floor(pointer.worldX / this.gridSize) * this.gridSize;
    const gy = Math.floor(pointer.worldY / this.gridSize) * this.gridSize;

    if (this.isMovingObject && this.selectedObject) {
      const previousX = this.selectedObject.obj.x;
      const previousY = this.selectedObject.obj.y;
      const nextX = this.snap(pointer.worldX);
      const nextY = this.snap(pointer.worldY);
      if (previousX !== nextX || previousY !== nextY) {
        this.saveTransformHistory();
        this.selectedObject.obj.x = nextX;
        this.selectedObject.obj.y = nextY;
        if (this.selectedObject.type === 'enemy') {
          this.enemySpatialIndex.update(this.selectedObject.obj, previousX, previousY);
        }
        this.hasTransformChanges = true;
        this.callbacks.onSelectionMoved?.(this.selectedObject);
        this.drawSelection();
      }
      return;
    }

    this.marker.clear();
    if (this.currentTool !== TOOLS.SELECT) {
      let color = 0x3498db;
      if (this.currentTool === TOOLS.ERASER) {
        color = 0xe74c3c;
      } else if (this.currentTool === TOOLS.SPIKE) {
        color = 0xc0392b;
      } else if (this.currentTool === TOOLS.BOMB) {
        color = 0xf39c12;
      } else if (this.currentTool === TOOLS.ENEMY) {
        color = 0xf1c40f;
      }
      this.marker.lineStyle(2, color, 0.8).strokeRect(gx, gy, this.gridSize, this.gridSize);
    }

    if (this.currentTool === TOOLS.ENEMY || this.currentTool === TOOLS.SELECT) {
      const handle = this.getHandleAt(pointer.worldX, pointer.worldY);
      if (handle) {
        if (handle.type === 'wander') {
          this.marker
            .lineStyle(6, 0xffffff, 1)
            .lineBetween(handle.x - handle.width, handle.y, handle.x + handle.width, handle.y);
        } else {
          this.marker
            .lineStyle(4, 0xffffff, 1)
            .strokeRect(
              handle.x - handle.width,
              handle.y - handle.height,
              handle.width * 2,
              handle.height * 2
            );
        }
      }
    }

    if (this.isDragging) {
      const color = this.currentTool === TOOLS.ERASER ? 0xe74c3c : 0x3498db;
      this.dragBox.clear().fillStyle(color, 0.3);
      this.dragBox.fillRect(
        this.dragStart.x,
        this.dragStart.y,
        pointer.worldX - this.dragStart.x,
        pointer.worldY - this.dragStart.y
      );
    }
  }

  private onUp(pointer: Phaser.Input.Pointer): void {
    if (this.isResizing || this.isMovingObject) {
      const resizedEnemy = this.isResizing !== null && this.selectedObject?.type === 'enemy';
      const hasTransformChanges = this.hasTransformChanges;
      this.isResizing = null;
      this.isMovingObject = false;
      this.resizeTarget = null;
      this.resetTransformTracking();
      if (hasTransformChanges) {
        if (resizedEnemy) {
          this.recomputeMaxEnemyOverrideHandleCells();
        }
        if (this.selectedObject?.type === 'obstacle') {
          this.callbacks.onObstaclesChanged?.();
          this.refreshObstacleGroupHighlight();
        }
        this.cancelPendingUISync();
        getUIManager().syncUI(this.data);
      }
      return;
    }

    if (this.isDragging) {
      this.isDragging = false;
      this.dragBox.clear();

      if (
        this.currentTool === TOOLS.WALL ||
        this.currentTool === TOOLS.SPIKE ||
        this.currentTool === TOOLS.BOMB
      ) {
        const obstacleType: ObstacleType =
          this.currentTool === TOOLS.WALL ? 'wall' : this.currentTool === TOOLS.SPIKE ? 'spike' : 'bomb';
        this.handleDragFill(this.dragStart, pointer, obstacleType);
      } else if (this.currentTool === TOOLS.ERASER) {
        this.handleDragErase(this.dragStart, pointer);
      }
    }
  }

  private handleSelection(selection: SelectedObject | null): void {
    this.selectedObject = selection;
    setSelectedObject(selection);
    this.drawSelection();
    if (selection) {
      this.clearObstacleGroupHighlight();
    }

    if (selection) {
      getUIManager().updateContextPanel(selection.type);
    } else {
      getUIManager().updateContextPanel(this.currentTool);
    }
  }

  private drawSelection(): void {
    this.selectionBox.clear();
    if (!this.selectedObject) {
      return;
    }

    const { x, y } = this.selectedObject.obj;
    this.selectionBox.lineStyle(3, 0x00ff00, 1);
    this.selectionBox.strokeRect(
      x - this.gridSize / 2 - 2,
      y - this.gridSize / 2 - 2,
      this.gridSize + 4,
      this.gridSize + 4
    );
  }

  private resolveObstacleGroupCandidates(type: ObstacleType, color: string): Array<{ x: number; y: number }> {
    return getLevelObstacles(this.data)
      .filter((obstacle) => {
        if (obstacle.type !== type) {
          return false;
        }
        const obstacleColor = resolveObstacleColor(obstacle, this.data.settings).toLowerCase();
        return obstacleColor === color;
      })
      .map((obstacle) => ({ x: obstacle.x, y: obstacle.y }));
  }

  private renderObstacleGroupHighlight(
    candidates: readonly { x: number; y: number }[],
    activeIndex: number
  ): void {
    this.obstacleHighlightBox.clear();
    if (!candidates.length) {
      return;
    }

    candidates.forEach((candidate, index) => {
      const isActive = index === activeIndex;
      this.obstacleHighlightBox
        .lineStyle(isActive ? 3 : 2, isActive ? 0x00d2ff : 0x95a5a6, isActive ? 0.95 : 0.5)
        .strokeRect(
          candidate.x - this.gridSize / 2 - 1,
          candidate.y - this.gridSize / 2 - 1,
          this.gridSize + 2,
          this.gridSize + 2
        );
    });
  }

  private refreshObstacleGroupHighlight(): void {
    if (!this.highlightedObstacleGroup) {
      return;
    }

    this.highlightObstacleGroup(
      this.highlightedObstacleGroup.type,
      this.highlightedObstacleGroup.color,
      false
    );
  }

  private getNearestEnemy(x: number, y: number, maxDistance: number): SelectedObject | null {
    const nearestEnemy = this.enemySpatialIndex.findNearest(x, y, maxDistance);
    if (!nearestEnemy) {
      return null;
    }

    const index = this.data.enemies.indexOf(nearestEnemy);
    if (index === -1) {
      this.enemySpatialIndex.rebuild(this.data.enemies);
      return null;
    }

    return { type: 'enemy', index, obj: nearestEnemy };
  }

  private getHandleAt(x: number, y: number): EnemyHandle | null {
    const settings = this.data.settings;
    const candidateSearchDistance = this.resolveCandidateHandleSearchDistance(settings);
    const candidates = this.enemySpatialIndex.queryRange(x, y, candidateSearchDistance);
    return findHandleFromEnemies(candidates, x, y, settings, this.gridSize);
  }

  private handleClick(pointer: Phaser.Input.Pointer): void {
    const x = this.snap(pointer.worldX);
    const y = this.snap(pointer.worldY);
    let hasChanges = false;
    const levelManager = getLevelManager();

    if (this.currentTool === TOOLS.ENEMY) {
      if (this.getNearestEnemy(pointer.worldX, pointer.worldY, ENEMY_PLACE_BLOCK_DISTANCE)) {
        return;
      }
      const usedIds = new Set<string>();
      const usedNames = new Set<string>();
      this.data.enemies.forEach((enemyItem) => {
        if (enemyItem.id) {
          usedIds.add(enemyItem.id);
        }
        if (enemyItem.name) {
          usedNames.add(enemyItem.name.trim().toLowerCase());
        }
      });

      const enemy: EnemyData = {
        x,
        y,
        id: createUniqueEnemyId(usedIds),
        name: createUniqueEnemyName(usedNames)
      };
      this.data.enemies.push(enemy);
      this.enemySpatialIndex.add(enemy);
      this.trackEnemyOverrideHandleCells(enemy);
      levelManager.saveHistoryDelta(() => {
        const index = this.data.enemies.indexOf(enemy);
        if (index !== -1) {
          this.data.enemies.splice(index, 1);
        }
      });
      this.callbacks.onEnemyAdded?.(enemy);
      hasChanges = true;
    } else if (this.currentTool === TOOLS.PLAYER) {
      if (this.data.playerStart.x !== x || this.data.playerStart.y !== y) {
        const previousPlayerStart = { ...this.data.playerStart };
        this.data.playerStart = { x, y };
        levelManager.saveHistoryDelta(() => {
          this.data.playerStart = previousPlayerStart;
        });
        if (this.selectedObject?.type === 'player') {
          this.selectedObject = { type: 'player', obj: this.data.playerStart };
          setSelectedObject(this.selectedObject);
          this.drawSelection();
        }
        this.callbacks.onSelectionMoved?.({ type: 'player', obj: this.data.playerStart });
        hasChanges = true;
      }
    } else if (this.currentTool === TOOLS.EXIT) {
      if (this.data.exit.x !== x || this.data.exit.y !== y) {
        const previousExit = { ...this.data.exit };
        this.data.exit = { x, y };
        levelManager.saveHistoryDelta(() => {
          this.data.exit = previousExit;
        });
        if (this.selectedObject?.type === 'exit') {
          this.selectedObject = { type: 'exit', obj: this.data.exit };
          setSelectedObject(this.selectedObject);
          this.drawSelection();
        }
        this.callbacks.onSelectionMoved?.({ type: 'exit', obj: this.data.exit });
        hasChanges = true;
      }
    }

    if (hasChanges) {
      getUIManager().syncUI(this.data);
      this.refreshObstacleGroupHighlight();
    }
  }

  private handleDragFill(
    start: { x: number; y: number },
    end: Phaser.Input.Pointer,
    obstacleType: ObstacleType
  ): void {
    const startX = this.snap(start.x);
    const startY = this.snap(start.y);
    const endX = this.snap(end.worldX);
    const endY = this.snap(end.worldY);

    const minX = Math.min(startX, endX);
    const maxX = Math.max(startX, endX);
    const minY = Math.min(startY, endY);
    const maxY = Math.max(startY, endY);

    const occupied = createObstacleOccupancy(this.data, obstacleType);
    let hasChanges = false;
    const addedPositions: string[] = [];

    for (let x = minX; x <= maxX; x += this.gridSize) {
      for (let y = minY; y <= maxY; y += this.gridSize) {
        const position = `${x}:${y}`;
        if (occupied.has(position)) {
          continue;
        }
        const obstaclePayload = { type: obstacleType, x, y };
        const added = addObstacle(this.data, obstaclePayload, occupied);
        if (added) {
          hasChanges = true;
          addedPositions.push(position);
        }
      }
    }

    if (hasChanges) {
      const addedSet = new Set(addedPositions);
      getLevelManager().saveHistoryDelta(() => {
        if (obstacleType === 'wall') {
          this.data.walls = this.data.walls.filter((wall) => !addedSet.has(`${wall.x}:${wall.y}`));
          return;
        }

        this.data.obstacles = this.data.obstacles.filter(
          (obstacle) => !(obstacle.type === obstacleType && addedSet.has(`${obstacle.x}:${obstacle.y}`))
        );
      });
      this.callbacks.onObstaclesChanged?.();
      getUIManager().syncUI(this.data);
      this.refreshObstacleGroupHighlight();
    }
  }

  private handleDragErase(start: { x: number; y: number }, end: Phaser.Input.Pointer): void {
    const startX = this.snap(start.x);
    const startY = this.snap(start.y);
    const endX = this.snap(end.worldX);
    const endY = this.snap(end.worldY);

    const minX = Math.min(startX, endX);
    const maxX = Math.max(startX, endX);
    const minY = Math.min(startY, endY);
    const maxY = Math.max(startY, endY);

    if (!hasObjectsInBounds(this.data, minX, maxX, minY, maxY)) {
      return;
    }

    const removed = removeObjectsInBounds(this.data, minX, maxX, minY, maxY);
    if (removed.removedWalls <= 0 && removed.removedEnemies <= 0 && removed.removedObstacles <= 0) {
      return;
    }

    const removedWalls = removed.removedWallItems.map((wall) => ({ ...wall }));
    const removedEnemies = removed.removedEnemyItems.map((enemy) => ({ ...enemy }));
    const removedObstacles = removed.removedObstacleItems.map((obstacle) => ({ ...obstacle }));

    getLevelManager().saveHistoryDelta(() => {
      this.data.walls.push(...removedWalls.map((wall) => ({ ...wall })));
      this.data.enemies.push(...removedEnemies.map((enemy) => ({ ...enemy })));
      this.data.obstacles.push(...removedObstacles.map((obstacle) => ({ ...obstacle })));
    });

    if (removed.removedEnemies > 0) {
      this.enemySpatialIndex.rebuild(this.data.enemies);
      this.recomputeMaxEnemyOverrideHandleCells();
      this.callbacks.onEnemiesRemoved?.(removed.removedEnemyItems);
      if (
        this.selectedObject?.type === 'enemy' &&
        removed.removedEnemyItems.includes(this.selectedObject.obj)
      ) {
        this.handleSelection(null);
      }
    }

    if (this.selectedObject?.type === 'obstacle') {
      const removedSelectedWall =
        this.selectedObject.obstacleType === 'wall' &&
        removed.removedWallItems.includes(this.selectedObject.obj);
      const removedSelectedObstacle =
        this.selectedObject.obstacleType !== 'wall' &&
        removed.removedObstacleItems.includes(
          this.selectedObject.obj as (typeof removed.removedObstacleItems)[number]
        );
      if (removedSelectedWall || removedSelectedObstacle) {
        this.handleSelection(null);
      }
    }

    if (removed.removedWalls > 0 || removed.removedObstacles > 0) {
      this.callbacks.onObstaclesChanged?.();
    }

    if (removed.removedWalls > 0 || removed.removedEnemies > 0 || removed.removedObstacles > 0) {
      getUIManager().syncUI(this.data);
      this.refreshObstacleGroupHighlight();
    }
  }
}
