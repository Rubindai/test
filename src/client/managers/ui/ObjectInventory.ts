import { resolveObstacleColor, resolveObstacleDefaultColor } from '../../utils/ObstacleColors.js';

import type {
  EnemyData,
  GridPosition,
  LevelData,
  ObstacleData,
  ObstacleType,
  SelectedObject
} from '../../types/domain.js';

type InventoryGroupKey = 'player' | 'exit' | 'enemy' | 'wall' | 'spike' | 'bomb';
type SelectableObstacleType = Exclude<ObstacleType, 'wall'>;

export interface ObjectInventoryCallbacks {
  onSelectPlayer: () => void;
  onSelectExit: () => void;
  onSelectEnemy: (enemyId: string) => void;
  onRenameEnemy: (enemyId: string, name: string) => void;
  onSelectWall: (wallIndex: number) => void;
  onSelectObstacle: (type: SelectableObstacleType, obstacleIndex: number) => void;
}

interface InventoryRow {
  id: string;
  label: string;
  detail: string;
  color: string | null;
  active: boolean;
  onSelect: () => void;
  rename?: {
    value: string;
    fallback: string;
    onCommit: (value: string) => void;
  };
}

function sanitizeName(value: string, fallback: string): string {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

function toTileCoordinate(value: number, cellSize: number): number {
  return Math.round((value - cellSize / 2) / cellSize) + 1;
}

function formatCell(position: GridPosition, cellSize: number): string {
  const col = toTileCoordinate(position.x, cellSize);
  const row = toTileCoordinate(position.y, cellSize);
  return `Tile ${col}, ${row}`;
}

function obstacleLabel(type: ObstacleType): string {
  if (type === 'wall') {
    return 'Walls';
  }
  if (type === 'spike') {
    return 'Spikes';
  }
  return 'Bombs';
}

function selectionMatchesObstacle(
  selection: SelectedObject | null,
  type: ObstacleType,
  obstacle: GridPosition | ObstacleData
): boolean {
  return selection?.type === 'obstacle' && selection.obstacleType === type && selection.obj === obstacle;
}

export class ObjectInventory {
  private readonly root: HTMLElement;

  private readonly emptyLabel: HTMLElement;

  private readonly callbacks: ObjectInventoryCallbacks;

  private readonly expandedGroups: Map<InventoryGroupKey, boolean>;

  constructor(root: HTMLElement, emptyLabel: HTMLElement, callbacks: ObjectInventoryCallbacks) {
    this.root = root;
    this.emptyLabel = emptyLabel;
    this.callbacks = callbacks;
    this.expandedGroups = new Map();
  }

  sync(data: LevelData, selectedObject: SelectedObject | null): void {
    this.root.innerHTML = '';

    const groups: Array<{ key: InventoryGroupKey; title: string; rows: InventoryRow[] }> = [
      {
        key: 'player',
        title: 'Player',
        rows: [
          {
            id: 'player:0',
            label: 'Player Spawn',
            detail: formatCell(data.playerStart, data.cellSize),
            color: data.settings.playerColor,
            active: selectedObject?.type === 'player',
            onSelect: () => this.callbacks.onSelectPlayer()
          }
        ]
      },
      {
        key: 'exit',
        title: 'Exit',
        rows: [
          {
            id: 'exit:0',
            label: 'Exit Door',
            detail: formatCell(data.exit, data.cellSize),
            color: null,
            active: selectedObject?.type === 'exit',
            onSelect: () => this.callbacks.onSelectExit()
          }
        ]
      },
      {
        key: 'enemy',
        title: 'Enemies',
        rows: data.enemies.map((enemy, index) => this.createEnemyRow(enemy, index, data, selectedObject))
      },
      {
        key: 'wall',
        title: 'Walls',
        rows: data.walls.map((wall, index) => this.createWallRow(wall, index, data, selectedObject))
      },
      {
        key: 'spike',
        title: 'Spikes',
        rows: data.obstacles
          .map((obstacle, obstacleIndex) => ({ obstacle, obstacleIndex }))
          .filter((entry) => entry.obstacle.type === 'spike')
          .map((entry, listIndex) =>
            this.createObstacleRow(entry.obstacle, entry.obstacleIndex, listIndex, data, selectedObject)
          )
      },
      {
        key: 'bomb',
        title: 'Bombs',
        rows: data.obstacles
          .map((obstacle, obstacleIndex) => ({ obstacle, obstacleIndex }))
          .filter((entry) => entry.obstacle.type === 'bomb')
          .map((entry, listIndex) =>
            this.createObstacleRow(entry.obstacle, entry.obstacleIndex, listIndex, data, selectedObject)
          )
      }
    ];

    const visibleGroups = groups.filter((group) => group.rows.length > 0);
    this.emptyLabel.style.display = visibleGroups.length > 0 ? 'none' : 'block';

    visibleGroups.forEach((group) => {
      const groupElement = this.createGroup(group.key, `${group.title} (${group.rows.length})`, group.rows);
      this.root.append(groupElement);
    });
  }

  private createEnemyRow(
    enemy: EnemyData,
    index: number,
    data: LevelData,
    selectedObject: SelectedObject | null
  ): InventoryRow {
    const id = enemy.id ?? `enemy-${index + 1}`;
    const fallbackName = `Enemy ${index + 1}`;
    const name = enemy.name?.trim().length ? enemy.name : fallbackName;
    return {
      id,
      label: name,
      detail: formatCell(enemy, data.cellSize),
      color: enemy.enemyColor ?? data.settings.enemyColor,
      active: selectedObject?.type === 'enemy' && selectedObject.obj === enemy,
      onSelect: () => this.callbacks.onSelectEnemy(id),
      rename: {
        value: name,
        fallback: fallbackName,
        onCommit: (next) => {
          this.callbacks.onRenameEnemy(id, next);
        }
      }
    };
  }

  private createWallRow(
    wall: GridPosition,
    wallIndex: number,
    data: LevelData,
    selectedObject: SelectedObject | null
  ): InventoryRow {
    return {
      id: `wall:${wallIndex}`,
      label: `Wall ${wallIndex + 1}`,
      detail: formatCell(wall, data.cellSize),
      color: resolveObstacleDefaultColor('wall', data.settings),
      active: selectionMatchesObstacle(selectedObject, 'wall', wall),
      onSelect: () => this.callbacks.onSelectWall(wallIndex)
    };
  }

  private createObstacleRow(
    obstacle: ObstacleData,
    obstacleIndex: number,
    listIndex: number,
    data: LevelData,
    selectedObject: SelectedObject | null
  ): InventoryRow {
    const type = obstacle.type as SelectableObstacleType;
    return {
      id: `${type}:${obstacleIndex}`,
      label: `${obstacleLabel(type).slice(0, -1)} ${listIndex + 1}`,
      detail: formatCell(obstacle, data.cellSize),
      color: resolveObstacleColor(obstacle, data.settings),
      active: selectionMatchesObstacle(selectedObject, type, obstacle),
      onSelect: () => this.callbacks.onSelectObstacle(type, obstacleIndex)
    };
  }

  private createGroup(key: InventoryGroupKey, title: string, rows: readonly InventoryRow[]): HTMLElement {
    const details = document.createElement('details');
    details.className = 'inventory-folder';
    details.open = this.resolveGroupOpenState(key, rows);
    details.addEventListener('toggle', () => {
      this.expandedGroups.set(key, details.open);
    });

    const summary = document.createElement('summary');
    summary.className = 'inventory-folder-summary';
    summary.innerHTML = `<span class="inventory-folder-caret"></span><span>${title}</span>`;

    const body = document.createElement('div');
    body.className = 'inventory-folder-body';
    rows.forEach((row) => {
      body.append(this.createRow(row));
    });

    details.append(summary, body);
    return details;
  }

  private resolveGroupOpenState(key: InventoryGroupKey, rows: readonly InventoryRow[]): boolean {
    if (rows.some((row) => row.active)) {
      this.expandedGroups.set(key, true);
      return true;
    }

    const cached = this.expandedGroups.get(key);
    if (cached !== undefined) {
      return cached;
    }

    this.expandedGroups.set(key, key === 'player' || key === 'exit' || key === 'enemy');
    return this.expandedGroups.get(key) ?? false;
  }

  private createRow(row: InventoryRow): HTMLElement {
    const rowElement = document.createElement('div');
    rowElement.className = `inventory-item inventory-item-button${row.active ? ' active' : ''}`;
    rowElement.setAttribute('role', 'button');
    rowElement.tabIndex = 0;
    rowElement.addEventListener('click', () => row.onSelect());
    rowElement.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') {
        return;
      }

      event.preventDefault();
      row.onSelect();
    });

    const main = document.createElement('div');
    main.className = 'inventory-item-main';

    if (row.color) {
      const colorChip = document.createElement('span');
      colorChip.className = 'inventory-color-chip';
      colorChip.style.backgroundColor = row.color;
      main.append(colorChip);
    }

    const textWrap = document.createElement('div');
    textWrap.style.minWidth = '0';

    const label = document.createElement('div');
    label.className = 'inventory-label';
    label.textContent = row.label;
    label.title = row.label;

    const detail = document.createElement('div');
    detail.className = 'inventory-subtle';
    detail.textContent = row.detail;

    textWrap.append(label, detail);
    main.append(textWrap);
    rowElement.append(main);

    if (row.rename) {
      const actions = document.createElement('div');
      actions.className = 'inventory-actions';

      const nameInput = document.createElement('input');
      nameInput.className = 'inventory-name-input';
      nameInput.type = 'text';
      nameInput.value = row.rename.value;
      nameInput.maxLength = 48;
      nameInput.addEventListener('click', (event) => {
        event.stopPropagation();
      });
      nameInput.addEventListener('keydown', (event) => {
        event.stopPropagation();
      });
      nameInput.addEventListener('change', () => {
        const sanitized = sanitizeName(nameInput.value, row.rename?.fallback ?? row.rename?.value ?? '');
        nameInput.value = sanitized;
        row.rename?.onCommit(sanitized);
      });
      actions.append(nameInput);
      rowElement.append(actions);
    }

    return rowElement;
  }
}
