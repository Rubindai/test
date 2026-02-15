import { ColorPickerPopover } from './ColorPickerPopover.js';

import type { EnvironmentColorOption } from './EnvironmentColorRegistry.js';
import type { GoalRequirement, HexColor } from '../../types/domain.js';

interface GoalRowRefs {
  row: HTMLDivElement;
  colorButton: HTMLButtonElement;
  hexInput: HTMLInputElement;
  percentInput: HTMLInputElement;
  colorChip: HTMLSpanElement;
  sourceLabel: HTMLSpanElement;
  colorValue: HTMLSpanElement;
}

export interface GoalCompositionEditorParams {
  root: HTMLElement;
  addButton: HTMLButtonElement;
  onChanged: (goals: GoalRequirement[]) => void;
}

const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.round(Math.min(100, Math.max(0, value)));
}

function isHexColor(value: string): value is HexColor {
  return HEX_COLOR_PATTERN.test(value);
}

function normalizeHexColor(value: string, fallback: HexColor): HexColor {
  const normalized = value.trim().toLowerCase();
  return isHexColor(normalized) ? normalized : fallback;
}

export class GoalCompositionEditor {
  private readonly root: HTMLElement;

  private readonly addButton: HTMLButtonElement;

  private readonly onChanged: (goals: GoalRequirement[]) => void;

  private readonly colorPicker: ColorPickerPopover;

  private colorOptions: EnvironmentColorOption[];

  private rows: GoalRowRefs[];

  constructor(params: GoalCompositionEditorParams) {
    this.root = params.root;
    this.addButton = params.addButton;
    this.onChanged = params.onChanged;
    this.colorPicker = new ColorPickerPopover();
    this.colorOptions = [];
    this.rows = [];

    this.addButton.addEventListener('click', () => {
      this.addRow();
      this.emitChanged();
    });
  }

  setColorOptions(options: readonly EnvironmentColorOption[]): void {
    this.colorOptions = [...options];
    this.rows.forEach((row) => {
      const previousColor = this.getRowColor(row);
      this.setRowColor(row, this.ensureColorOption(previousColor));
      this.syncRowMeta(row);
    });
  }

  setGoals(goals: readonly GoalRequirement[]): void {
    const normalized: GoalRequirement[] =
      goals.length > 0 ? [...goals] : [{ color: '#ff4757' as HexColor, percent: 0 }];

    this.rows.forEach((row) => row.row.remove());
    this.rows = [];

    normalized.forEach((goal) => {
      this.addRow(goal);
    });
  }

