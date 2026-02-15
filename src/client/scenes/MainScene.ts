import { resolveEnemyRuntimeConfig, resolveEnemyTuningCells } from '../ai/EnemyTuning.js';
import { getLevelObstacles, getObstacleDefinition } from '../content/LevelObjects.js';
import { getCurrentMode, getLevelManager, getUIManager, setSelectedObject } from '../core/AppContext.js';
import { Enemy } from '../entities/Enemy.js';
import { createPlayerBehavior } from '../player/PlayerBehaviorRegistry.js';
import { EditorSystem, type EditorSystemCallbacks } from '../systems/EditorSystem.js';
import { runtimeConfig } from '../utils/Constants.js';
import { createLogCorrelationId, logger } from '../utils/Logger.js';
import { resolveObstacleColor, resolveObstacleDefaultColor } from '../utils/ObstacleColors.js';
import { BombRuntimeSystem } from './runtime/BombRuntimeSystem.js';
import { CollidableIndex } from './runtime/CollidableIndex.js';
import { CoverageSystem } from './runtime/CoverageSystem.js';
import { EnemyRuntimeSystem } from './runtime/EnemyRuntimeSystem.js';
import { PaintRuntimeSystem } from './runtime/PaintRuntimeSystem.js';
import { ProgressionRuntimeSystem } from './runtime/ProgressionRuntimeSystem.js';
import { toColor } from './runtime/SceneColor.js';

import type { PlayerBehavior } from '../player/PlayerBehavior.js';
import type {
  EditorMode,
  EnemyData,
  HexColor,
  LevelData,
  LevelSettings,
  ObstacleType,
  SelectedObject,
  Tool
} from '../types/domain.js';
import type { InventorySelectEvent } from '../types/events.js';

interface RuntimeKeys {
  W: Phaser.Input.Keyboard.Key;
  A: Phaser.Input.Keyboard.Key;
  S: Phaser.Input.Keyboard.Key;
  D: Phaser.Input.Keyboard.Key;
  SPACE: Phaser.Input.Keyboard.Key;
}

const BASE_TEXTURE_KEYS = [
  'player_base',
  'enemy_base',
  'wall_base',
  'spike_base',
  'bomb_base',
  'exit_base',
  'paint_base',
  'splat_base'
] as const;

export class MainScene extends Phaser.Scene {
  private static lastTextureSignature: string | null = null;

  private initError: string | null;

  private levelData!: LevelData;

  private mode: EditorMode;

  private platforms!: Phaser.Physics.Arcade.StaticGroup;

  private enemyGroup!: Phaser.Physics.Arcade.Group;

  private hazardousObstacles!: Phaser.Physics.Arcade.StaticGroup;

  private bombObstacles!: Phaser.Physics.Arcade.StaticGroup;

  private projectiles!: Phaser.Physics.Arcade.Group;

  private splats!: Phaser.GameObjects.Group;

  private coverageSystem: CoverageSystem;

  private enemyRuntimeSystem: EnemyRuntimeSystem;

  private paintRuntimeSystem!: PaintRuntimeSystem;

  private bombRuntimeSystem!: BombRuntimeSystem;

  private lastFired: number;

  private player!: Phaser.Physics.Arcade.Sprite;

  private playerBehavior!: PlayerBehavior;

  private exitDoor!: Phaser.Physics.Arcade.Image;

  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;

  private keys!: RuntimeKeys;

  private attractGraphics!: Phaser.GameObjects.Graphics;

  private debugGraphics!: Phaser.GameObjects.Graphics;

  private textGraphics!: Phaser.GameObjects.Text;

  private editorSystem?: EditorSystem;

  private progressionRuntimeSystem!: ProgressionRuntimeSystem;

  private collidableIndex: CollidableIndex;

  private readonly bombPaintableWallCenters: Set<string>;

  private editorEnemySprites: Map<EnemyData, Phaser.GameObjects.Image> | null;

  private editorGrid: Phaser.GameObjects.Graphics | null;

  constructor() {
    super({ key: 'MainScene' });
    this.initError = null;
    this.mode = 'EDIT';
    this.coverageSystem = new CoverageSystem(runtimeConfig.GRID_SIZE, runtimeConfig.TILE_SIZE);
    this.enemyRuntimeSystem = new EnemyRuntimeSystem();
    this.lastFired = 0;
    this.collidableIndex = new CollidableIndex(runtimeConfig.GRID_SIZE);
    this.bombPaintableWallCenters = new Set();
    this.editorEnemySprites = null;
    this.editorGrid = null;
  }

  init(): void {
    try {
      const levelManager = getLevelManager();
      this.levelData = levelManager.data;
      if (!this.levelData?.settings) {
        throw new Error('Settings missing');
      }
      this.mode = getCurrentMode();
      this.initError = null;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const correlationId = createLogCorrelationId('scene-init');
      this.initError = `Scene Init Error [${correlationId}]: ${message}`;
      logger.error('Scene Init Error', {
        correlationId,
        scene: 'MainScene',
        phase: 'init',
        mode: this.mode,
        error
      });
    }
  }

