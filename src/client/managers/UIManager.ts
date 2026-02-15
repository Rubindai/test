// @ts-nocheck
/* eslint-disable max-lines -- Transitional orchestrator module; planned extraction tracked in docs/audit-2026-02-15.md */
import {
  SETTING_INPUT_IDS,
  UI_GLOBAL_SETTING_BINDINGS,
  UI_LOCAL_ENEMY_OVERRIDE_BINDINGS,
  UI_LOCAL_OBSTACLE_OVERRIDE_BINDINGS
} from '../config/SettingBindings.js';
import { getLevelManager, getSelectedObject, setSelectedObject } from '../core/AppContext.js';
import { resolveObstacleOverrideBaseline } from './level/LevelSchema.js';
import { ColorPickerPopover } from './ui/ColorPickerPopover.js';
import { collectEnvironmentColorOptions } from './ui/EnvironmentColorRegistry.js';
import { GoalCompositionEditor } from './ui/GoalCompositionEditor.js';
import { ObjectInventory } from './ui/ObjectInventory.js';

import type { EventCallback, UIEventMap } from '../types/events.js';
const CONTEXT_PANEL_IDS = [
  'ctx-enemy-instance',
  'ctx-obstacle-instance',
  'ctx-individual-empty',
  'inspector-hint'
];
const SELECTABLE_OBJECT_CONTEXTS = new Set([
  'wall',
  'spike',
  'bomb',
  'enemy',
  'player',
  'exit',
  'obstacle',
  'select'
]);
const PANEL_BY_SELECTION_TYPE = {
  enemy: 'ctx-enemy-instance',
  obstacle: 'ctx-obstacle-instance'
};
const TOP_LEVEL_PANEL_IDS = [
  'tools-section',
  'object-inventory-section',
  'inspector',
  'game-settings-section'
];
const GLOBAL_SCOPE_PANEL_IDS = Object.freeze({
  enemy: 'ctx-global-enemy-defaults',
  player: 'ctx-global-player-defaults',
  exit: 'ctx-global-exit-defaults',
  wall: 'ctx-global-wall-defaults',
  spike: 'ctx-global-spike-defaults',
  bomb: 'ctx-global-bomb-defaults',
  empty: 'ctx-global-empty'
});
const SIDEBAR_COLLAPSED_STORAGE_KEY = 'recolor.sidebar.collapsed';
const SIDEBAR_WIDTH_STORAGE_KEY = 'recolor.sidebar.width';
const SIDEBAR_SECTION_STATE_STORAGE_KEY = 'recolor.sidebar.sections';
const PANEL_LAYOUT_STORAGE_KEY = 'recolor.panel.layout.v2';
const THEME_STORAGE_KEY = 'recolor.theme';
const COLOR_INPUT_IDS = [
  'input-enemy-color',
  'input-player-color',
  'input-wall-color-default',
  'input-spike-color-default',
  'input-bomb-color-default',
  'input-local-enemy-color',
  'input-local-obstacle-color'
];
const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;
const SIDEBAR_MIN_WIDTH = 280;
const SIDEBAR_MAX_WIDTH = 620;
const MOBILE_SIDEBAR_BREAKPOINT = 980;
const PANEL_MIN_WIDTH = 280;
const PANEL_MIN_HEIGHT = 170;
const PANEL_DOCKED_MIN_HEIGHT = 170;
const PANEL_COLLAPSED_MIN_HEIGHT = 42;
const PANEL_MARGIN = 10;
function isFormElement(element) {
  return (
    element instanceof HTMLInputElement ||
    element instanceof HTMLSelectElement ||
    element instanceof HTMLTextAreaElement
  );
}
function toElementArray(nodeList) {
  return Array.from(nodeList);
}
function normalizeHexColor(value, fallback) {
  const normalized = value.trim().toLowerCase();
  return HEX_COLOR_PATTERN.test(normalized) ? normalized : fallback;
}
function hasIndividualOverridesPanel(selection) {
  if (!selection) {
    return false;
  }
  if (selection.type === 'enemy') {
    return true;
  }
  return selection.type === 'obstacle' && selection.obstacleType !== 'wall';
}
export class UIManager {
  listeners;
  elementCache;
  toolButtons;
  inspectorTabButtons;
  inspectorTabPanes;
  colorPicker;
  colorFieldButtons;
  goalCompositionEditor;
  objectInventory;
  isSidebarCollapsed;
  sidebarWidth;
  collapsedSidebarSections;
  panelLayout;
  panelZCounter;
  theme;
  activeInspectorTab;
  constructor() {
    this.listeners = new Map();
    this.elementCache = new Map();
    this.toolButtons = toElementArray(document.querySelectorAll('.tool-btn'));
    this.inspectorTabButtons = toElementArray(document.querySelectorAll('.inspector-tabs .tab-btn'));
    this.inspectorTabPanes = toElementArray(document.querySelectorAll('.tab-pane'));
    this.colorPicker = new ColorPickerPopover();
    this.colorFieldButtons = new Map();
    this.goalCompositionEditor = null;
    this.objectInventory = null;
    this.isSidebarCollapsed = this.loadSidebarPreference();
    this.sidebarWidth = this.loadSidebarWidthPreference();
    this.collapsedSidebarSections = this.loadSidebarSectionPreference();
    this.panelLayout = this.loadPanelLayoutPreference();
    this.panelZCounter = this.resolveInitialPanelZCounter();
    this.theme = this.loadThemePreference();
    this.activeInspectorTab = 'global';
    this.applyThemeState();
    this.setupListeners();
    this.setupGoalCompositionEditor();
    this.setupObjectInventory();
    this.setupColorFieldButtons();
    this.setupCollapsibleSections();
    this.setupPanelChrome();
    this.applyPanelLayout();
    this.applySidebarState();
  }
  getElementById(id) {
    if (this.elementCache.has(id)) {
      return this.elementCache.get(id);
    }
    const element = document.getElementById(id);
    this.elementCache.set(id, element);
    return element;
  }
  getFormElementById(id) {
    const element = this.getElementById(id);
    if (!isFormElement(element)) {
      return null;
    }
    return element;
  }
  setFormElementValue(element, value) {
    if (value === undefined || value === null) {
      return;
    }
    if (element instanceof HTMLInputElement && element.type === 'checkbox') {
      const nextChecked = Boolean(value);
      if (element.checked !== nextChecked) {
        element.checked = nextChecked;
      }
      return;
    }
    const nextValue = String(value);
    if (element.value !== nextValue) {
      element.value = nextValue;
    }
  }
  setupListeners() {
    this.toolButtons.forEach((button) => {
      if (!button.dataset.tool) {
        return;
      }
      button.addEventListener('click', (event) => {
        const target = event.currentTarget?.closest('.tool-btn[data-tool]');
        if (!target?.dataset.tool) {
          return;
        }
        this.setActiveTool(target);
        this.emit('tool-selected', target.dataset.tool);
      });
    });
    const helpHeader = this.getElementById('help-header');
    const helpText = this.getElementById('help-text');
    toElementArray(document.querySelectorAll('[data-desc]')).forEach((element) => {
      element.addEventListener('mouseenter', (event) => {
        const target = event.currentTarget?.closest('[data-desc]');
        if (!target || !helpHeader || !helpText) {
          return;
        }
        const fallbackTitle = target.querySelector('span')?.innerText ?? 'Property';
        helpHeader.innerText = (target.getAttribute('title') ?? fallbackTitle).toUpperCase();
        helpText.innerText = target.dataset.desc ?? '';
      });
      element.addEventListener('mouseleave', () => {
        if (!helpHeader || !helpText) {
          return;
        }
        helpHeader.innerText = 'INSPECTOR';
        helpText.innerText = 'Hover over any tool or setting to see details here.';
      });
    });
    this.listen('btn-play', 'click', () => this.setMode('PLAY'));
    this.listen('btn-edit', 'click', () => this.setMode('EDIT'));
    this.listen('btn-load', 'click', () => {
      this.getElementById('input-load-file')?.click();
    });
    this.listen('btn-sidebar-edge-toggle', 'click', () => {
      this.toggleSidebar();
      this.emit('sidebar-toggle');
    });
    const resizeHandle = this.getElementById('sidebar-resize-handle');
    resizeHandle?.addEventListener('pointerdown', (event) => {
      this.beginSidebarResize(event);
    });
    window.addEventListener('resize', () => {
      const clamped = this.clampSidebarWidth(this.sidebarWidth);
      if (clamped !== this.sidebarWidth) {
        this.sidebarWidth = clamped;
        this.persistSidebarWidthPreference();
      }
      this.applySidebarState();
      this.applyPanelLayout();
    });
    this.listen('btn-theme-toggle', 'click', () => {
      this.toggleTheme();
    });
    this.listen('btn-reset-layout', 'click', () => {
      this.resetAllPanelLayouts();
    });
    this.listen('btn-save', 'click', () => this.emit('save'));
    this.listen('btn-add-level', 'click', () => this.emit('level-add'));
    this.listen('btn-duplicate-level', 'click', () => this.emit('level-duplicate'));
    this.listen('btn-delete-level', 'click', () => this.emit('level-delete'));
    this.listen('btn-undo', 'click', () => this.emit('undo'));
    this.listen('btn-reset', 'click', () => this.emit('reset'));
    this.listen('btn-next-level', 'click', () => this.emit('level-next'));
    this.listen('btn-prev-level', 'click', () => this.emit('level-prev'));
    this.listen('input-load-file', 'change', (event) => {
      const input = event.currentTarget;
      const file = input?.files?.[0];
      if (!file) {
        return;
      }
      this.emit('load-file', file);
      input.value = '';
    });
    this.listen('btn-help', 'click', () => {
      const modal = this.getElementById('help-modal');
      if (modal) {
        modal.style.display = 'flex';
      }
    });
    window.toggleHelp = () => {
      const modal = this.getElementById('help-modal');
      if (modal) {
        modal.style.display = 'none';
      }
    };
    SETTING_INPUT_IDS.forEach((id) => {
      this.listen(id, 'change', () => this.emit('settings-changed', { id }));
    });
    toElementArray(document.querySelectorAll('.action-btn')).forEach((button) => {
      button.addEventListener('click', (event) => {
        const target = event.currentTarget;
        const action = target?.dataset.action;
        const type = target?.dataset.target;
        const scope = target?.dataset.scope;
        if (!action || !type) {
          return;
        }
        this.emit('context-action', {
          action: action,
          type: type,
          scope: scope
        });
      });
    });
    this.listen('tab-btn-global', 'click', () => this.switchInspectorTab('global'));
    this.listen('tab-btn-local', 'click', () => this.switchInspectorTab('individual'));
    this.listen('input-sidebar-jump', 'change', (event) => {
      const select = event.currentTarget;
      const targetId = select?.value?.trim();
      if (!targetId) {
        return;
      }
      this.jumpToSidebarSection(targetId);
      if (select) {
        select.value = '';
      }
    });
  }
  setupGoalCompositionEditor() {
    const root = this.getElementById('goal-composition-editor');
    const addButton = this.getElementById('btn-goal-add-row');
    if (!root || !addButton) {
      return;
    }
    this.goalCompositionEditor = new GoalCompositionEditor({
      root,
      addButton,
      onChanged: (goals) => {
        this.emit('goal-composition-changed', {
          goals
        });
      }
    });
  }
  setupObjectInventory() {
    const root = this.getElementById('inventory-root');
    const emptyLabel = this.getElementById('inventory-empty');
    if (!root || !emptyLabel) {
      return;
    }
    this.objectInventory = new ObjectInventory(root, emptyLabel, {
      onSelectPlayer: () => {
        this.emit('inventory-select', { target: 'player' });
      },
      onSelectExit: () => {
        this.emit('inventory-select', { target: 'exit' });
      },
      onSelectEnemy: (enemyId) => {
        this.emit('inventory-select', { target: 'enemy', enemyId });
      },
      onRenameEnemy: (enemyId, name) => {
        this.emit('inventory-enemy-rename', { enemyId, name });
      },
      onSelectWall: (wallIndex) => {
        this.emit('inventory-select', { target: 'wall', wallIndex });
      },
      onSelectObstacle: (type, obstacleIndex) => {
        this.emit('inventory-select', {
          target: type,
          obstacleIndex
        });
      }
    });
  }
  setupColorFieldButtons() {
    COLOR_INPUT_IDS.forEach((id) => {
      const input = this.getFormElementById(id);
      if (!(input instanceof HTMLInputElement) || input.type !== 'color') {
        return;
      }
      input.classList.add('native-color-input');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'color-field-btn';
      button.dataset.colorInputId = id;
      button.innerHTML = `<span class="color-field-chip"></span>
                <span class="color-field-info"><span class="color-field-name"></span><span class="color-field-code"></span></span>
                <ion-icon class="color-field-caret" name="color-palette-outline"></ion-icon>`;
      button.disabled = input.disabled;
      input.insertAdjacentElement('afterend', button);
      this.colorFieldButtons.set(id, button);
      button.addEventListener('click', () => {
        this.openColorPickerForInput(id, button);
      });
    });
  }
  openColorPickerForInput(id, anchor) {
    const input = this.getFormElementById(id);
    if (!(input instanceof HTMLInputElement) || input.type !== 'color') {
      return;
    }
    const data = getLevelManager().data;
    const options = this.collectEnvironmentColorOptions(data);
    const initialColor = normalizeHexColor(input.value, '#ffffff');
    this.colorPicker.open({
      anchor,
      title: 'Pick Color',
      initialColor,
      options,
      onSelect: (color) => {
        const previous = normalizeHexColor(input.value, color);
        input.value = color;
        this.syncColorFieldButton(id, color, options);
        if (previous !== color) {
          this.emit('settings-changed', { id });
        }
      }
    });
  }
  collectEnvironmentColorOptions(data) {
    return collectEnvironmentColorOptions(data);
  }
  syncColorFieldButton(id, color, options) {
    const button = this.colorFieldButtons.get(id);
    if (!button) {
      return;
    }
    const chip = button.querySelector('.color-field-chip');
    const labelNode = button.querySelector('.color-field-name');
    const code = button.querySelector('.color-field-code');
    const option = options.find((candidate) => candidate.color === color);
    const label = option?.displayLabel ?? 'Custom';
    const source = option?.sourceLabel ?? 'Custom';
    if (chip) {
      chip.style.backgroundColor = color;
    }
    if (labelNode) {
      labelNode.textContent = label;
    }
    if (code) {
      code.textContent = color.toUpperCase();
    }
    button.title = `Color ${label} • ${color.toUpperCase()} (${source})`;
  }
  syncColorFieldButtons(data, options = this.collectEnvironmentColorOptions(data)) {
    COLOR_INPUT_IDS.forEach((id) => {
      const input = this.getFormElementById(id);
      if (!(input instanceof HTMLInputElement) || input.type !== 'color') {
        return;
      }
      const color = normalizeHexColor(input.value, '#ffffff');
      const button = this.colorFieldButtons.get(id);
      if (button) {
        button.disabled = input.disabled;
        button.classList.toggle('is-disabled', input.disabled);
      }
      this.syncColorFieldButton(id, color, options);
    });
  }
  listen(id, event, callback) {
    const element = this.getElementById(id);
    if (element) {
      element.addEventListener(event, callback);
    }
  }
  loadSidebarPreference() {
    try {
      return localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }
  clampSidebarWidth(value) {
    const viewportMax = Math.max(SIDEBAR_MIN_WIDTH, window.innerWidth - 220);
    const max = Math.min(SIDEBAR_MAX_WIDTH, viewportMax);
    return Math.round(Math.min(max, Math.max(SIDEBAR_MIN_WIDTH, value)));
  }
  loadSidebarWidthPreference() {
    try {
      const stored = localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY);
      const parsed = stored ? Number.parseFloat(stored) : Number.NaN;
      if (Number.isFinite(parsed)) {
        return this.clampSidebarWidth(parsed);
      }
    } catch {
      // Ignore storage read failures in restricted browser contexts.
    }
    return this.clampSidebarWidth(340);
  }
  persistSidebarWidthPreference() {
    try {
      localStorage.setItem(SIDEBAR_WIDTH_STORAGE_KEY, String(this.sidebarWidth));
    } catch {
      // Ignore storage write failures in restricted browser contexts.
    }
  }
  loadSidebarSectionPreference() {
    try {
      const raw = localStorage.getItem(SIDEBAR_SECTION_STATE_STORAGE_KEY);
      if (!raw) {
        return new Set();
      }
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        return new Set();
      }
      return new Set(parsed.filter((value) => typeof value === 'string'));
    } catch {
      return new Set();
    }
  }
  persistSidebarSectionPreference() {
    try {
      localStorage.setItem(
        SIDEBAR_SECTION_STATE_STORAGE_KEY,
        JSON.stringify(Array.from(this.collapsedSidebarSections))
      );
    } catch {
      // Ignore storage write failures in restricted browser contexts.
    }
  }
  getTopLevelSidebarSections() {
    return TOP_LEVEL_PANEL_IDS.map((id) => this.getElementById(id)).filter((element) => Boolean(element));
  }
  getWorkspaceElement() {
    return this.getElementById('workbench');
  }
  getSidebarScrollElement() {
    return this.getElementById('sidebar-scroll');
  }
  getFloatingPanelLayerElement() {
    return this.getElementById('floating-panel-layer');
  }
  getPanelId(section) {
    return TOP_LEVEL_PANEL_IDS.includes(section.id) ? section.id : null;
  }
  resolvePanelDockIndex(panelId) {
    const index = TOP_LEVEL_PANEL_IDS.indexOf(panelId);
    return index >= 0 ? index : TOP_LEVEL_PANEL_IDS.length;
  }
  loadPanelLayoutPreference() {
    try {
      const raw = localStorage.getItem(PANEL_LAYOUT_STORAGE_KEY);
      if (!raw) {
        return new Map();
      }
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') {
        return new Map();
      }
      const layout = new Map();
      Object.entries(parsed).forEach(([id, state]) => {
        if (!state || typeof state !== 'object') {
          return;
        }
        const x = Number(state.x);
        const y = Number(state.y);
        const z = Number(state.z);
        const width = Number(state.width);
        const height = Number(state.height);
        const dockedHeight = Number(state.dockedHeight);
        const dockIndex = Number(state.dockIndex);
        const mode = state.mode === 'floating' || state.mode === 'docked' ? state.mode : 'docked';
        if (
          !Number.isFinite(x) ||
          !Number.isFinite(y) ||
          !Number.isFinite(z) ||
          !Number.isFinite(width) ||
          !Number.isFinite(height)
        ) {
          return;
        }
        layout.set(id, {
          mode,
          dockIndex: Number.isFinite(dockIndex)
            ? Math.max(0, Math.round(dockIndex))
            : this.resolvePanelDockIndex(id),
          x: Math.round(x),
          y: Math.round(y),
          z: Math.round(z),
          width: Math.round(width),
          height: Math.round(height),
          dockedHeight:
            Number.isFinite(dockedHeight) && dockedHeight >= PANEL_DOCKED_MIN_HEIGHT
              ? Math.round(dockedHeight)
              : null
        });
      });
      return layout;
    } catch {
      return new Map();
    }
  }
  resolveInitialPanelZCounter() {
    let highest = 100;
    this.panelLayout.forEach((state) => {
      highest = Math.max(highest, state.z);
    });
    return highest + 1;
  }
  persistPanelLayoutPreference() {
    const payload = {};
    TOP_LEVEL_PANEL_IDS.forEach((panelId) => {
      const state = this.panelLayout.get(panelId);
      if (!state) {
        return;
      }
      payload[panelId] = state;
    });
    try {
      localStorage.setItem(PANEL_LAYOUT_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage write failures in restricted browser contexts.
    }
  }
  resolveDefaultPanelLayout(panelId, workspace) {
    const dockIndex = this.resolvePanelDockIndex(panelId);
    const sidebarX = Math.max(PANEL_MARGIN, workspace.clientWidth - this.sidebarWidth - 24);
    const fallbackHeight = panelId === 'game-settings-section' ? 340 : panelId === 'inspector' ? 420 : 280;
    return {
      mode: 'docked',
      dockIndex,
      x: sidebarX,
      y: PANEL_MARGIN + dockIndex * 48,
      z: this.panelZCounter++,
      width: 360,
      height: fallbackHeight,
      dockedHeight: null
    };
  }
  ensurePanelLayoutState(panelId, workspace) {
    const current = this.panelLayout.get(panelId);
    if (current) {
      return current;
    }
    const next = this.resolveDefaultPanelLayout(panelId, workspace);
    this.panelLayout.set(panelId, next);
    return next;
  }
  clampFloatingSize(width, height, workspace) {
    const maxWidth = Math.max(PANEL_MIN_WIDTH, workspace.clientWidth - PANEL_MARGIN * 2);
    const maxHeight = Math.max(PANEL_MIN_HEIGHT, workspace.clientHeight - PANEL_MARGIN * 2);
    return {
      width: Math.round(Math.min(maxWidth, Math.max(PANEL_MIN_WIDTH, width))),
      height: Math.round(Math.min(maxHeight, Math.max(PANEL_MIN_HEIGHT, height)))
    };
  }
  clampPanelPosition(x, y, width, height, workspace) {
    const maxX = Math.max(PANEL_MARGIN, workspace.clientWidth - width - PANEL_MARGIN);
    const maxY = Math.max(PANEL_MARGIN, workspace.clientHeight - height - PANEL_MARGIN);
    return {
      x: Math.round(Math.min(maxX, Math.max(PANEL_MARGIN, x))),
      y: Math.round(Math.min(maxY, Math.max(PANEL_MARGIN, y)))
    };
  }
  resolveCollapsedPanelHeight(section) {
    const title = section.querySelector(':scope > .section-title');
    const titleHeight = title instanceof HTMLElement ? title.offsetHeight : 0;
    return Math.max(PANEL_COLLAPSED_MIN_HEIGHT, Math.round(titleHeight + 14));
  }
  applyFloatingGeometry(section, state, workspace) {
    const size = this.clampFloatingSize(state.width, state.height, workspace);
    state.width = size.width;
    const isCollapsed = section.classList.contains('is-collapsed');
    if (!isCollapsed) {
      state.height = size.height;
    }
    const appliedHeight = isCollapsed ? this.resolveCollapsedPanelHeight(section) : state.height;
    const position = this.clampPanelPosition(state.x, state.y, state.width, appliedHeight, workspace);
    state.x = position.x;
    state.y = position.y;
    section.style.left = `${state.x}px`;
    section.style.top = `${state.y}px`;
    section.style.width = `${state.width}px`;
    section.style.height = `${appliedHeight}px`;
    section.style.zIndex = String(state.z);
  }
  applyDockedGeometry(section, state) {
    if (state.dockedHeight !== null) {
      section.style.height = `${state.dockedHeight}px`;
      section.style.overflow = 'auto';
    } else {
      section.style.height = '';
      section.style.overflow = '';
    }
    section.style.left = '';
    section.style.top = '';
    section.style.width = '';
    section.style.zIndex = '';
  }
  clampFloatingPanelsToBounds() {
    const workspace = this.getWorkspaceElement();
    if (!workspace || window.innerWidth <= MOBILE_SIDEBAR_BREAKPOINT) {
      return;
    }
    this.getTopLevelSidebarSections().forEach((section) => {
      const panelId = this.getPanelId(section);
      if (!panelId) {
        return;
      }
      const state = this.panelLayout.get(panelId);
      if (!state || state.mode !== 'floating') {
        return;
      }
      this.applyFloatingGeometry(section, state, workspace);
    });
    this.persistPanelLayoutPreference();
  }
  applyPanelLayout() {
    const workspace = this.getWorkspaceElement();
    const sidebarScroll = this.getSidebarScrollElement();
    const floatingLayer = this.getFloatingPanelLayerElement();
    if (!workspace || !sidebarScroll || !floatingLayer) {
      return;
    }
    const forceDocked = window.innerWidth <= MOBILE_SIDEBAR_BREAKPOINT;
    const sections = this.getTopLevelSidebarSections();
    sections
      .slice()
      .sort((left, right) => {
        const leftId = this.getPanelId(left);
        const rightId = this.getPanelId(right);
        const leftState = leftId ? this.ensurePanelLayoutState(leftId, workspace) : null;
        const rightState = rightId ? this.ensurePanelLayoutState(rightId, workspace) : null;
        return (leftState?.dockIndex ?? 0) - (rightState?.dockIndex ?? 0);
      })
      .forEach((section) => {
        const panelId = this.getPanelId(section);
        if (!panelId) {
          return;
        }
        const state = this.ensurePanelLayoutState(panelId, workspace);
        const shouldDock = forceDocked || state.mode === 'docked';
        if (!shouldDock) {
          return;
        }
        sidebarScroll.append(section);
        section.classList.remove(
          'panel-floating',
          'workspace-panel',
          'panel-active',
          'panel-dragging',
          'panel-resizing'
        );
        section.classList.add('panel-docked');
        this.applyDockedGeometry(section, state);
      });
    if (!forceDocked) {
      sections.forEach((section) => {
        const panelId = this.getPanelId(section);
        if (!panelId) {
          return;
        }
        const state = this.ensurePanelLayoutState(panelId, workspace);
        if (state.mode !== 'floating') {
          return;
        }
        floatingLayer.append(section);
        section.classList.remove('panel-docked');
        section.classList.add('panel-floating', 'workspace-panel');
        this.applyFloatingGeometry(section, state, workspace);
      });
    } else {
      sections.forEach((section) => {
        section.classList.remove(
          'panel-floating',
          'workspace-panel',
          'panel-active',
          'panel-dragging',
          'panel-resizing'
        );
        section.classList.add('panel-docked');
      });
    }
    this.persistPanelLayoutPreference();
  }
  bringPanelToFront(section) {
    if (window.innerWidth <= MOBILE_SIDEBAR_BREAKPOINT) {
      return;
    }
    const panelId = this.getPanelId(section);
    if (!panelId) {
      return;
    }
    const state = this.panelLayout.get(panelId);
    if (!state || state.mode !== 'floating') {
      return;
    }
    this.getTopLevelSidebarSections().forEach((panel) => {
      panel.classList.remove('panel-active');
    });
    section.classList.add('panel-active');
    state.z = this.panelZCounter++;
    section.style.zIndex = String(state.z);
  }
  resetPanelLayout(panelId) {
    const workspace = this.getWorkspaceElement();
    if (!workspace) {
      return;
    }
    this.panelLayout.set(panelId, this.resolveDefaultPanelLayout(panelId, workspace));
    this.applyPanelLayout();
  }
  resetAllPanelLayouts() {
    const workspace = this.getWorkspaceElement();
    if (!workspace) {
      return;
    }
    this.panelLayout.clear();
    TOP_LEVEL_PANEL_IDS.forEach((panelId) => {
      this.panelLayout.set(panelId, this.resolveDefaultPanelLayout(panelId, workspace));
    });
    this.panelZCounter = this.resolveInitialPanelZCounter();
    this.applyPanelLayout();
  }
  toggleSidebarSection(section, key, title) {
    const isCollapsed = !section.classList.contains('is-collapsed');
    section.classList.toggle('is-collapsed', isCollapsed);
    title.setAttribute('aria-expanded', String(!isCollapsed));
    if (isCollapsed) {
      this.collapsedSidebarSections.add(key);
    } else {
      this.collapsedSidebarSections.delete(key);
    }
    this.persistSidebarSectionPreference();
    this.applyPanelLayout();
  }
  setupCollapsibleSections() {
    const sections = this.getTopLevelSidebarSections();
    sections.forEach((section) => {
      const title = section.querySelector(':scope > .section-title');
      if (!title) {
        return;
      }
      const key = section.id;
      section.dataset.sectionKey = key;
      section.classList.add('is-collapsible');
      const collapsed = this.collapsedSidebarSections.has(key);
      section.classList.toggle('is-collapsed', collapsed);
      title.classList.add('section-title-collapsible');
      title.tabIndex = 0;
      title.setAttribute('role', 'button');
      title.setAttribute('aria-expanded', String(!collapsed));
      const activate = () => {
        this.toggleSidebarSection(section, key, title);
      };
      title.addEventListener('click', activate);
      title.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') {
          return;
        }
        event.preventDefault();
        activate();
      });
    });
  }
  setupPanelChrome() {
    this.getTopLevelSidebarSections().forEach((section) => {
      const panelId = this.getPanelId(section);
      if (!panelId) {
        return;
      }
      section.addEventListener('pointerdown', () => {
        this.bringPanelToFront(section);
      });
      const title = section.querySelector(':scope > .section-title.section-title-collapsible');
      if (title) {
        if (!title.querySelector('.section-drag-handle')) {
          const handle = document.createElement('button');
          handle.type = 'button';
          handle.className = 'section-drag-handle';
          handle.textContent = '::';
          handle.title = 'Drag to undock/move panel';
          handle.setAttribute('aria-label', 'Drag panel');
          handle.addEventListener('click', (event) => {
            event.stopPropagation();
          });
          handle.addEventListener('pointerdown', (event) => {
            event.stopPropagation();
            this.beginPanelDrag(event, section);
          });
          title.append(handle);
        }
        if (!title.querySelector('.section-reset-btn')) {
          const reset = document.createElement('button');
          reset.type = 'button';
          reset.className = 'section-reset-btn';
          reset.textContent = '↺';
          reset.title = 'Reset panel to sidebar';
          reset.setAttribute('aria-label', 'Reset panel to sidebar');
          reset.addEventListener('click', (event) => {
            event.stopPropagation();
            this.resetPanelLayout(panelId);
          });
          title.append(reset);
        }
      }
      if (!section.querySelector(':scope > .section-resize-handle')) {
        const resizeHandle = document.createElement('div');
        resizeHandle.className = 'section-resize-handle';
        resizeHandle.setAttribute('aria-hidden', 'true');
        resizeHandle.addEventListener('pointerdown', (event) => {
          event.stopPropagation();
          this.beginPanelResize(event, section);
        });
        section.append(resizeHandle);
      }
    });
  }
  beginPanelDrag(event, section) {
    if (window.innerWidth <= MOBILE_SIDEBAR_BREAKPOINT || event.button !== 0) {
      return;
    }
    const panelId = this.getPanelId(section);
    if (!panelId) {
      return;
    }
    const workspace = this.getWorkspaceElement();
    if (!workspace) {
      return;
    }
    event.preventDefault();
    const pointerId = event.pointerId;
    const pointerTarget = event.currentTarget;
    if (pointerTarget instanceof HTMLElement) {
      pointerTarget.setPointerCapture(pointerId);
    }
    let state = this.ensurePanelLayoutState(panelId, workspace);
    if (state.mode === 'docked') {
      const panelBounds = section.getBoundingClientRect();
      const workspaceBounds = workspace.getBoundingClientRect();
      state.mode = 'floating';
      state.width = Math.round(panelBounds.width);
      state.height = Math.round(panelBounds.height);
      state.x = Math.round(panelBounds.left - workspaceBounds.left);
      state.y = Math.round(panelBounds.top - workspaceBounds.top);
      state.z = this.panelZCounter++;
      this.panelLayout.set(panelId, state);
      this.applyPanelLayout();
    }
    this.bringPanelToFront(section);
    const startX = event.clientX;
    const startY = event.clientY;
    state = this.ensurePanelLayoutState(panelId, workspace);
    const startLayoutX = state.x;
    const startLayoutY = state.y;
    section.classList.add('panel-dragging');
    const onMove = (moveEvent) => {
      if (moveEvent.pointerId !== pointerId) {
        return;
      }
      const current = this.panelLayout.get(panelId);
      if (!current || current.mode !== 'floating') {
        return;
      }
      const deltaX = moveEvent.clientX - startX;
      const deltaY = moveEvent.clientY - startY;
      const clamped = this.clampPanelPosition(
        startLayoutX + deltaX,
        startLayoutY + deltaY,
        current.width,
        current.height,
        workspace
      );
      current.x = clamped.x;
      current.y = clamped.y;
      this.applyFloatingGeometry(section, current, workspace);
    };
    const finish = (finishEvent) => {
      if (finishEvent.pointerId !== pointerId) {
        return;
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      if (pointerTarget instanceof HTMLElement && pointerTarget.hasPointerCapture(pointerId)) {
        pointerTarget.releasePointerCapture(pointerId);
      }
      section.classList.remove('panel-dragging');
      this.persistPanelLayoutPreference();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  }
  beginPanelResize(event, section) {
    if (window.innerWidth <= MOBILE_SIDEBAR_BREAKPOINT || event.button !== 0) {
      return;
    }
    const panelId = this.getPanelId(section);
    const workspace = this.getWorkspaceElement();
    if (!panelId || !workspace) {
      return;
    }
    const initialState = this.ensurePanelLayoutState(panelId, workspace);
    event.preventDefault();
    const pointerId = event.pointerId;
    const pointerTarget = event.currentTarget;
    if (pointerTarget instanceof HTMLElement) {
      pointerTarget.setPointerCapture(pointerId);
    }
    if (initialState.mode === 'floating') {
      this.bringPanelToFront(section);
    }
    const startX = event.clientX;
    const startY = event.clientY;
    const startWidth =
      initialState.mode === 'floating' && Number.isFinite(initialState.width)
        ? initialState.width
        : section.offsetWidth;
    const startHeight =
      initialState.mode === 'floating'
        ? Number.isFinite(initialState.height)
          ? initialState.height
          : section.offsetHeight
        : (initialState.dockedHeight ?? section.offsetHeight);
    section.classList.add('panel-resizing');
    const onMove = (moveEvent) => {
      if (moveEvent.pointerId !== pointerId) {
        return;
      }
      const state = this.ensurePanelLayoutState(panelId, workspace);
      if (state.mode === 'docked') {
        const sidebarScroll = this.getSidebarScrollElement();
        const maxDockHeight = Math.max(
          PANEL_DOCKED_MIN_HEIGHT,
          (sidebarScroll?.clientHeight ?? window.innerHeight) - 80
        );
        const nextHeight = Math.round(
          Math.min(
            maxDockHeight,
            Math.max(PANEL_DOCKED_MIN_HEIGHT, startHeight + (moveEvent.clientY - startY))
          )
        );
        state.dockedHeight = nextHeight;
        section.style.height = `${nextHeight}px`;
        section.style.overflow = 'auto';
        return;
      }
      const sized = this.clampFloatingSize(
        startWidth + (moveEvent.clientX - startX),
        startHeight + (moveEvent.clientY - startY),
        workspace
      );
      state.width = sized.width;
      state.height = sized.height;
      const clamped = this.clampPanelPosition(state.x, state.y, state.width, state.height, workspace);
      state.x = clamped.x;
      state.y = clamped.y;
      this.applyFloatingGeometry(section, state, workspace);
    };
    const finish = (finishEvent) => {
      if (finishEvent.pointerId !== pointerId) {
        return;
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      if (pointerTarget instanceof HTMLElement && pointerTarget.hasPointerCapture(pointerId)) {
        pointerTarget.releasePointerCapture(pointerId);
      }
      section.classList.remove('panel-resizing');
      this.persistPanelLayoutPreference();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  }
  jumpToSidebarSection(targetId) {
    const target = this.getElementById(targetId);
    if (!target) {
      return;
    }
    const topSection = target.closest('.sidebar-section[data-section-key]');
    if (topSection?.classList.contains('is-collapsed')) {
      const key = topSection.dataset.sectionKey;
      const title = topSection.querySelector(':scope > .section-title');
      if (key && title) {
        this.toggleSidebarSection(topSection, key, title);
      }
    }
    if (topSection) {
      this.bringPanelToFront(topSection);
      topSection.classList.add('panel-focus-pulse');
      window.setTimeout(() => {
        topSection.classList.remove('panel-focus-pulse');
      }, 520);
    }
    target.scrollIntoView({
      behavior: 'smooth',
      block: 'nearest'
    });
  }
  beginSidebarResize(event) {
    if (window.innerWidth <= MOBILE_SIDEBAR_BREAKPOINT || event.button !== 0) {
      return;
    }
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = this.sidebarWidth;
    document.body.classList.add('sidebar-resizing');
    const onMove = (moveEvent) => {
      const widthDelta = startX - moveEvent.clientX;
      this.sidebarWidth = this.clampSidebarWidth(startWidth + widthDelta);
      this.applySidebarState();
      this.clampFloatingPanelsToBounds();
    };
    const finish = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      document.body.classList.remove('sidebar-resizing');
      this.persistSidebarWidthPreference();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  }
  loadThemePreference() {
    try {
      const stored = localStorage.getItem(THEME_STORAGE_KEY);
      if (stored === 'light' || stored === 'dark') {
        return stored;
      }
    } catch {
      // Ignore storage read failures in restricted browser contexts.
    }
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  }
  persistThemePreference() {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, this.theme);
    } catch {
      // Ignore storage write failures in restricted browser contexts.
    }
  }
  applyThemeState() {
    const isLight = this.theme === 'light';
    document.body.classList.toggle('light-theme', isLight);
    document.body.dataset.theme = this.theme;
    const toggle = this.getElementById('btn-theme-toggle');
    if (!toggle) {
      return;
    }
    toggle.setAttribute('aria-pressed', String(isLight));
    toggle.setAttribute('title', isLight ? 'Switch to dark theme' : 'Switch to light theme');
    toggle.innerHTML = isLight
      ? '<ion-icon name="moon-outline"></ion-icon> Dark'
      : '<ion-icon name="sunny-outline"></ion-icon> Light';
  }
  toggleTheme() {
    this.theme = this.theme === 'light' ? 'dark' : 'light';
    this.persistThemePreference();
    this.applyThemeState();
    this.emit('theme-changed', { theme: this.theme });
  }
  persistSidebarPreference() {
    try {
      localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, this.isSidebarCollapsed ? '1' : '0');
    } catch {
      // Ignore storage write failures in restricted browser contexts.
    }
  }
  applySidebarState() {
    document.body.classList.toggle('sidebar-collapsed', this.isSidebarCollapsed);
    document.documentElement.style.setProperty('--sidebar-width', `${this.sidebarWidth}px`);
    const toggle = this.getElementById('btn-sidebar-edge-toggle');
    if (!toggle) {
      return;
    }
    toggle.setAttribute('aria-pressed', String(this.isSidebarCollapsed));
    toggle.setAttribute('title', this.isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar');
    toggle.innerHTML = this.isSidebarCollapsed
      ? '<ion-icon name="chevron-back-outline"></ion-icon>'
      : '<ion-icon name="chevron-forward-outline"></ion-icon>';
    this.applyPanelLayout();
  }
  toggleSidebar() {
    this.isSidebarCollapsed = !this.isSidebarCollapsed;
    this.persistSidebarPreference();
    this.applySidebarState();
  }
  emit(name: keyof UIEventMap, detail?: UIEventMap[keyof UIEventMap]): void {
    const callbacks = this.listeners.get(name);
    if (!callbacks) {
      return;
    }
    callbacks.forEach((callback) => {
      callback(detail);
    });
  }
  on<K extends keyof UIEventMap>(name: K, callback: EventCallback<UIEventMap[K]>): void {
    const callbacks = this.listeners.get(name) ?? new Set();
    callbacks.add(callback);
    this.listeners.set(name, callbacks);
  }
  off<K extends keyof UIEventMap>(name: K, callback: EventCallback<UIEventMap[K]>): void {
    this.listeners.get(name)?.delete(callback);
  }
  setActiveTool(element) {
    this.toolButtons.forEach((button) => button.classList.remove('active'));
    if (!element) {
      this.objectInventory?.sync(getLevelManager().data, getSelectedObject());
      return;
    }
    element.classList.add('active');
    const tool = element.dataset.tool;
    if (tool && tool !== 'select') {
      setSelectedObject(null);
      this.updateContextPanel(tool);
    } else if (tool === 'select') {
      this.updateContextPanel('select');
    }
    this.objectInventory?.sync(getLevelManager().data, getSelectedObject());
  }
  updateContextPanel(context) {
    // Reset all context-specific sub-panels first
    CONTEXT_PANEL_IDS.forEach((id) => {
      this.setVisible(id, false);
    });

    const tabBar = this.getElementById('inspector-tab-bar');
    const localTabButton = this.getElementById('tab-btn-local');
    const selected = getSelectedObject();
    const hasSelection = Boolean(selected);
    const isObjectTool = SELECTABLE_OBJECT_CONTEXTS.has(context);
    const hasIndividualOverrides = hasIndividualOverridesPanel(selected);

    // 1. Manage tab bar visibility
    // Tabs should be visible if an object is selected OR a tool like 'enemy'/'wall' is active
    const tabsShouldBeVisible =
      hasSelection || (isObjectTool && context !== 'select' && context !== 'eraser');
    if (tabBar) {
      tabBar.classList.toggle('is-visible', tabsShouldBeVisible);
    }

    // 2. Enable/Disable Individual tab button
    if (localTabButton) {
      // We can only show individual overrides if something is actually selected
      localTabButton.disabled = !hasSelection;
      localTabButton.classList.toggle('tab-btn-disabled', !hasSelection);
    }

    // 3. Resolve which panel inside the "Individual" tab should be shown
    if (hasSelection) {
      if (hasIndividualOverrides) {
        const panelId =
          selected.type === 'enemy' ? PANEL_BY_SELECTION_TYPE.enemy : PANEL_BY_SELECTION_TYPE.obstacle;
        if (panelId) {
          this.setVisible(panelId, true);
        }
      } else {
        this.setVisible('ctx-individual-empty', true);
      }
    } else if (isObjectTool) {
      this.setVisible('inspector-hint', true);
    }

    // 4. Determine which tab should be shown to the user
    let resolvedTab = this.activeInspectorTab;
    if (!hasSelection || (resolvedTab === 'individual' && !hasSelection)) {
      resolvedTab = 'global';
    }

    // 5. Apply the resolved state
    this.updateInspectorContextLabel(context, selected);
    this.switchInspectorTab(resolvedTab);
    this.updateGlobalDefaultsVisibility(context, selected);
    this.syncUI(getLevelManager().data);
  }
  updateInspectorContextLabel(context, selected) {
    const label = this.getElementById('inspector-context-label');
    if (!label) {
      return;
    }
    if (selected) {
      if (selected.type === 'enemy') {
        const enemyName = selected.obj.name?.trim();
        label.textContent = `Context: ${enemyName && enemyName.length > 0 ? enemyName : `Enemy ${selected.index + 1}`}`;
        return;
      }
      if (selected.type === 'player') {
        label.textContent = 'Context: Player';
        return;
      }
      if (selected.type === 'exit') {
        label.textContent = 'Context: Exit';
        return;
      }
      const obstacleLabel =
        selected.obstacleType === 'wall'
          ? `Wall ${selected.index + 1}`
          : selected.obstacleType === 'spike'
            ? `Spike ${selected.index + 1}`
            : `Bomb ${selected.index + 1}`;
      label.textContent = `Context: ${obstacleLabel}`;
      return;
    }
    switch (context) {
      case 'enemy':
        label.textContent = 'Context: Enemy Defaults';
        break;
      case 'player':
        label.textContent = 'Context: Player Defaults';
        break;
      case 'exit':
        label.textContent = 'Context: Exit Defaults';
        break;
      case 'wall':
        label.textContent = 'Context: Wall Defaults';
        break;
      case 'spike':
        label.textContent = 'Context: Spike Defaults';
        break;
      case 'bomb':
        label.textContent = 'Context: Bomb Defaults';
        break;
      default:
        label.textContent = 'Context: none';
        break;
    }
  }
  resolveGlobalInspectorScope(context, selected) {
    if (selected) {
      if (selected.type === 'enemy') {
        return 'enemy';
      }
      if (selected.type === 'player') {
        return 'player';
      }
      if (selected.type === 'exit') {
        return 'exit';
      }
      if (selected.type === 'obstacle') {
        return selected.obstacleType;
      }
    }

    // Context is the tool ID
    if (SELECTABLE_OBJECT_CONTEXTS.has(context)) {
      if (context === 'select') {
        return null;
      }
      return context;
    }

    return null;
  }
  setVisible(id, visible) {
    const element = this.getElementById(id);
    if (!element) {
      return;
    }
    element.classList.toggle('panel-hidden', !visible);
  }
  updateGlobalDefaultsVisibility(context, selected) {
    const scope = this.resolveGlobalInspectorScope(context, selected);
    Object.values(GLOBAL_SCOPE_PANEL_IDS).forEach((panelId) => {
      this.setVisible(panelId, false);
    });
    if (scope && GLOBAL_SCOPE_PANEL_IDS[scope]) {
      this.setVisible(GLOBAL_SCOPE_PANEL_IDS[scope], true);
    } else {
      this.setVisible(GLOBAL_SCOPE_PANEL_IDS.empty, true);
    }
  }
  switchInspectorTab(tab) {
    if (tab === 'individual') {
      const localTabButton = this.getElementById('tab-btn-local');
      if (localTabButton?.disabled) {
        tab = 'global';
      }
    }
    this.activeInspectorTab = tab;
    this.inspectorTabButtons.forEach((button) => button.classList.remove('active'));
    this.inspectorTabPanes.forEach((pane) => pane.classList.remove('active'));
    if (tab === 'global') {
      this.getElementById('tab-btn-global')?.classList.add('active');
      this.getElementById('pane-global')?.classList.add('active');
    } else {
      this.getElementById('tab-btn-local')?.classList.add('active');
      this.getElementById('pane-individual')?.classList.add('active');
    }
  }
  setMode(mode) {
    const btnPlay = this.getElementById('btn-play');
    const btnEdit = this.getElementById('btn-edit');
    const sidebar = this.getElementById('sidebar');
    if (mode === 'PLAY') {
      if (btnPlay) {
        btnPlay.style.display = 'none';
      }
      if (btnEdit) {
        btnEdit.style.display = 'flex';
      }
      if (sidebar) {
        sidebar.style.opacity = '0.5';
        sidebar.style.pointerEvents = 'none';
      }
    } else {
      if (btnEdit) {
        btnEdit.style.display = 'none';
      }
      if (btnPlay) {
        btnPlay.style.display = 'flex';
      }
      if (sidebar) {
        sidebar.style.opacity = '1';
        sidebar.style.pointerEvents = 'auto';
      }
    }
    this.emit('mode-changed', mode);
  }
  syncUI(data) {
    const setValue = (id, value) => {
      const element = this.getFormElementById(id);
      if (!element) {
        return;
      }
      this.setFormElementValue(element, value);
    };

    const cellSize = Math.max(1, data.cellSize);
    const settings = data.settings;
    const selectedObject = getSelectedObject();
    const selectedEnemy = selectedObject?.type === 'enemy' ? selectedObject.obj : null;
    const selectedObstacle = selectedObject?.type === 'obstacle' ? selectedObject : null;

    // 1. Sync World & Global Settings
    setValue('input-tiles-w', Math.floor(data.width / cellSize));
    setValue('input-tiles-h', Math.floor(data.height / cellSize));
    setValue('input-size-w-px', data.width);
    setValue('input-size-h-px', data.height);
    setValue('input-cell-size', data.cellSize);

    UI_GLOBAL_SETTING_BINDINGS.forEach(([id, key]) => {
      setValue(id, settings[key]);
    });

    const toPixels = (tiles) => Math.max(1, Math.round(tiles * cellSize));
    setValue('input-player-w-px', toPixels(settings.playerWidthScale));
    setValue('input-player-h-px', toPixels(settings.playerHeightScale));
    setValue('input-global-enemy-w-px', toPixels(settings.enemyWidthScale));
    setValue('input-global-enemy-h-px', toPixels(settings.enemyHeightScale));
    setValue('input-wall-w-px', toPixels(settings.wallWidthScale));
    setValue('input-wall-h-px', toPixels(settings.wallHeightScale));
    setValue('input-spike-w-px', toPixels(settings.spikeWidthScale));
    setValue('input-spike-h-px', toPixels(settings.spikeHeightScale));
    setValue('input-exit-w-px', toPixels(settings.exitWidthScale));
    setValue('input-exit-h-px', toPixels(settings.exitHeightScale));

    this.syncGoalTeamPresentation(settings);
    this.syncPaintDecayInputState();

    // 2. Sync Instance Overrides (Individual Tab)
    const syncOverride = (id, localValue, globalValue) => {
      const element = this.getFormElementById(id);
      if (!element) {
        return;
      }
      const overridden = localValue !== undefined;
      this.setFormElementValue(element, localValue ?? globalValue);
      element.classList.toggle('overridden', overridden);
    };

    UI_LOCAL_ENEMY_OVERRIDE_BINDINGS.forEach(([id, key]) => {
      const localValue = selectedEnemy ? selectedEnemy[key] : undefined;
      syncOverride(id, localValue, settings[key]);
    });

    syncOverride(
      'input-local-enemy-w-px',
      selectedEnemy?.enemyWidthScale !== undefined ? toPixels(selectedEnemy.enemyWidthScale) : undefined,
      toPixels(settings.enemyWidthScale)
    );
    syncOverride(
      'input-local-enemy-h-px',
      selectedEnemy?.enemyHeightScale !== undefined ? toPixels(selectedEnemy.enemyHeightScale) : undefined,
      toPixels(settings.enemyHeightScale)
    );

    UI_LOCAL_OBSTACLE_OVERRIDE_BINDINGS.forEach(([id, key]) => {
      const element = this.getFormElementById(id);
      if (!element) {
        return;
      }
      if (!selectedObstacle) {
        element.classList.remove('overridden');
        return;
      }
      const localValue = selectedObstacle.obstacleType === 'wall' ? undefined : selectedObstacle.obj[key];
      const globalValue = resolveObstacleOverrideBaseline(key, selectedObstacle.obstacleType, settings);
      if (globalValue === undefined) {
        element.classList.remove('overridden');
        return;
      }
      syncOverride(id, localValue, globalValue);
    });

    this.syncObstacleInspectorState(selectedObstacle);
    const colorOptions = this.collectEnvironmentColorOptions(data);
    this.syncColorFieldButtons(data, colorOptions);
    this.goalCompositionEditor?.setColorOptions(colorOptions);
    this.goalCompositionEditor?.setGoals(settings.goalComposition);
    this.objectInventory?.sync(data, selectedObject);
  }
  syncObstacleInspectorState(selectedObstacle) {
    const obstacleKind = this.getElementById('inspector-obstacle-kind');
    if (obstacleKind) {
      obstacleKind.textContent = selectedObstacle ? selectedObstacle.obstacleType.toUpperCase() : 'OBSTACLE';
    }
    const helpCopy = this.getElementById('obstacle-instance-help');
    const bombFields = this.getElementById('ctx-obstacle-bomb-fields');
    const colorInput = this.getFormElementById('input-local-obstacle-color');
    const isBomb = selectedObstacle?.obstacleType === 'bomb';
    const isWall = selectedObstacle?.obstacleType === 'wall';
    if (bombFields) {
      bombFields.style.display = isBomb ? 'block' : 'none';
    }
    if (colorInput instanceof HTMLInputElement) {
      colorInput.disabled = !selectedObstacle || isWall;
      colorInput.classList.toggle('input-disabled', colorInput.disabled);
    }
    if (helpCopy) {
      if (!selectedObstacle) {
        helpCopy.textContent = 'Select an obstacle to edit individual overrides.';
      } else if (isBomb) {
        helpCopy.textContent = 'Only fields shown as overridden are stored on this bomb instance.';
      } else if (isWall) {
        helpCopy.textContent = 'Wall color is fixed by texture. Bomb-only controls are unavailable.';
      } else {
        helpCopy.textContent = 'Spike instances support local color override only.';
      }
    }
    const bombFadeMode = this.getFormElementById('input-local-bomb-fade-mode');
    const bombDecayToggle = this.getFormElementById('input-local-bomb-paint-decay');
    const bombDuration = this.getFormElementById('input-local-bomb-paint-duration');
    if (
      bombFadeMode instanceof HTMLSelectElement &&
      bombDecayToggle instanceof HTMLInputElement &&
      bombDuration instanceof HTMLInputElement
    ) {
      const modeUsesBombSettings = bombFadeMode.value === 'bomb';
      const enabled = isBomb && modeUsesBombSettings && bombDecayToggle.checked;
      bombDuration.disabled = !enabled;
      bombDuration.classList.toggle('input-disabled', !enabled);
    }
  }
  syncGoalTeamPresentation(_settings) {
    const coverageLabel = this.getElementById('coverage-label');
    if (coverageLabel) {
      coverageLabel.innerText = 'Coverage Mix';
    }
    const targetLabel = this.getElementById('target-label');
    if (targetLabel) {
      targetLabel.innerText = 'Goal Mix';
    }
  }
  syncPaintDecayInputState() {
    const setDurationState = (toggleId, durationId) => {
      const toggle = this.getFormElementById(toggleId);
      const duration = this.getFormElementById(durationId);
      if (!(toggle instanceof HTMLInputElement) || toggle.type !== 'checkbox') {
        return;
      }
      if (!(duration instanceof HTMLInputElement)) {
        return;
      }
      const disabled = !toggle.checked;
      duration.disabled = disabled;
      duration.classList.toggle('input-disabled', disabled);
    };
    setDurationState('input-player-paint-decay', 'input-player-paint-duration');
    setDurationState('input-enemy-trail-decay', 'input-enemy-trail-duration');
    setDurationState('input-bomb-paint-decay-default', 'input-bomb-paint-duration-default');
    const bombFadeMode = this.getFormElementById('input-bomb-fade-mode-default');
    const bombDecayToggle = this.getFormElementById('input-bomb-paint-decay-default');
    const bombDuration = this.getFormElementById('input-bomb-paint-duration-default');
    if (
      bombFadeMode instanceof HTMLSelectElement &&
      bombDecayToggle instanceof HTMLInputElement &&
      bombDuration instanceof HTMLInputElement
    ) {
      const modeUsesBombSettings = bombFadeMode.value === 'bomb';
      const enabled = modeUsesBombSettings && bombDecayToggle.checked;
      bombDuration.disabled = !enabled;
      bombDuration.classList.toggle('input-disabled', !enabled);
    }
  }
  updateHUD(coverageEntries, goalEntries, isWin) {
    const coverageDisplay = this.getElementById('coverage-display');
    const targetDisplay = this.getElementById('target-display');
    if (coverageDisplay) {
      this.renderHudEntries(coverageDisplay, coverageEntries, false);
    }
    if (targetDisplay) {
      this.renderHudEntries(targetDisplay, goalEntries, true);
      targetDisplay.style.color = isWin ? 'var(--success)' : '';
    }
  }
  renderHudEntries(container, entries, includeRequired) {
    if (!entries.length) {
      container.innerHTML = '<span class="hud-empty">No Goals</span>';
      return;
    }
    container.innerHTML = '';
    entries.forEach((entry) => {
      const item = document.createElement('span');
      item.className = 'hud-item';
      const swatch = document.createElement('span');
      swatch.className = 'hud-swatch';
      swatch.style.backgroundColor = entry.color;
      const text = document.createElement('span');
      if (includeRequired && entry.requiredPercent !== null) {
        text.textContent = `${entry.currentPercent}%/${entry.requiredPercent}%`;
      } else {
        text.textContent = `${entry.currentPercent}%`;
      }
      text.className = includeRequired && entry.met ? 'hud-goal-met' : 'hud-goal-progress';
      item.append(swatch, text);
      container.append(item);
    });
  }
  updateLevelDisplay(levelName, current, total) {
    const levelDisplay = this.getElementById('level-display');
    if (!levelDisplay) {
      return;
    }
    const value = `${current}/${total} ${levelName}`;
    if (levelDisplay.innerText !== value) {
      levelDisplay.innerText = value;
    }
  }
}
//# sourceMappingURL=UIManager.js.map
