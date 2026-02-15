export interface CoverageProgress {
  total: number;
  count: number;
  percent: number;
  reachedTarget: boolean;
}

function key(x: number, y: number): string {
  return `${x}:${y}`;
}

const OWNER_NONE = 0;
const NO_EXPIRY = 0;

export class CoverageSystem {
  private readonly gridSize: number;

  private readonly ownerBySurface: Map<string, number>;

  private readonly expiryBySurface: Map<string, number>;

  private readonly colorCounts: Map<number, number>;

  private nextExpiryAt: number | null;

  constructor(gridSize: number, _tileSize: number) {
    this.gridSize = gridSize;
    this.ownerBySurface = new Map();
    this.expiryBySurface = new Map();
    this.colorCounts = new Map();
    this.nextExpiryAt = null;
  }

  registerSurface(centerX: number, centerY: number): void {
    const surfaceKey = key(centerX, centerY);
    if (this.ownerBySurface.has(surfaceKey)) {
      return;
    }
    this.ownerBySurface.set(surfaceKey, OWNER_NONE);
    this.expiryBySurface.set(surfaceKey, NO_EXPIRY);
  }

  applyPaint(worldX: number, worldY: number, color: number, expiresAt: number | null = null): boolean {
    const surfaceKey = key(this.snapToGridCenter(worldX), this.snapToGridCenter(worldY));
    const currentOwner = this.ownerBySurface.get(surfaceKey);
    if (currentOwner === undefined) {
      return false;
    }

    const encodedOwner = this.encodeColor(color);
    const normalizedExpiry =
      typeof expiresAt === 'number' && Number.isFinite(expiresAt) && expiresAt > 0 ? expiresAt : NO_EXPIRY;

    const currentExpiry = this.expiryBySurface.get(surfaceKey) ?? NO_EXPIRY;
    if (currentOwner === encodedOwner) {
      if (currentExpiry !== normalizedExpiry) {
        this.expiryBySurface.set(surfaceKey, normalizedExpiry);
        this.trackNextExpiry(normalizedExpiry);
      }
      return false;
    }

    this.decrementColorCount(currentOwner);
    this.ownerBySurface.set(surfaceKey, encodedOwner);
    this.expiryBySurface.set(surfaceKey, normalizedExpiry);
    this.incrementColorCount(encodedOwner);
    this.trackNextExpiry(normalizedExpiry);
    return true;
  }

  expirePaint(now: number): boolean {
    if (this.nextExpiryAt === null || now < this.nextExpiryAt) {
      return false;
    }

    let changed = false;
    let nextExpiry: number | null = null;

    this.expiryBySurface.forEach((expiry, surfaceKey) => {
      if (expiry <= NO_EXPIRY) {
        return;
      }

      if (expiry > now) {
        nextExpiry = nextExpiry === null ? expiry : Math.min(nextExpiry, expiry);
        return;
      }

      const owner = this.ownerBySurface.get(surfaceKey) ?? OWNER_NONE;
      if (owner !== OWNER_NONE) {
        this.decrementColorCount(owner);
        changed = true;
      }

      this.ownerBySurface.set(surfaceKey, OWNER_NONE);
      this.expiryBySurface.set(surfaceKey, NO_EXPIRY);
    });

    this.nextExpiryAt = nextExpiry;
    return changed;
  }

  getColorProgress(color: number, targetPercent: number): CoverageProgress {
    const total = this.ownerBySurface.size;
    if (!total) {
      return {
        total: 0,
        count: 0,
        percent: 0,
        reachedTarget: false
      };
    }

    const encodedColor = this.encodeColor(color);
    const count = this.colorCounts.get(encodedColor) ?? 0;
    const percent = Math.floor((count / total) * 100);

    return {
      total,
      count,
      percent,
      reachedTarget: percent >= targetPercent
    };
  }

  private snapToGridCenter(value: number): number {
    return Math.floor(value / this.gridSize) * this.gridSize + this.gridSize / 2;
  }

  private encodeColor(color: number): number {
    const normalized = (Math.round(color) & 0x00ffffff) >>> 0;
    return normalized + 1;
  }

  private incrementColorCount(encodedColor: number): void {
    if (encodedColor === OWNER_NONE) {
      return;
    }

    const current = this.colorCounts.get(encodedColor) ?? 0;
    this.colorCounts.set(encodedColor, current + 1);
  }

  private decrementColorCount(encodedColor: number): void {
    if (encodedColor === OWNER_NONE) {
      return;
    }

    const current = this.colorCounts.get(encodedColor) ?? 0;
    if (current <= 1) {
      this.colorCounts.delete(encodedColor);
      return;
    }
    this.colorCounts.set(encodedColor, current - 1);
  }

  private trackNextExpiry(expiresAt: number): void {
    if (expiresAt <= NO_EXPIRY) {
      return;
    }

    if (this.nextExpiryAt === null || expiresAt < this.nextExpiryAt) {
      this.nextExpiryAt = expiresAt;
    }
  }
}