  create(): void {
    if (this.initError) {
      this.showError(this.initError);
      return;
    }

    try {
      this.physics.world.setBounds(0, 0, this.levelData.width, this.levelData.height);
      this.physics.world.setBoundsCollision(true, true, true, false);
      this.physics.world.gravity.set(0, this.levelData.settings.worldGravityY);

      this.generateBaseTextures();

      this.platforms = this.physics.add.staticGroup();
      this.enemyGroup = this.physics.add.group({ runChildUpdate: false });
      this.hazardousObstacles = this.physics.add.staticGroup();
      this.bombObstacles = this.physics.add.staticGroup();
      this.projectiles = this.physics.add.group({ defaultKey: 'paint_base', maxSize: 100 });
      this.splats = this.add.group({ defaultKey: 'splat_base', runChildUpdate: false });

      this.coverageSystem = new CoverageSystem(runtimeConfig.GRID_SIZE, runtimeConfig.TILE_SIZE);
      this.collidableIndex = new CollidableIndex(runtimeConfig.GRID_SIZE);
      this.enemyRuntimeSystem = new EnemyRuntimeSystem();
      this.lastFired = 0;
      this.bombRuntimeSystem = new BombRuntimeSystem({
        scene: this,
        bombs: this.bombObstacles,
        gridSize: runtimeConfig.GRID_SIZE,
        settings: this.levelData.settings,
        paintSurface: (x, y, color, sourceTeam, options) => {
          this.paintRuntimeSystem.paintSurface(x, y, color, sourceTeam, options);
        },
        freezeTarget: (target, durationSeconds) => {
          this.applyFreeze(target, durationSeconds);
        },
        isWallSurface: (x, y) => this.bombPaintableWallCenters.has(this.toSurfaceKey(x, y)),
        logBombEvent: (level, message, data) => {
          if (level === 'warn') {
            logger.warn(message, data);
            return;
          }
          if (level === 'info') {
            logger.info(message, data);
            return;
          }
          logger.debug(message, data);
        }
      });

      this.buildLevel();
      this.createPlayer();
      this.playerBehavior = createPlayerBehavior(this.levelData.settings.playerBehaviorType);
      this.paintRuntimeSystem = new PaintRuntimeSystem({
        physics: this.physics,
        projectiles: this.projectiles,
        splats: this.splats,
        coverageSystem: this.coverageSystem,
        tileSize: runtimeConfig.TILE_SIZE,
        settings: this.levelData.settings,
        callbacks: {
          onCoverageUpdated: (coverageEntries, goalEntries, exitActive) => {
            getUIManager().updateHUD(coverageEntries, goalEntries, exitActive);
            if (exitActive) {
              this.exitDoor.setTint(0x2ecc71);
            } else {
              this.exitDoor.clearTint();
            }
          },
          onExitActivated: () => {
            this.exitDoor.setTint(0x2ecc71);
          }
        }
      });
      this.progressionRuntimeSystem = new ProgressionRuntimeSystem({
        scene: this,
        levelWidth: this.levelData.width,
        levelHeight: this.levelData.height,
        hasNextLevel: () => getLevelManager().hasNextLevel(),
        onContinue: () => {
          const manager = getLevelManager();
          manager.nextLevel();
          const ui = getUIManager();
          ui.syncUI(manager.data);
          ui.updateLevelDisplay(
            manager.data.name,
            manager.getCurrentLevelIndex() + 1,
            manager.getLevelCount()
          );
          this.scene.restart();
        }
      });

      this.cursors = this.input.keyboard?.createCursorKeys() as Phaser.Types.Input.Keyboard.CursorKeys;
      this.keys = this.input.keyboard?.addKeys('W,A,S,D,SPACE') as RuntimeKeys;
      this.attractGraphics = this.add.graphics().setDepth(10);

      this.debugGraphics = this.add.graphics().setDepth(1000);
      this.textGraphics = this.add
        .text(0, 0, '', { font: 'bold 12px Arial', color: '#00d2ff' })
        .setDepth(1001);

      if (this.mode === 'PLAY') {
        this.setupPlayMode();
      } else {
        this.setupEditMode();
      }

      this.applySceneTheme();
      getUIManager().syncUI(this.levelData);
      this.paintRuntimeSystem.syncCoverage();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const correlationId = createLogCorrelationId('scene-create');
      logger.error('Scene Create Error', {
        correlationId,
        scene: 'MainScene',
        phase: 'create',
        mode: this.mode,
        levelId: this.levelData?.id,
        levelName: this.levelData?.name,
        width: this.levelData?.width,
        height: this.levelData?.height,
        cellSize: this.levelData?.cellSize,
        settings: this.levelData
          ? {
              physicsEngine: this.levelData.settings.physicsEngine,
              playerBehaviorType: this.levelData.settings.playerBehaviorType,
              enemyBehaviorType: this.levelData.settings.enemyBehaviorType
            }
          : undefined,
        error
      });
      this.showError(`Scene Create Error [${correlationId}]: ${message}`);
    }
  }

