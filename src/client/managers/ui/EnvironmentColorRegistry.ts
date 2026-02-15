import { getLevelObstacles } from '../../content/LevelObjects.js';
import { resolveObstacleColor } from '../../utils/ObstacleColors.js';

import type { HexColor, LevelData, ObstacleType } from '../../types/domain.js';

export interface EnvironmentColorOption {
  color: HexColor;
  sourceLabel: string;
  displayLabel: string;
}

interface ColorSourceBucket {
  color: HexColor;
  sources: Set<string>;
}

const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;
const DISPLAY_LABEL_PRIORITY = ['Player', 'Enemy Default', 'Walls', 'Spikes', 'Bombs'] as const;

function normalizeHexColor(value: string): HexColor | null {
  const normalized = value.trim().toLowerCase();
  if (!HEX_COLOR_PATTERN.test(normalized)) {
    return null;
  }
  return normalized as HexColor;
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

function pushColorSource(registry: Map<HexColor, ColorSourceBucket>, color: string, source: string): void {
  const normalizedColor = normalizeHexColor(color);
  if (!normalizedColor) {
    return;
  }

  const bucket = registry.get(normalizedColor);
  if (bucket) {
    bucket.sources.add(source);
    return;
  }

  registry.set(normalizedColor, {
    color: normalizedColor,
    sources: new Set([source])
  });
}

function mergeSourceLabel(sources: ReadonlySet<string>): string {
  return Array.from(sources)
    .sort((left, right) => left.localeCompare(right))
    .join(' + ');
}

function resolveDisplayLabel(sources: ReadonlySet<string>): string {
  const ordered = Array.from(sources).sort((left, right) => left.localeCompare(right));
  if (!ordered.length) {
    return 'Custom';
  }

  const prioritized = DISPLAY_LABEL_PRIORITY.find((label) => ordered.includes(label));
  const primary = prioritized ?? ordered[0] ?? 'Custom';
  if (ordered.length === 1) {
    return primary;
  }

  return `${primary} +${ordered.length - 1}`;
}

export function collectEnvironmentColorOptions(data: LevelData): EnvironmentColorOption[] {
  const registry = new Map<HexColor, ColorSourceBucket>();

  pushColorSource(registry, data.settings.playerColor, 'Player');
  pushColorSource(registry, data.settings.enemyColor, 'Enemy Default');

  data.enemies.forEach((enemy, index) => {
    const color = enemy.enemyColor ?? data.settings.enemyColor;
    const fallbackName = `Enemy ${index + 1}`;
    const sourceName = enemy.name?.trim().length ? enemy.name.trim() : fallbackName;
    pushColorSource(registry, color, sourceName);
  });

  const runtimeObstacles = getLevelObstacles(data);
  runtimeObstacles.forEach((obstacle) => {
    pushColorSource(registry, resolveObstacleColor(obstacle, data.settings), obstacleLabel(obstacle.type));
  });

  return Array.from(registry.values())
    .map((bucket) => ({
      color: bucket.color,
      sourceLabel: mergeSourceLabel(bucket.sources),
      displayLabel: resolveDisplayLabel(bucket.sources)
    }))
    .sort((left, right) => {
      const labelCompare = left.displayLabel.localeCompare(right.displayLabel);
      if (labelCompare !== 0) {
        return labelCompare;
      }
      return left.color.localeCompare(right.color);
    });
}
