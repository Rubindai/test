import type { GoalRequirement, HexColor } from '../../types/domain.js';

export interface GoalColorAliases {
  playerColor: HexColor;
  enemyColor: HexColor;
}

export interface GoalNormalizationLimits {
  minPercent: number;
  maxPercent: number;
  maxThresholdCount: number;
  maxGoalRequirementCount: number;
}

function clampPercent(value: number, limits: GoalNormalizationLimits): number {
  return Math.round(Math.min(limits.maxPercent, Math.max(limits.minPercent, value)));
}

function parseTargetThresholdCandidate(value: unknown, limits: GoalNormalizationLimits): number | null {
  const parsed =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim().length > 0
        ? Number.parseFloat(value)
        : Number.NaN;
  if (!Number.isFinite(parsed)) {
    return null;
  }
  return clampPercent(parsed, limits);
}

export function normalizeTargetThresholds(
  value: unknown,
  fallback: readonly number[],
  limits: GoalNormalizationLimits
): number[] {
  const parsedValues: number[] = [];
  const pushCandidate = (candidate: unknown): void => {
    const parsed = parseTargetThresholdCandidate(candidate, limits);
    if (parsed !== null) {
      parsedValues.push(parsed);
    }
  };

  if (Array.isArray(value)) {
    value.forEach(pushCandidate);
  } else if (typeof value === 'string') {
    value
      .split(/[,\s]+/)
      .map((token) => token.trim())
      .filter((token) => token.length > 0)
      .forEach(pushCandidate);
  } else {
    pushCandidate(value);
  }

  if (!parsedValues.length) {
    fallback.forEach(pushCandidate);
  }

  const uniqueSorted = [...new Set(parsedValues)].sort((left, right) => left - right);
  if (uniqueSorted.length > 0) {
    return uniqueSorted.slice(0, limits.maxThresholdCount);
  }

  return [clampPercent(fallback[0] ?? 0, limits)];
}

function resolveGoalColorToken(token: string, aliases: GoalColorAliases): HexColor | null {
  if (token === 'player') {
    return aliases.playerColor;
  }
  if (token === 'enemy') {
    return aliases.enemyColor;
  }
  if (/^#[0-9a-f]{6}$/i.test(token)) {
    return token.toLowerCase() as HexColor;
  }
  return null;
}

function parseGoalRequirementToken(
  value: string,
  aliases: GoalColorAliases,
  limits: GoalNormalizationLimits
): GoalRequirement | null {
  const normalized = value.trim().toLowerCase();
  if (!normalized) {
    return null;
  }

  const match = normalized.match(/^([#a-z0-9]+)\s*[:=]\s*(-?\d+(?:\.\d+)?)\s*%?$/);
  if (!match) {
    return null;
  }

  const colorToken = match[1];
  const percentToken = match[2];
  if (!colorToken || !percentToken) {
    return null;
  }

  const parsedPercent = Number.parseFloat(percentToken);
  const resolvedColor = resolveGoalColorToken(colorToken, aliases);
  if (!resolvedColor || !Number.isFinite(parsedPercent)) {
    return null;
  }

  return {
    color: resolvedColor,
    percent: clampPercent(parsedPercent, limits)
  };
}

function parseGoalRequirementCandidate(
  value: unknown,
  aliases: GoalColorAliases,
  limits: GoalNormalizationLimits
): GoalRequirement | null {
  if (typeof value === 'string') {
    return parseGoalRequirementToken(value, aliases, limits);
  }

  if (typeof value !== 'object' || value === null) {
    return null;
  }

  const record = value as Record<string, unknown>;
  const percentRaw = record.percent;
  const colorRaw =
    typeof record.color === 'string' ? resolveGoalColorToken(record.color.toLowerCase(), aliases) : null;
  const teamRaw =
    typeof record.team === 'string' && (record.team === 'player' || record.team === 'enemy')
      ? resolveGoalColorToken(record.team, aliases)
      : null;
  const resolvedColor = colorRaw ?? teamRaw;
  const parsedPercent =
    typeof percentRaw === 'number'
      ? percentRaw
      : typeof percentRaw === 'string'
        ? Number.parseFloat(percentRaw)
        : Number.NaN;
  if (!resolvedColor || !Number.isFinite(parsedPercent)) {
    return null;
  }

  return {
    color: resolvedColor,
    percent: clampPercent(parsedPercent, limits)
  };
}

export function normalizeGoalComposition(
  value: unknown,
  fallback: readonly GoalRequirement[],
  aliases: GoalColorAliases,
  limits: GoalNormalizationLimits
): GoalRequirement[] {
  const candidates: GoalRequirement[] = [];
  const pushCandidate = (candidate: unknown): void => {
    const parsed = parseGoalRequirementCandidate(candidate, aliases, limits);
    if (parsed) {
      candidates.push(parsed);
    }
  };

  if (Array.isArray(value)) {
    value.forEach(pushCandidate);
  } else if (typeof value === 'string') {
    value
      .split(/[,\n;]+/)
      .map((token) => token.trim())
      .filter((token) => token.length > 0)
      .forEach(pushCandidate);
  } else {
    pushCandidate(value);
  }

  if (!candidates.length) {
    fallback.forEach((entry) => candidates.push({ ...entry }));
  }

  const mergedByColor = new Map<HexColor, GoalRequirement>();
  candidates.forEach((entry) => {
    const existing = mergedByColor.get(entry.color);
    if (!existing || entry.percent > existing.percent) {
      mergedByColor.set(entry.color, { ...entry });
    }
  });

  const normalized = Array.from(mergedByColor.values()).slice(0, limits.maxGoalRequirementCount);
  if (normalized.length > 0) {
    return normalized;
  }

  return [{ color: aliases.enemyColor, percent: 0 }];
}