  override update(time: number): void {
    if (this.mode === 'EDIT') {
      this.renderEditorRanges();
      return;
    }

    if (this.player.y > this.levelData.height + 50) {
      this.scene.restart();
      return;
    }

    const settings = this.levelData.settings;
    const leftPressed = this.cursors.left.isDown || this.keys.A.isDown;
    const rightPressed = this.cursors.right.isDown || this.keys.D.isDown;
    const jumpPressed = this.cursors.up.isDown || this.keys.W.isDown || this.keys.SPACE.isDown;
    const playerBody = this.player.body as Phaser.Physics.Arcade.Body | null;
    if (!playerBody) {
      return;
    }

    const playerFrozen = this.isFrozen(this.player, time);
    if (playerFrozen) {
      playerBody.setAllowGravity(false);
      playerBody.stop();
      this.player.setAcceleration(0, 0);
    } else {
      playerBody.setAllowGravity(true);
      this.playerBehavior.update(
        {
          player: this.player,
          body: playerBody,
          settings
        },
        {
          input: {
            left: leftPressed,
            right: rightPressed,
            jump: jumpPressed
          },
          time
        }
      );

      if (this.input.activePointer.leftButtonDown() && time > this.lastFired) {
        this.paintRuntimeSystem.fireProjectile(
          this.player.x,
          this.player.y,
          this.input.activePointer.worldX,
          this.input.activePointer.worldY,
          settings.playerColor,
          'player',
          time
        );
        this.lastFired = time + this.levelData.settings.fireIntervalMs;
      }
    }

    this.paintRuntimeSystem.update(time, this.levelData.width, this.levelData.height);
    this.bombRuntimeSystem.update(time);

    this.enemyRuntimeSystem.update(
      {
        enemyGroup: this.enemyGroup,
        player: this.player,
        pointer: this.input.activePointer,
        settings: this.levelData.settings,
        attractGraphics: this.attractGraphics,
        debugGraphics: this.debugGraphics,
        paintTrail: (x, y, color) => {
          this.paintRuntimeSystem.paintSurface(x, y, color, 'enemy');
        }
      },
      time
    );

    if (
      this.paintRuntimeSystem.isExitActive() &&
      Phaser.Geom.Intersects.RectangleToRectangle(this.player.getBounds(), this.exitDoor.getBounds())
    ) {
      this.progressionRuntimeSystem.showWinScreen();
    }
  }

  restartGame(): void {
    this.scene.restart();
  }

  selectInventoryTarget(target: InventorySelectEvent): boolean {
    if (this.mode !== 'EDIT' || !this.editorSystem) {
      return false;
    }

    this.activateSelectToolForInventory();
    this.editorSystem.clearObstacleGroupHighlight();
    switch (target.target) {
      case 'player':
        this.editorSystem.selectPlayer();
        return true;
      case 'exit':
        this.editorSystem.selectExit();
        return true;
      case 'enemy':
        return this.editorSystem.selectEnemyById(target.enemyId);
      case 'wall':
        return this.editorSystem.selectWallByIndex(target.wallIndex);
      case 'spike':
      case 'bomb':
        return this.editorSystem.selectObstacleByIndex(target.target, target.obstacleIndex);
      default:
        return false;
    }
  }

  selectObstacleGroup(type: ObstacleType, color: HexColor, cycle = false): boolean {
    if (this.mode !== 'EDIT' || !this.editorSystem) {
      return false;
    }

    this.activateSelectToolForInventory();
    setSelectedObject(null);
    getUIManager().updateContextPanel('select');
    return this.editorSystem.highlightObstacleGroup(type, color, cycle);
  }

  clearObstacleGroupSelection(): void {
    this.editorSystem?.clearObstacleGroupHighlight();
  }

  deleteObstacleGroup(type: ObstacleType, color: HexColor): boolean {
    if (this.mode !== 'EDIT') {
      return false;
    }

    const normalizedColor = color.toLowerCase();
    const wallDefaultColor = resolveObstacleDefaultColor('wall', this.levelData.settings).toLowerCase();
    const previousWalls = this.levelData.walls.map((wall) => ({ ...wall }));
    const previousObstacles = this.levelData.obstacles.map((obstacle) => ({ ...obstacle }));

    let hasChanges = false;
    if (type === 'wall' && normalizedColor === wallDefaultColor) {
      if (this.levelData.walls.length > 0) {
        this.levelData.walls = [];
        hasChanges = true;
      }
    }

    this.levelData.obstacles = this.levelData.obstacles.filter((obstacle) => {
      if (obstacle.type !== type) {
        return true;
      }

      const obstacleColor = resolveObstacleColor(obstacle, this.levelData.settings).toLowerCase();
      if (obstacleColor !== normalizedColor) {
        return true;
      }

      hasChanges = true;
      return false;
    });

    if (!hasChanges) {
      return false;
    }

    const manager = getLevelManager();
    manager.saveHistoryDelta(() => {
      this.levelData.walls = previousWalls.map((wall) => ({ ...wall }));
      this.levelData.obstacles = previousObstacles.map((obstacle) => ({ ...obstacle }));
    });

    this.refreshEditorObstacles();
    this.editorSystem?.highlightObstacleGroup(type, color, false);
    return true;
  }

