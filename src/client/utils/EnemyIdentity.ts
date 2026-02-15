import type { EnemyData } from '../types/domain.js';

const ENEMY_NAME_PREFIX = 'Enemy';

function normalizeNameKey(value: string): string {
  return value.trim().toLowerCase();
}

function sanitizeEnemyName(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim();
  if (!trimmed) {
    return fallback;
  }

  return trimmed.slice(0, 48);
}

export function createUniqueEnemyId(existingIds: ReadonlySet<string>, preferred?: string): string {
  const normalizedPreferred = preferred?.trim().toLowerCase();
  if (normalizedPreferred && !existingIds.has(normalizedPreferred)) {
    return normalizedPreferred;
  }

  let seed = existingIds.size + 1;
  let candidate = `enemy-${seed}`;
  while (existingIds.has(candidate)) {
    seed += 1;
    candidate = `enemy-${seed}`;
  }
  return candidate;
}

export function createUniqueEnemyName(existingNames: ReadonlySet<string>, preferred?: string): string {
  const preferredFallback = `${ENEMY_NAME_PREFIX} ${existingNames.size + 1}`;
  const normalized = sanitizeEnemyName(preferred, preferredFallback);
  const normalizedKey = normalizeNameKey(normalized);
  if (!existingNames.has(normalizedKey)) {
    return normalized;
  }

  let seed = existingNames.size + 1;
  let candidate = `${ENEMY_NAME_PREFIX} ${seed}`;
  while (existingNames.has(normalizeNameKey(candidate))) {
    seed += 1;
    candidate = `${ENEMY_NAME_PREFIX} ${seed}`;
  }
  return candidate;
}

export function ensureEnemyIdentity(enemies: EnemyData[]): void {
  const usedIds = new Set<string>();
  const usedNames = new Set<string>();

  enemies.forEach((enemy, index) => {
    const fallbackName = `${ENEMY_NAME_PREFIX} ${index + 1}`;
    const nextId = createUniqueEnemyId(usedIds, enemy.id);
    const nextName = createUniqueEnemyName(usedNames, sanitizeEnemyName(enemy.name, fallbackName));

    enemy.id = nextId;
    enemy.name = nextName;
    usedIds.add(nextId);
    usedNames.add(normalizeNameKey(nextName));
  });
}
