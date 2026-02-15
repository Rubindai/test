import type { EnvironmentColorOption } from './EnvironmentColorRegistry.js';
import type { HexColor } from '../../types/domain.js';

export interface ColorPickerOpenParams {
  anchor: HTMLElement;
  title: string;
  initialColor: HexColor;
  options: readonly EnvironmentColorOption[];
  onSelect: (color: HexColor, sourceLabel: string | null) => void;
}

interface ActiveState {
  onSelect: (color: HexColor, sourceLabel: string | null) => void;
  optionsByColor: ReadonlyMap<HexColor, EnvironmentColorOption>;
}

const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;
const EPSILON = 1e-4;

function normalizeHexColor(value: string, fallback: HexColor): HexColor {
  const normalized = value.trim().toLowerCase();
  return HEX_COLOR_PATTERN.test(normalized) ? (normalized as HexColor) : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

interface RGBColor {
  r: number;
  g: number;
  b: number;
}

interface HSVColor {
  h: number;
  s: number;
  v: number;
}

function hexToRgb(hex: HexColor): RGBColor {
  const value = hex.slice(1);
  return {
    r: Number.parseInt(value.slice(0, 2), 16),
    g: Number.parseInt(value.slice(2, 4), 16),
    b: Number.parseInt(value.slice(4, 6), 16)
  };
}

function rgbToHex(color: RGBColor): HexColor {
  const toHex = (value: number): string =>
    Math.round(clamp(value, 0, 255))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(color.r)}${toHex(color.g)}${toHex(color.b)}` as HexColor;
}

function rgbToHsv(color: RGBColor): HSVColor {
  const r = clamp(color.r / 255, 0, 1);
  const g = clamp(color.g / 255, 0, 1);
  const b = clamp(color.b / 255, 0, 1);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;

  let h = 0;
  if (delta > EPSILON) {
    if (max === r) {
      h = 60 * (((g - b) / delta) % 6);
    } else if (max === g) {
      h = 60 * ((b - r) / delta + 2);
    } else {
      h = 60 * ((r - g) / delta + 4);
    }
  }
  if (h < 0) {
    h += 360;
  }

  const s = max <= EPSILON ? 0 : delta / max;
  const v = max;
  return { h, s, v };
}

function hsvToRgb(color: HSVColor): RGBColor {
  const h = ((color.h % 360) + 360) % 360;
  const s = clamp(color.s, 0, 1);
  const v = clamp(color.v, 0, 1);
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (h < 60) {
    r1 = c;
    g1 = x;
  } else if (h < 120) {
    r1 = x;
    g1 = c;
  } else if (h < 180) {
    g1 = c;
    b1 = x;
  } else if (h < 240) {
    g1 = x;
    b1 = c;
  } else if (h < 300) {
    r1 = x;
    b1 = c;
  } else {
    r1 = c;
    b1 = x;
  }

  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255)
  };
}

export class ColorPickerPopover {
  private readonly root: HTMLDivElement;

  private readonly titleElement: HTMLDivElement;

  private readonly existingSectionTitle: HTMLDivElement;

  private readonly existingList: HTMLDivElement;

  private readonly customSectionTitle: HTMLDivElement;

  private readonly paletteSurface: HTMLDivElement;

  private readonly paletteHandle: HTMLDivElement;

  private readonly hueInput: HTMLInputElement;

  private readonly previewSwatch: HTMLSpanElement;

  private readonly hexInput: HTMLInputElement;

  private readonly rgbInputs: Readonly<Record<keyof RGBColor, HTMLInputElement>>;

  private readonly applyButton: HTMLButtonElement;

  private readonly sourceElement: HTMLDivElement;

  private activeState: ActiveState | null;

  private selectedColor: HexColor;

  private hue: number;

  private saturation: number;

  private value: number;

  private readonly outsideClickHandler: (event: MouseEvent) => void;

  private readonly escapeHandler: (event: KeyboardEvent) => void;

  constructor() {
    this.root = document.createElement('div');
    this.root.className = 'color-popover';
    this.root.style.display = 'none';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-label', 'Color picker');

    this.titleElement = document.createElement('div');
    this.titleElement.className = 'color-popover-title';

    this.existingSectionTitle = document.createElement('div');
    this.existingSectionTitle.className = 'color-popover-section-title';
    this.existingSectionTitle.textContent = 'Existing Level Colors';

    this.existingList = document.createElement('div');
    this.existingList.className = 'color-popover-existing-list';

    this.customSectionTitle = document.createElement('div');
    this.customSectionTitle.className = 'color-popover-section-title';
    this.customSectionTitle.textContent = 'Custom Color';

    const paletteWrap = document.createElement('div');
    paletteWrap.className = 'color-popover-palette-wrap';

    this.paletteSurface = document.createElement('div');
    this.paletteSurface.className = 'color-popover-palette';
    this.paletteSurface.setAttribute('role', 'application');
    this.paletteSurface.setAttribute('aria-label', 'Color palette');

    this.paletteHandle = document.createElement('div');
    this.paletteHandle.className = 'color-popover-palette-handle';
    this.paletteHandle.setAttribute('aria-hidden', 'true');
    this.paletteSurface.append(this.paletteHandle);

    const hueRow = document.createElement('div');
    hueRow.className = 'color-popover-hue-row';

    this.hueInput = document.createElement('input');
    this.hueInput.type = 'range';
    this.hueInput.className = 'color-popover-hue-input';
    this.hueInput.min = '0';
    this.hueInput.max = '360';
    this.hueInput.step = '1';
    this.hueInput.setAttribute('aria-label', 'Hue');

    this.previewSwatch = document.createElement('span');
    this.previewSwatch.className = 'color-popover-preview';
    this.previewSwatch.setAttribute('aria-hidden', 'true');

    hueRow.append(this.hueInput, this.previewSwatch);
    paletteWrap.append(this.paletteSurface, hueRow);

    const inputRow = document.createElement('div');
    inputRow.className = 'color-popover-input-row';

    this.hexInput = document.createElement('input');
    this.hexInput.type = 'text';
    this.hexInput.placeholder = '#rrggbb';
    this.hexInput.autocomplete = 'off';

    const rgbRow = document.createElement('div');
    rgbRow.className = 'color-popover-rgb-row';

    const createRGBField = (
      channel: keyof RGBColor,
      labelText: string,
      ariaLabel: string
    ): HTMLInputElement => {
      const field = document.createElement('label');
      field.className = 'color-popover-rgb-field';

      const label = document.createElement('span');
      label.className = 'color-popover-rgb-label';
      label.textContent = labelText;

      const input = document.createElement('input');
      input.type = 'number';
      input.className = 'color-popover-rgb-input';
      input.inputMode = 'numeric';
      input.min = '0';
      input.max = '255';
      input.step = '1';
      input.placeholder = channel.toUpperCase();
      input.setAttribute('aria-label', ariaLabel);

      field.append(label, input);
      rgbRow.append(field);
      return input;
    };

    const redInput = createRGBField('r', 'R', 'Red channel (0 to 255)');
    const greenInput = createRGBField('g', 'G', 'Green channel (0 to 255)');
    const blueInput = createRGBField('b', 'B', 'Blue channel (0 to 255)');
    this.rgbInputs = Object.freeze({
      r: redInput,
      g: greenInput,
      b: blueInput
    });

    this.applyButton = document.createElement('button');
    this.applyButton.type = 'button';
    this.applyButton.className = 'btn';
    this.applyButton.textContent = 'Apply';

    this.sourceElement = document.createElement('div');
    this.sourceElement.className = 'color-popover-source';

    inputRow.append(this.hexInput, this.applyButton);
    this.root.append(
      this.titleElement,
      this.existingSectionTitle,
      this.existingList,
      this.customSectionTitle,
      paletteWrap,
      inputRow,
      rgbRow,
      this.sourceElement
    );
    document.body.append(this.root);

    this.activeState = null;
    this.selectedColor = '#ffffff';
    this.hue = 0;
    this.saturation = 0;
    this.value = 1;
    this.outsideClickHandler = (event) => this.handleOutsideClick(event);
    this.escapeHandler = (event) => this.handleEscape(event);

    this.paletteSurface.addEventListener('pointerdown', (event) => {
      this.beginPaletteDrag(event);
    });

    this.paletteSurface.addEventListener('pointermove', (event) => {
      if (this.root.style.display !== 'block') {
        return;
      }
      this.updatePaletteFromPointer(event.clientX, event.clientY);
    });

    this.hueInput.addEventListener('input', () => {
      this.hue = clamp(Number.parseFloat(this.hueInput.value), 0, 360);
      this.updateColorFromHSV();
    });
    this.hueInput.addEventListener('pointermove', (event) => {
      if (this.root.style.display !== 'block' || event.buttons !== 0) {
        return;
      }
      const bounds = this.hueInput.getBoundingClientRect();
      if (bounds.width <= EPSILON) {
        return;
      }
      const ratio = clamp((event.clientX - bounds.left) / bounds.width, 0, 1);
      const previewHue = ratio * 360;
      const previewColor = rgbToHex(
        hsvToRgb({
          h: previewHue,
          s: 1,
          v: 1
        })
      );
      this.showPreview(previewColor, 'Hue Preview', 'Hue Slider');
    });
    this.hueInput.addEventListener('pointerleave', () => {
      this.clearPreview();
    });

    this.hexInput.addEventListener('input', () => {
      const value = this.hexInput.value.trim().toLowerCase();
      if (!HEX_COLOR_PATTERN.test(value)) {
        return;
      }
      this.setColorFromHex(value as HexColor);
    });

    this.hexInput.addEventListener('change', () => {
      this.setColorFromHex(normalizeHexColor(this.hexInput.value, this.selectedColor));
    });

    this.bindRGBInputListeners();

    this.applyButton.addEventListener('click', () => {
      this.commitSelection();
    });

    this.hexInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        this.setColorFromHex(normalizeHexColor(this.hexInput.value, this.selectedColor));
        this.commitSelection();
      }
    });
  }

  open(params: ColorPickerOpenParams): void {
    const normalizedInitialColor = normalizeHexColor(params.initialColor, '#ffffff');
    const options = this.normalizeOptions(params.options, normalizedInitialColor);
    const optionsByColor = new Map<HexColor, EnvironmentColorOption>();
    options.forEach((option) => {
      optionsByColor.set(option.color, option);
    });

    this.activeState = {
      onSelect: params.onSelect,
      optionsByColor
    };
    this.selectedColor = normalizedInitialColor;
    this.titleElement.textContent = params.title;
    this.existingSectionTitle.textContent = `Existing Level Colors (${options.length})`;
    this.renderExistingColorList(options);

    this.root.style.display = 'block';
    this.setColorFromHex(this.selectedColor);
    this.positionNear(params.anchor);
    document.addEventListener('mousedown', this.outsideClickHandler, true);
    document.addEventListener('keydown', this.escapeHandler);
  }

  close(): void {
    this.root.style.display = 'none';
    this.activeState = null;
    document.removeEventListener('mousedown', this.outsideClickHandler, true);
    document.removeEventListener('keydown', this.escapeHandler);
  }

  private normalizeOptions(
    options: readonly EnvironmentColorOption[],
    initialColor: HexColor
  ): EnvironmentColorOption[] {
    const byColor = new Map<HexColor, EnvironmentColorOption>();
    options.forEach((option) => {
      const normalized = option.color.trim().toLowerCase();
      if (!HEX_COLOR_PATTERN.test(normalized)) {
        return;
      }
      byColor.set(normalized as HexColor, {
        ...option,
        color: normalized as HexColor
      });
    });

    if (!byColor.has(initialColor)) {
      byColor.set(initialColor, {
        color: initialColor,
        sourceLabel: 'Custom',
        displayLabel: 'Custom'
      });
    }

    return Array.from(byColor.values()).sort((left, right) => left.color.localeCompare(right.color));
  }

  private renderExistingColorList(options: readonly EnvironmentColorOption[]): void {
    this.existingList.innerHTML = '';
    options.forEach((option) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'color-popover-existing-item';
      button.dataset.color = option.color;
      button.setAttribute(
        'aria-label',
        `${option.displayLabel}, ${option.color.toUpperCase()}, ${option.sourceLabel}`
      );
      button.title = `${option.displayLabel} • ${option.color.toUpperCase()} (${option.sourceLabel})`;

      const swatch = document.createElement('span');
      swatch.className = 'color-popover-existing-swatch';
      swatch.style.backgroundColor = option.color;

      const text = document.createElement('span');
      text.className = 'color-popover-existing-text';

      const topRow = document.createElement('span');
      topRow.className = 'color-popover-existing-top';

      const name = document.createElement('span');
      name.className = 'color-popover-existing-name';
      name.textContent = option.displayLabel;

      const hex = document.createElement('span');
      hex.className = 'color-popover-existing-hex';
      hex.textContent = option.color.toUpperCase();

      const source = document.createElement('span');
      source.className = 'color-popover-existing-source';
      source.textContent = option.sourceLabel;

      topRow.append(name, hex);
      text.append(topRow, source);
      button.append(swatch, text);
      button.addEventListener('mouseenter', () => {
        this.showPreview(option.color, option.displayLabel, option.sourceLabel);
      });
      button.addEventListener('mouseleave', () => {
        this.clearPreview();
      });
      button.addEventListener('focus', () => {
        this.showPreview(option.color, option.displayLabel, option.sourceLabel);
      });
      button.addEventListener('blur', () => {
        this.clearPreview();
      });
      button.addEventListener('click', () => {
        this.setColorFromHex(option.color);
        this.commitSelection();
      });
      this.existingList.append(button);
    });

    this.updateExistingSelection();
  }

  private beginPaletteDrag(event: PointerEvent): void {
    if (event.button !== 0) {
      return;
    }

    event.preventDefault();
    const pointerId = event.pointerId;
    this.paletteSurface.setPointerCapture(pointerId);
    const updateFromEvent = (pointerEvent: PointerEvent): void => {
      if (pointerEvent.pointerId !== pointerId) {
        return;
      }
      this.updatePaletteFromPointer(pointerEvent.clientX, pointerEvent.clientY);
    };

    const finish = (pointerEvent: PointerEvent): void => {
      if (pointerEvent.pointerId !== pointerId) {
        return;
      }
      window.removeEventListener('pointermove', updateFromEvent);
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      if (this.paletteSurface.hasPointerCapture(pointerId)) {
        this.paletteSurface.releasePointerCapture(pointerId);
      }
    };

    updateFromEvent(event);
    window.addEventListener('pointermove', updateFromEvent);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  }

  private updatePaletteFromPointer(clientX: number, clientY: number): void {
    const bounds = this.paletteSurface.getBoundingClientRect();
    if (bounds.width <= EPSILON || bounds.height <= EPSILON) {
      return;
    }

    const x = clamp(clientX - bounds.left, 0, bounds.width);
    const y = clamp(clientY - bounds.top, 0, bounds.height);
    this.saturation = x / bounds.width;
    this.value = 1 - y / bounds.height;
    this.updateColorFromHSV();
  }

  private setColorFromHex(color: HexColor): void {
    this.selectedColor = normalizeHexColor(color, this.selectedColor);
    const previousHue = this.hue;
    const hsv = rgbToHsv(hexToRgb(this.selectedColor));
    this.hue = hsv.s <= EPSILON ? previousHue : hsv.h;
    this.saturation = hsv.s;
    this.value = hsv.v;
    this.syncPickerUI();
  }

  private bindRGBInputListeners(): void {
    const bindInput = (input: HTMLInputElement): void => {
      input.addEventListener('input', () => {
        this.updateColorFromRGBInputs(false);
      });
      input.addEventListener('change', () => {
        this.updateColorFromRGBInputs(true);
      });
      input.addEventListener('blur', () => {
        this.updateColorFromRGBInputs(true);
      });
      input.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') {
          return;
        }
        event.preventDefault();
        this.updateColorFromRGBInputs(true);
      });
    };

    bindInput(this.rgbInputs.r);
    bindInput(this.rgbInputs.g);
    bindInput(this.rgbInputs.b);
  }

  private updateColorFromRGBInputs(normalizeEmptyValues: boolean): void {
    const parsed = this.readRGBInputs(normalizeEmptyValues);
    if (!parsed) {
      return;
    }

    this.setColorFromHex(rgbToHex(parsed));
  }

  private readRGBInputs(normalizeEmptyValues: boolean): RGBColor | null {
    const fallback = hexToRgb(this.selectedColor);
    const parseChannel = (input: HTMLInputElement, fallbackValue: number): number | null => {
      const raw = input.value.trim();
      if (!raw.length) {
        if (!normalizeEmptyValues) {
          return null;
        }
        input.value = String(fallbackValue);
        return fallbackValue;
      }

      const parsed = Number.parseFloat(raw);
      if (!Number.isFinite(parsed)) {
        if (!normalizeEmptyValues) {
          return null;
        }
        input.value = String(fallbackValue);
        return fallbackValue;
      }

      const normalized = Math.round(clamp(parsed, 0, 255));
      if (normalizeEmptyValues || parsed !== normalized || raw !== String(normalized)) {
        input.value = String(normalized);
      }
      return normalized;
    };

    const r = parseChannel(this.rgbInputs.r, fallback.r);
    const g = parseChannel(this.rgbInputs.g, fallback.g);
    const b = parseChannel(this.rgbInputs.b, fallback.b);
    if (r === null || g === null || b === null) {
      return null;
    }

    return { r, g, b };
  }

  private syncRGBInputs(): void {
    const rgb = hexToRgb(this.selectedColor);
    this.rgbInputs.r.value = String(rgb.r);
    this.rgbInputs.g.value = String(rgb.g);
    this.rgbInputs.b.value = String(rgb.b);
  }

  private updateColorFromHSV(): void {
    this.selectedColor = rgbToHex(
      hsvToRgb({
        h: this.hue,
        s: this.saturation,
        v: this.value
      })
    );
    this.syncPickerUI();
  }

  private syncPickerUI(): void {
    this.hexInput.value = this.selectedColor;
    this.syncRGBInputs();
    this.hueInput.value = String(Math.round(this.hue));
    this.hueInput.style.setProperty('--hue-thumb-color', this.selectedColor);
    this.paletteSurface.style.backgroundColor = `hsl(${Math.round(this.hue)}, 100%, 50%)`;
    this.paletteHandle.style.left = `${Math.round(this.saturation * 100)}%`;
    this.paletteHandle.style.top = `${Math.round((1 - this.value) * 100)}%`;
    this.previewSwatch.style.backgroundColor = this.selectedColor;
    this.updateExistingSelection();
    this.updateSourceLabel();
  }

  private positionNear(anchor: HTMLElement): void {
    const rect = anchor.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const popoverWidth = this.root.offsetWidth || 300;
    const popoverHeight = this.root.offsetHeight || 420;

    const left = clamp(rect.left, 8, Math.max(8, viewportWidth - popoverWidth - 8));
    const preferBelowTop = rect.bottom + 8;
    const preferAboveTop = rect.top - popoverHeight - 8;
    const top =
      preferBelowTop + popoverHeight <= viewportHeight - 8
        ? preferBelowTop
        : clamp(preferAboveTop, 8, Math.max(8, viewportHeight - popoverHeight - 8));

    this.root.style.left = `${Math.round(left)}px`;
    this.root.style.top = `${Math.round(top)}px`;
  }

  private updateExistingSelection(): void {
    const rows = this.existingList.querySelectorAll<HTMLButtonElement>('.color-popover-existing-item');
    rows.forEach((row) => {
      row.classList.toggle('active', row.dataset.color === this.selectedColor);
    });
  }

  private updateSourceLabel(): void {
    const option = this.activeState?.optionsByColor.get(this.selectedColor);
    const label = option?.displayLabel ?? 'Custom';
    const sourceLabel = option?.sourceLabel ?? 'Custom';
    this.sourceElement.textContent = `Selection: ${label} • ${this.selectedColor.toUpperCase()} • ${sourceLabel}`;
  }

  private showPreview(color: HexColor, label: string, sourceLabel: string): void {
    this.previewSwatch.style.backgroundColor = color;
    this.sourceElement.textContent = `Preview: ${label} • ${color.toUpperCase()} • ${sourceLabel}`;
  }

  private clearPreview(): void {
    this.previewSwatch.style.backgroundColor = this.selectedColor;
    this.updateSourceLabel();
  }

  private commitSelection(): void {
    if (!this.activeState) {
      return;
    }

    const sourceLabel = this.activeState.optionsByColor.get(this.selectedColor)?.sourceLabel ?? null;
    this.activeState.onSelect(this.selectedColor, sourceLabel);
    this.close();
  }

  private handleOutsideClick(event: MouseEvent): void {
    if (this.root.style.display !== 'block') {
      return;
    }

    const target = event.target as Node | null;
    if (!target) {
      return;
    }

    if (this.root.contains(target)) {
      return;
    }

    this.close();
  }

  private handleEscape(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.close();
    }
  }
}