  recolorObstacleGroup(type: ObstacleType, fromColor: HexColor, toColor: HexColor): boolean {
    if (this.mode !== 'EDIT' || type === 'wall') {
      return false;
    }

    const from = fromColor.toLowerCase();
    const targetColor = toColor.toLowerCase() as HexColor;
    const previousObstacles = this.levelData.obstacles.map((obstacle) => ({ ...obstacle }));
    let hasChanges = false;

    this.levelData.obstacles = this.levelData.obstacles.map((obstacle) => {
      if (obstacle.type !== type) {
        return obstacle;
      }

      const resolvedColor = resolveObstacleColor(obstacle, this.levelData.settings).toLowerCase();
      if (resolvedColor !== from) {
        return obstacle;
      }

      hasChanges = true;
      return {
        ...obstacle,
        color: targetColor
      };
    });

    if (!hasChanges) {
      return false;
    }

    const manager = getLevelManager();
    manager.saveHistoryDelta(() => {
      this.levelData.obstacles = previousObstacles.map((obstacle) => ({ ...obstacle }));
    });

    this.refreshEditorObstacles();
    this.editorSystem?.highlightObstacleGroup(type, targetColor, false);
    return true;
  }

  applyRuntimeSettingChanges(changedKeys: readonly (keyof LevelSettings)[]): void {
    if (!changedKeys.length || !this.paintRuntimeSystem) {
      return;
    }

    if (changedKeys.includes('worldGravityY')) {
      this.physics.world.gravity.set(0, this.levelData.settings.worldGravityY);
    }

    if (
      changedKeys.includes('targetPercent') ||
      changedKeys.includes('targetThresholds') ||
      changedKeys.includes('goalTeam') ||
      changedKeys.includes('goalComposition') ||
      changedKeys.includes('goalRangeLowerPercent') ||
      changedKeys.includes('goalRangeUpperPercent') ||
      changedKeys.includes('exitRuleMode')
    ) {
      this.paintRuntimeSystem.syncCoverage();
    }

    if (
      changedKeys.includes('bombDelayedDefault') ||
      changedKeys.includes('bombDelaySecondsDefault') ||
      changedKeys.includes('bombFreezeSecondsDefault') ||
      changedKeys.includes('bombSprayRadiusTilesDefault') ||
      changedKeys.includes('bombSingleUseDefault') ||
      changedKeys.includes('bombPaintDecayDefault') ||
      changedKeys.includes('bombPaintDurationDefault') ||
      changedKeys.includes('bombFadeModeDefault')
    ) {
      this.bombRuntimeSystem.syncBombs(getLevelObstacles(this.levelData));
    }

    if (
      changedKeys.includes('wallColorDefault') ||
      changedKeys.includes('spikeColorDefault') ||
      changedKeys.includes('bombColorDefault')
    ) {
      this.refreshEditorObstacles();
    }
  }

  private generateBaseTextures(force = false): void {
    const gridSize = runtimeConfig.GRID_SIZE;
    const textures = this.textures;
    const settings = this.levelData.settings;

    const playerWidth = (settings.playerWidthScale || 1) * gridSize;
    const playerHeight = (settings.playerHeightScale || 1) * gridSize;
    const enemyWidth = (settings.enemyWidthScale || 1) * gridSize;
    const enemyHeight = (settings.enemyHeightScale || 1) * gridSize;
    const wallWidth = (settings.wallWidthScale || 1) * gridSize;
    const wallHeight = (settings.wallHeightScale || 1) * gridSize;
    const spikeWidth = (settings.spikeWidthScale || 1) * gridSize;
    const spikeHeight = (settings.spikeHeightScale || 1) * gridSize;
    const exitWidth = (settings.exitWidthScale || 1) * gridSize;
    const exitHeight = (settings.exitHeightScale || 2) * gridSize;
    const textureSignature = [
      gridSize,
      settings.playerWidthScale,
      settings.playerHeightScale,
      settings.enemyWidthScale,
      settings.enemyHeightScale,
      settings.wallWidthScale,
      settings.wallHeightScale,
      settings.spikeWidthScale,
      settings.spikeHeightScale,
      settings.exitWidthScale,
      settings.exitHeightScale
    ].join('|');
    const hasAllBaseTextures = BASE_TEXTURE_KEYS.every((key) => textures.exists(key));

    if (
      !force &&
      hasAllBaseTextures &&
      MainScene.lastTextureSignature !== null &&
      MainScene.lastTextureSignature === textureSignature
    ) {
      return;
    }

    if (force || hasAllBaseTextures) {
      BASE_TEXTURE_KEYS.forEach((key) => {
        if (textures.exists(key)) {
          textures.remove(key);
        }
      });
    }

    this.makeRectTexture('player_base', playerWidth, playerHeight);
    this.makeRectTexture('enemy_base', enemyWidth, enemyHeight);
    this.makeRectTexture('wall_base', wallWidth, wallHeight, 0xffffff, true);
    this.makeSpikeTexture('spike_base', spikeWidth, spikeHeight);
    this.makeBombTexture('bomb_base', gridSize * 0.75);
    this.makeRectTexture('exit_base', exitWidth, exitHeight, 0xdfe6e9, true);
    this.makeRectTexture('paint_base', gridSize * 0.15, gridSize * 0.15);
    this.makeRectTexture('splat_base', gridSize * 0.5, gridSize * 0.5);
    MainScene.lastTextureSignature = textureSignature;
  }

