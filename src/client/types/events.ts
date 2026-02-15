import type { EditorMode, GoalRequirement, Tool } from './domain.js';

export type ContextActionType =
  | 'enemy-sight'
  | 'enemy-chase'
  | 'enemy-wander'
  | 'enemy-size'
  | 'enemy-color'
  | 'obstacle-color'
  | 'bomb-delayed'
  | 'bomb-delay'
  | 'bomb-freeze'
  | 'bomb-spray-radius'
  | 'bomb-single-use'
  | 'bomb-fade-mode'
  | 'bomb-paint-decay'
  | 'bomb-paint-duration';

export type ContextAction = 'reset' | 'apply';
export type ContextActionScope = 'enemy' | 'obstacle';

export type InventorySelectEvent =
  | { target: 'player' | 'exit' }
  | { target: 'enemy'; enemyId: string }
  | { target: 'wall'; wallIndex: number }
  | { target: 'spike' | 'bomb'; obstacleIndex: number };

export interface UIEventMap {
  'tool-selected': Tool;
  'mode-changed': EditorMode;
  'theme-changed': { theme: 'light' | 'dark' };
  'sidebar-toggle': void;
  reset: void;
  undo: void;
  save: void;
  'load-file': File;
  'level-add': void;
  'level-duplicate': void;
  'level-delete': void;
  'level-next': void;
  'level-prev': void;
  'settings-changed': { id: string };
  'goal-composition-changed': { goals: GoalRequirement[] };
  'inventory-select': InventorySelectEvent;
  'inventory-enemy-rename': { enemyId: string; name: string };
  'context-action': { action: ContextAction; type: ContextActionType; scope?: ContextActionScope };
}

export type EventCallback<TPayload> = [TPayload] extends [void] ? () => void : (payload: TPayload) => void;
