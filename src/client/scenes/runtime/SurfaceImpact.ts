export interface SurfaceImpactPoint {
  x: number;
  y: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function projectPointToSurfaceFace(
  originX: number,
  originY: number,
  surfaceCenterX: number,
  surfaceCenterY: number,
  surfaceSize: number
): SurfaceImpactPoint {
  const halfSize = Math.max(0.5, surfaceSize * 0.5);
  const inset = Math.min(halfSize * 0.5, Math.max(0.01, surfaceSize * 0.01));
  const minLocal = -halfSize + inset;
  const maxLocal = halfSize - inset;
  const localX = originX - surfaceCenterX;
  const localY = originY - surfaceCenterY;
  const clampedX = clamp(localX, minLocal, maxLocal);
  const clampedY = clamp(localY, minLocal, maxLocal);
  const withinX = Math.abs(localX) <= halfSize;
  const withinY = Math.abs(localY) <= halfSize;

  if (withinX && withinY) {
    const distanceTop = localY + halfSize;
    const distanceBottom = halfSize - localY;
    const distanceLeft = localX + halfSize;
    const distanceRight = halfSize - localX;
    const closestDistance = Math.min(distanceTop, distanceBottom, distanceLeft, distanceRight);

    if (closestDistance === distanceTop) {
      return { x: surfaceCenterX + clampedX, y: surfaceCenterY + minLocal };
    }
    if (closestDistance === distanceLeft) {
      return { x: surfaceCenterX + minLocal, y: surfaceCenterY + clampedY };
    }
    if (closestDistance === distanceRight) {
      return { x: surfaceCenterX + maxLocal, y: surfaceCenterY + clampedY };
    }

    return { x: surfaceCenterX + clampedX, y: surfaceCenterY + maxLocal };
  }

  const normalizedX = Math.abs(localX) / halfSize;
  const normalizedY = Math.abs(localY) / halfSize;
  if (normalizedX > normalizedY) {
    return {
      x: surfaceCenterX + (localX >= 0 ? maxLocal : minLocal),
      y: surfaceCenterY + clampedY
    };
  }

  return {
    x: surfaceCenterX + clampedX,
    y: surfaceCenterY + (localY >= 0 ? maxLocal : minLocal)
  };
}