  private makeRectTexture(
    key: string,
    width: number,
    height: number,
    color = 0xffffff,
    stroke = false
  ): void {
    const graphics = this.make.graphics();
    graphics.fillStyle(color).fillRect(0, 0, width, height);
    if (stroke) {
      graphics.lineStyle(1, 0x8a8f99).strokeRect(0, 0, width, height);
    }
    graphics.generateTexture(key, Math.max(1, width), Math.max(1, height));
    graphics.destroy();
  }

  private makeSpikeTexture(key: string, width: number, height: number): void {
    const graphics = this.make.graphics();
    graphics
      .fillStyle(0xffffff)
      .fillTriangle(width * 0.1, height, width * 0.5, height * 0.05, width * 0.9, height);
    graphics
      .lineStyle(1, 0x60656f)
      .strokeTriangle(width * 0.1, height, width * 0.5, height * 0.05, width * 0.9, height);
    graphics.generateTexture(key, Math.max(1, width), Math.max(1, height));
    graphics.destroy();
  }

  private makeBombTexture(key: string, size: number): void {
    const graphics = this.make.graphics();
    const radius = Math.max(6, size * 0.35);
    const center = radius + 3;
    graphics.fillStyle(0xffffff).fillCircle(center, center + 2, radius);
    graphics.lineStyle(2, 0x2d3436).strokeCircle(center, center + 2, radius);
    graphics
      .lineStyle(2, 0xf1c40f)
      .lineBetween(center + radius * 0.45, center - radius * 0.8, center + radius, center - radius - 8);
    graphics.fillStyle(0xf39c12).fillCircle(center + radius + 2, center - radius - 10, 3);
    const textureSize = Math.ceil(center + radius + 8);
    graphics.generateTexture(key, textureSize, textureSize);
    graphics.destroy();
  }

  private getExitRenderY(exitY: number): number {
    const halfGrid = runtimeConfig.GRID_SIZE / 2;
    const snappedY = Math.floor(exitY / runtimeConfig.GRID_SIZE) * runtimeConfig.GRID_SIZE + halfGrid;
    const heightOffset = ((this.levelData.settings.exitHeightScale || 2) - 1) * halfGrid;
    return snappedY - heightOffset;
  }

  private rebuildObstacleRuntimeState(): void {
    this.platforms.clear(true, true);
    this.hazardousObstacles.clear(true, true);
    this.bombObstacles.clear(true, true);
    this.coverageSystem = new CoverageSystem(runtimeConfig.GRID_SIZE, runtimeConfig.TILE_SIZE);
    this.collidableIndex = new CollidableIndex(runtimeConfig.GRID_SIZE);
    this.bombPaintableWallCenters.clear();

    const obstacles = getLevelObstacles(this.levelData);
    obstacles.forEach((obstacle) => {
      const definition = getObstacleDefinition(obstacle.type);
      const obstacleColor = toColor(resolveObstacleColor(obstacle, this.levelData.settings));

      if (definition.collidable) {
        this.platforms
          .create(obstacle.x, obstacle.y, definition.textureKey)
          .setTint(obstacleColor)
          .refreshBody();
        this.forEachObstacleFootprintCell(obstacle.x, obstacle.y, obstacle.type, (cellX, cellY) => {
          this.collidableIndex.add(cellX, cellY);
          if (obstacle.type === 'wall') {
            this.bombPaintableWallCenters.add(this.toSurfaceKey(cellX, cellY));
          }
        });
      }

      if (definition.lethal) {
        this.hazardousObstacles
          .create(obstacle.x, obstacle.y, definition.textureKey)
          .setTint(obstacleColor)
          .refreshBody();
      }

      if (obstacle.type === 'bomb') {
        this.bombObstacles
          .create(obstacle.x, obstacle.y, definition.textureKey)
          .setTint(obstacleColor)
          .refreshBody();
      }

      if (definition.contributesCoverage) {
        this.forEachObstacleFootprintCell(obstacle.x, obstacle.y, obstacle.type, (cellX, cellY) => {
          this.coverageSystem.registerSurface(cellX, cellY);
        });
      }
    });
    this.bombRuntimeSystem?.syncBombs(obstacles);
  }

  refreshEditorGridTheme(): void {
    this.applySceneTheme();
    if (this.mode !== 'EDIT') {
      return;
    }

    this.drawEditorGrid();
  }

  private applySceneTheme(): void {
    const isLight = document.body.classList.contains('light-theme');
    this.cameras.main.setBackgroundColor(isLight ? '#eef3f9' : '#111111');
  }

