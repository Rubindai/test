import type { LevelManager } from '../managers/LevelManager.js';
import type { UIManager } from '../managers/UIManager.js';
import type { EditorMode, SelectedObject } from '../types/domain.js';

interface AppContextState {
  levelManager: LevelManager | null;
  uiManager: UIManager | null;
  currentMode: EditorMode;
  selectedObject: SelectedObject | null;
}

const state: AppContextState = {
  levelManager: null,
  uiManager: null,
  currentMode: 'EDIT',
  selectedObject: null
};

function requireLevelManager(): LevelManager {
  if (!state.levelManager) {
    throw new Error('LevelManager is not initialized.');
  }
  return state.levelManager;
}

function requireUIManager(): UIManager {
  if (!state.uiManager) {
    throw new Error('UIManager is not initialized.');
  }
  return state.uiManager;
}

export function initializeAppContext(params: {
  levelManager: LevelManager;
  uiManager: UIManager;
  mode?: EditorMode;
  selectedObject?: SelectedObject | null;
}): void {
  state.levelManager = params.levelManager;
  state.uiManager = params.uiManager;
  state.currentMode = params.mode ?? 'EDIT';
  state.selectedObject = params.selectedObject ?? null;
}

export function resetAppContext(): void {
  state.levelManager = null;
  state.uiManager = null;
  state.currentMode = 'EDIT';
  state.selectedObject = null;
}

export function setLevelManager(manager: LevelManager): void {
  state.levelManager = manager;
}

export function setUIManager(manager: UIManager): void {
  state.uiManager = manager;
}

export function getLevelManager(): LevelManager {
  return requireLevelManager();
}

export function getUIManager(): UIManager {
  return requireUIManager();
}

export function getCurrentMode(): EditorMode {
  return state.currentMode;
}

export function setCurrentMode(mode: EditorMode): void {
  state.currentMode = mode;
}

export function getSelectedObject(): SelectedObject | null {
  return state.selectedObject;
}

export function setSelectedObject(selection: SelectedObject | null): void {
  state.selectedObject = selection;
}
