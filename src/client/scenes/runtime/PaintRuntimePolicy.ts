import type { ExitRuleMode, Team } from '../../types/domain.js';

export function resolvePaintOwner(
  ownerTeam: Team | null | undefined,
  color: number,
  playerColor: number,
  enemyColor: number
): Team | null {
  if (ownerTeam === 'player' || ownerTeam === 'enemy') {
    return ownerTeam;
  }

  if (color === playerColor) {
    return 'player';
  }

  if (color === enemyColor) {
    return 'enemy';
  }

  return null;
}

export function normalizeGoalRange(
  lowerPercent: number,
  upperPercent: number
): { lowerPercent: number; upperPercent: number } {
  const normalizedLower = Math.round(Math.max(0, Math.min(100, lowerPercent)));
  const normalizedUpper = Math.round(Math.max(0, Math.min(100, upperPercent)));
  return {
    lowerPercent: Math.min(normalizedLower, normalizedUpper),
    upperPercent: Math.max(normalizedLower, normalizedUpper)
  };
}

export function isExitRequirementMet(
  currentPercent: number,
  targetPercent: number,
  mode: ExitRuleMode,
  range: { lowerPercent: number; upperPercent: number }
): boolean {
  const current = Math.round(Math.max(0, Math.min(100, currentPercent)));
  const target = Math.round(Math.max(0, Math.min(100, targetPercent)));

  switch (mode) {
    case 'closed-above-target':
      return current <= target;
    case 'closed-outside-range':
      return current >= range.lowerPercent && current <= range.upperPercent;
    case 'closed-inside-range':
      return current < range.lowerPercent || current > range.upperPercent;
    case 'closed-below-target':
    default:
      return current >= target;
  }
}