  private drawEditorGrid(): void {
    if (this.mode !== 'EDIT') {
      this.editorGrid?.destroy();
      this.editorGrid = null;
      return;
    }

    if (!this.editorGrid) {
      this.editorGrid = this.add.graphics().setDepth(-1);
    }

    const gridSize = runtimeConfig.GRID_SIZE;
    const isLight = document.body.classList.contains('light-theme');
    const gridColor = isLight ? 0xc8d0da : 0x333333;
    this.editorGrid.clear();
    this.editorGrid.lineStyle(1, gridColor, isLight ? 0.9 : 0.85);

    for (let x = 0; x < this.levelData.width; x += gridSize) {
      this.editorGrid.lineBetween(x, 0, x, this.levelData.height);
    }
    for (let y = 0; y < this.levelData.height; y += gridSize) {
      this.editorGrid.lineBetween(0, y, this.levelData.width, y);
    }
  }

  private buildLevel(): void {
    const gridSize = runtimeConfig.GRID_SIZE;
    this.drawEditorGrid();

    this.rebuildObstacleRuntimeState();
    const exitX = Math.floor(this.levelData.exit.x / gridSize) * gridSize + gridSize / 2;
    this.exitDoor = this.physics.add.staticImage(
      exitX,
      this.getExitRenderY(this.levelData.exit.y),
      'exit_base'
    );
  }

  private createPlayer(): void {
    const playerColor = toColor(this.levelData.settings.playerColor);
    this.player = this.physics.add.sprite(
      this.levelData.playerStart.x,
      this.levelData.playerStart.y,
      'player_base'
    );
    this.player.setTint(playerColor).setDepth(5).setCollideWorldBounds(true);
    this.player.refreshBody();
  }

  private hasGroundAt(worldX: number, worldY: number): boolean {
    if (!this.collidableIndex.hasAny()) {
      return true;
    }
    return this.collidableIndex.hasNearby(worldX, worldY);
  }

  private setupPlayMode(): void {
    const settings = this.levelData.settings;
    const gridSize = runtimeConfig.GRID_SIZE;

    this.physics.add.collider(this.player, this.platforms);
    this.physics.add.collider(this.enemyGroup, this.platforms);
    this.physics.add.overlap(this.player, this.hazardousObstacles, () => {
      this.scene.restart();
    });
    this.physics.add.overlap(this.player, this.bombObstacles, (object1, object2) => {
      this.handleBombTouch(object1, object2);
    });
    this.physics.add.overlap(this.enemyGroup, this.bombObstacles, (object1, object2) => {
      this.handleBombTouch(object1, object2);
    });
    this.physics.add.collider(this.projectiles, this.platforms, (object1, object2) => {
      this.paintRuntimeSystem.onPaintHit(object1, object2);
    });

    this.levelData.enemies.forEach((enemy) => {
      if (enemy.x >= this.levelData.width || enemy.y >= this.levelData.height) {
        return;
      }

      const enemyColorHex = enemy.enemyColor ?? settings.enemyColor ?? '#ff4757';
      const enemyColor = toColor(enemyColorHex);

      const mob = new Enemy(
        this,
        enemy.x,
        enemy.y,
        'enemy_base',
        resolveEnemyRuntimeConfig(enemy, settings, gridSize),
        enemy.behaviorType ?? settings.enemyBehaviorType,
        (worldX, worldY) => this.hasGroundAt(worldX, worldY)
      );

      const widthScale = enemy.enemyWidthScale ?? settings.enemyWidthScale ?? 1;
      const heightScale = enemy.enemyHeightScale ?? settings.enemyHeightScale ?? 1;
      const globalWidthScale = settings.enemyWidthScale || 1;
      const globalHeightScale = settings.enemyHeightScale || 1;
      mob.setScale(widthScale / globalWidthScale, heightScale / globalHeightScale);
      mob.refreshBody();

      mob.setTint(enemyColor);
      mob.paintColor = enemyColor;
      this.enemyGroup.add(mob);
    });
  }

  private handleBombTouch(object1: unknown, object2: unknown): void {
    const bombSprite = this.bombRuntimeSystem.resolveBombSprite(object1, object2);
    if (!bombSprite) {
      return;
    }

    const touchContext =
      this.resolveBombTouchContext(object1, bombSprite) ?? this.resolveBombTouchContext(object2, bombSprite);
    if (!touchContext) {
      return;
    }

    this.bombRuntimeSystem.onBombTouched(bombSprite, touchContext, this.time.now);
  }

  private resolveCollisionGameObject(object: unknown): Phaser.GameObjects.GameObject | null {
    if (object instanceof Phaser.GameObjects.GameObject) {
      return object;
    }

    if (typeof object !== 'object' || object === null || !('gameObject' in object)) {
      return null;
    }

    const owner = (object as { gameObject?: unknown }).gameObject;
    return owner instanceof Phaser.GameObjects.GameObject ? owner : null;
  }

  private resolveBombTouchContext(
    object: unknown,
    bombSprite: Phaser.Physics.Arcade.Image
  ): { team: 'player' | 'enemy'; color: number; target: Phaser.GameObjects.GameObject } | null {
    const candidate = this.resolveCollisionGameObject(object);
    if (!candidate || candidate === bombSprite) {
      return null;
    }

    if (candidate === this.player) {
      return {
        team: 'player',
        color: toColor(this.levelData.settings.playerColor),
        target: this.player
      };
    }

    if (candidate instanceof Enemy) {
      const enemyColor = candidate.paintColor ?? toColor(this.levelData.settings.enemyColor);
      return {
        team: 'enemy',
        color: enemyColor,
        target: candidate
      };
    }

    return null;
  }