  private addRow(seed?: GoalRequirement): void {
    const row = document.createElement('div');
    row.className = 'goal-editor-row';

    const grid = document.createElement('div');
    grid.className = 'goal-editor-grid';

    const colorField = document.createElement('div');
    colorField.className = 'goal-color-field';

    const colorButton = document.createElement('button');
    colorButton.type = 'button';
    colorButton.className = 'goal-color-trigger';
    colorButton.setAttribute('aria-label', 'Choose goal color');
    colorButton.innerHTML = '<ion-icon class="goal-color-icon" name="color-palette-outline"></ion-icon>';

    const colorButtonMeta = document.createElement('div');
    colorButtonMeta.className = 'goal-color-meta';

    const colorMeta = document.createElement('div');
    colorMeta.className = 'goal-color-caption';

    const colorChip = document.createElement('span');
    colorChip.className = 'goal-color-chip';

    const colorText = document.createElement('div');
    colorText.className = 'goal-color-text';

    const sourceLabel = document.createElement('span');
    sourceLabel.className = 'goal-source';

    const colorValue = document.createElement('span');
    colorValue.className = 'goal-color-value';

    colorText.append(sourceLabel, colorValue);
    colorMeta.append(colorChip, colorText);
    colorButtonMeta.append(colorMeta, colorButton);

    const hexInput = document.createElement('input');
    hexInput.type = 'text';
    hexInput.className = 'goal-color-hex';
    hexInput.placeholder = '#rrggbb';
    hexInput.inputMode = 'text';
    hexInput.autocomplete = 'off';
    hexInput.setAttribute('aria-label', 'Goal color hex backup input');

    colorField.append(colorButtonMeta, hexInput);

    const percentField = document.createElement('label');
    percentField.className = 'goal-percent-field';

    const percentLabel = document.createElement('span');
    percentLabel.className = 'goal-percent-label';
    percentLabel.textContent = 'Target %';

    const percentInput = document.createElement('input');
    percentInput.type = 'number';
    percentInput.className = 'goal-percent-input';
    percentInput.min = '0';
    percentInput.max = '100';
    percentInput.step = '1';
    percentInput.value = String(clampPercent(seed?.percent ?? 15));
    percentInput.setAttribute('aria-label', 'Required coverage percent');
    percentField.append(percentLabel, percentInput);

    const removeButton = document.createElement('button');
    removeButton.type = 'button';
    removeButton.className = 'btn btn-danger goal-row-remove';
    removeButton.innerHTML = '<ion-icon name="remove-outline"></ion-icon>';
    removeButton.title = 'Remove goal row';
    removeButton.setAttribute('aria-label', 'Remove goal row');

    const seedColor = seed?.color ?? this.colorOptions[0]?.color ?? '#ff4757';

    const refs: GoalRowRefs = {
      row,
      colorButton,
      hexInput,
      percentInput,
      colorChip,
      sourceLabel,
      colorValue
    };

    colorButton.addEventListener('click', () => {
      this.colorPicker.open({
        anchor: colorButton,
        title: 'Goal Color',
        initialColor: this.getRowColor(refs),
        options: this.colorOptions,
        onSelect: (color) => {
          this.setRowColor(refs, this.ensureColorOption(color));
          this.syncRowMeta(refs);
          this.emitChanged();
        }
      });
    });

    const syncHexInput = (): void => {
      const currentColor = this.getRowColor(refs);
      const normalized = normalizeHexColor(hexInput.value, currentColor);
      hexInput.value = normalized;
      if (normalized === currentColor) {
        return;
      }
      this.setRowColor(refs, this.ensureColorOption(normalized));
      this.syncRowMeta(refs);
      this.emitChanged();
    };

    hexInput.addEventListener('change', syncHexInput);
    hexInput.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') {
        return;
      }
      event.preventDefault();
      syncHexInput();
    });

    percentInput.addEventListener('change', () => {
      percentInput.value = String(clampPercent(Number.parseFloat(percentInput.value)));
      this.emitChanged();
    });

    removeButton.addEventListener('click', () => {
      if (this.rows.length <= 1) {
        percentInput.value = '0';
        this.emitChanged();
        return;
      }

      row.remove();
      this.rows = this.rows.filter((candidate) => candidate !== refs);
      this.emitChanged();
    });

    this.setRowColor(refs, this.ensureColorOption(seedColor));
    this.syncRowMeta(refs);
    grid.append(colorField, percentField, removeButton);
    row.append(grid);
    this.root.append(row);
    this.rows.push(refs);
  }

  private getRowColor(row: GoalRowRefs): HexColor {
    const normalized = (row.colorButton.dataset.color ?? '').toLowerCase();
    return isHexColor(normalized) ? normalized : ('#ff4757' as HexColor);
  }

  private setRowColor(row: GoalRowRefs, color: HexColor): void {
    row.colorButton.dataset.color = color;
    row.hexInput.value = color;
  }

  private ensureColorOption(color: HexColor): HexColor {
    const hasOption = this.colorOptions.some((option) => option.color === color);
    if (hasOption) {
      return color;
    }

    this.colorOptions.push({
      color,
      sourceLabel: 'Custom',
      displayLabel: 'Custom'
    });
    return color;
  }

  private syncRowMeta(row: GoalRowRefs): void {
    const color = this.getRowColor(row);
    const option = this.colorOptions.find((candidate) => candidate.color === color);
    row.colorChip.style.backgroundColor = color;
    row.sourceLabel.textContent = option?.displayLabel ?? 'Custom';
    row.sourceLabel.title = option?.sourceLabel ?? 'Custom';
    row.colorValue.textContent = `${color.toUpperCase()} • ${option?.sourceLabel ?? 'Custom'}`;
    row.colorButton.title = `${option?.displayLabel ?? 'Custom'} • ${color.toUpperCase()}`;
    row.row.title = `${option?.displayLabel ?? 'Custom'} (${color.toUpperCase()})`;
  }

  private emitChanged(): void {
    const byColor = new Map<HexColor, number>();
    this.rows.forEach((row) => {
      const color = this.getRowColor(row);
      if (!isHexColor(color)) {
        return;
      }
      const percent = clampPercent(Number.parseFloat(row.percentInput.value));
      const existing = byColor.get(color);
      if (existing === undefined || percent > existing) {
        byColor.set(color, percent);
      }
    });

    const goals = Array.from(byColor.entries()).map(([color, percent]) => ({
      color,
      percent
    }));

    this.onChanged(goals);
  }
}