  private applyFreeze(target: Phaser.GameObjects.GameObject, durationSeconds: number): void {
    if (durationSeconds <= 0 || !('getData' in target) || !('setData' in target)) {
      return;
    }

    const now = this.time.now;
    const current = target.getData('frozenUntil');
    const currentUntil = typeof current === 'number' ? current : Number.NEGATIVE_INFINITY;
    const nextUntil = Math.max(currentUntil, now + durationSeconds * 1000);
    target.setData('frozenUntil', nextUntil);
  }

  private isFrozen(target: Phaser.GameObjects.GameObject, now: number): boolean {
    if (!('getData' in target)) {
      return false;
    }

    const frozenUntil = target.getData('frozenUntil');
    return typeof frozenUntil === 'number' && frozenUntil > now;
  }

  private activateSelectToolForInventory(): void {
    const selectButton = document.querySelector<HTMLElement>('.tool-btn[data-tool="select"]');
    getUIManager().setActiveTool(selectButton);
    this.editorSystem?.setTool('select');
  }

  private addEditorEnemySprite(enemy: EnemyData): void {
    if (!this.editorEnemySprites) {
      return;
    }

    const settings = this.levelData.settings;
    const enemyColor = toColor(enemy.enemyColor ?? settings.enemyColor ?? '#ff4757');
    const sprite = this.add.image(enemy.x, enemy.y, 'enemy_base').setAlpha(0.6).setTint(enemyColor);
    const widthScale = enemy.enemyWidthScale ?? settings.enemyWidthScale ?? 1;
    const heightScale = enemy.enemyHeightScale ?? settings.enemyHeightScale ?? 1;
    const globalWidthScale = settings.enemyWidthScale || 1;
    const globalHeightScale = settings.enemyHeightScale || 1;
    sprite.setScale(widthScale / globalWidthScale, heightScale / globalHeightScale);
    this.editorEnemySprites.set(enemy, sprite);
  }

  private forEachObstacleFootprintCell(
    centerX: number,
    centerY: number,
    type: ObstacleType,
    callback: (x: number, y: number) => void
  ): void {
    const gridSize = runtimeConfig.GRID_SIZE;
    const halfGrid = gridSize / 2;
    const settings = this.levelData.settings;
    const widthScale =
      type === 'wall' ? settings.wallWidthScale : type === 'spike' ? settings.spikeWidthScale : 1;
    const heightScale =
      type === 'wall' ? settings.wallHeightScale : type === 'spike' ? settings.spikeHeightScale : 1;
    const halfWidth = Math.max(0.1, widthScale) * halfGrid;
    const halfHeight = Math.max(0.1, heightScale) * halfGrid;

    const minCol = Math.floor((centerX - halfWidth) / gridSize);
    const maxCol = Math.floor((centerX + halfWidth - 1e-6) / gridSize);
    const minRow = Math.floor((centerY - halfHeight) / gridSize);
    const maxRow = Math.floor((centerY + halfHeight - 1e-6) / gridSize);

    const minCenter = halfGrid;
    const maxCenterX = Math.max(minCenter, this.levelData.width - halfGrid);
    const maxCenterY = Math.max(minCenter, this.levelData.height - halfGrid);

    for (let col = minCol; col <= maxCol; col += 1) {
      const x = col * gridSize + halfGrid;
      if (x < minCenter || x > maxCenterX) {
        continue;
      }

      for (let row = minRow; row <= maxRow; row += 1) {
        const y = row * gridSize + halfGrid;
        if (y < minCenter || y > maxCenterY) {
          continue;
        }
        callback(x, y);
      }
    }
  }

  private toSurfaceKey(x: number, y: number): string {
    return `${Math.round(x)}:${Math.round(y)}`;
  }

  private removeEditorEnemySprites(enemies: EnemyData[]): void {
    if (!this.editorEnemySprites || this.editorEnemySprites.size === 0) {
      return;
    }

    enemies.forEach((enemy) => {
      const sprite = this.editorEnemySprites?.get(enemy);
      sprite?.destroy();
      this.editorEnemySprites?.delete(enemy);
    });
  }

  private updateEditorSelectionVisual(selection: SelectedObject): void {
    if (selection.type === 'enemy') {
      const sprite = this.editorEnemySprites?.get(selection.obj);
      if (sprite) {
        sprite.setPosition(selection.obj.x, selection.obj.y);
      }
      return;
    }

    if (selection.type === 'player') {
      this.player.setPosition(selection.obj.x, selection.obj.y);
      this.player.refreshBody();
      return;
    }

    if (selection.type === 'exit') {
      this.exitDoor.setPosition(selection.obj.x, this.getExitRenderY(selection.obj.y));
      this.exitDoor.refreshBody();
      return;
    }

    if (selection.type === 'obstacle') {
      this.refreshEditorObstacles();
    }
  }

  private refreshEditorObstacles(): void {
    this.rebuildObstacleRuntimeState();
  }

  refreshObstacleVisuals(): void {
    this.refreshEditorObstacles();
  }

  private setupEditMode(): void {
    this.physics.pause();
    this.player.setAlpha(0.5);
    this.editorEnemySprites = new Map();
    this.levelData.enemies.forEach((enemy) => {
      this.addEditorEnemySprite(enemy);
    });

    const editorCallbacks: EditorSystemCallbacks = {
      onSelectionMoved: (selection) => this.updateEditorSelectionVisual(selection),
      onEnemyAdded: (enemy) => this.addEditorEnemySprite(enemy),
      onEnemiesRemoved: (enemies) => this.removeEditorEnemySprites(enemies),
      onObstaclesChanged: () => this.refreshEditorObstacles()
    };
    this.editorSystem = new EditorSystem(this, this.levelData, editorCallbacks);

    const toolHandler = (tool: Tool): void => {
      this.editorSystem?.setTool(tool);
    };
    getUIManager().on('tool-selected', toolHandler);

    this.events.once('shutdown', () => {
      getUIManager().off('tool-selected', toolHandler);
      this.editorEnemySprites?.forEach((sprite) => {
        sprite.destroy();
      });
      this.editorEnemySprites = null;
    });
  }

  private renderEditorRanges(): void {
    if (!this.levelData?.settings) {
      return;
    }

    this.debugGraphics.clear();
    this.textGraphics.setText('');

    const tool = getLevelManager().activeTool;
    const isEnemyTool = tool === 'enemy';
    const isSelectTool = tool === 'select';

    if (!this.levelData.settings.debugAI && !isEnemyTool && !isSelectTool) {
      return;
    }

    const gridSize = runtimeConfig.GRID_SIZE;
    const settings = this.levelData.settings;

    this.levelData.enemies.forEach((enemy) => {
      const tuning = resolveEnemyTuningCells(enemy, settings);
      const sightWidth = tuning.sightWidth;
      const sightHeight = tuning.sightHeight;
      const chaseWidth = tuning.chaseWidth;
      const chaseHeight = tuning.chaseHeight;
      const wanderRadius = tuning.wanderRadius;

      const sightX = enemy.x - sightWidth * gridSize - gridSize / 2;
      const sightY = enemy.y - sightHeight * gridSize - gridSize / 2;
      const sightBoxWidth = (sightWidth * 2 + 1) * gridSize;
      const sightBoxHeight = (sightHeight * 2 + 1) * gridSize;

      const chaseX = enemy.x - chaseWidth * gridSize - gridSize / 2;
      const chaseY = enemy.y - chaseHeight * gridSize - gridSize / 2;
      const chaseBoxWidth = (chaseWidth * 2 + 1) * gridSize;
      const chaseBoxHeight = (chaseHeight * 2 + 1) * gridSize;

      const wanderWidth = wanderRadius * gridSize;

      this.debugGraphics.fillStyle(0xff4757, 0.15);
      this.debugGraphics.fillRect(chaseX, chaseY, chaseBoxWidth, chaseBoxHeight);
      this.debugGraphics.lineStyle(2, 0xff4757, 0.6);
      this.debugGraphics.strokeRect(chaseX, chaseY, chaseBoxWidth, chaseBoxHeight);

      this.drawDashedRect(sightX, sightY, sightBoxWidth, sightBoxHeight, 0xf1c40f, 0.8);
      this.debugGraphics.fillStyle(0xf1c40f, 0.05);
      this.debugGraphics.fillRect(sightX, sightY, sightBoxWidth, sightBoxHeight);

      this.debugGraphics.lineStyle(4, 0x3498db, 0.6);
      this.debugGraphics.lineBetween(enemy.x - wanderWidth, enemy.y, enemy.x + wanderWidth, enemy.y);

      if (isEnemyTool || isSelectTool) {
        this.textGraphics.setPosition(
          enemy.x - 45,
          enemy.y - Math.max(sightBoxHeight, chaseBoxHeight) / 2 - 25
        );
        this.textGraphics.setText('AI ZONE');
      }
    });
  }

  private drawDashedRect(
    x: number,
    y: number,
    width: number,
    height: number,
    color: number,
    alpha: number
  ): void {
    this.debugGraphics.lineStyle(2, color, alpha);
    const dashLength = 8;

    for (let i = 0; i < width; i += dashLength * 2) {
      this.debugGraphics.lineBetween(x + i, y, x + Math.min(i + dashLength, width), y);
      this.debugGraphics.lineBetween(x + i, y + height, x + Math.min(i + dashLength, width), y + height);
    }

    for (let i = 0; i < height; i += dashLength * 2) {
      this.debugGraphics.lineBetween(x, y + i, x, y + Math.min(i + dashLength, height));
      this.debugGraphics.lineBetween(x + width, y + i, x + width, y + Math.min(i + dashLength, height));
    }
  }

  private showError(message: string): void {
    this.add.text(10, 10, message, { font: '16px Courier', color: '#f00' });
  }
}
