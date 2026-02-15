import type { EnemyData } from '../../types/domain.js';

function squaredDistance(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function bucketKey(cellX: number, cellY: number): string {
  return `${cellX}:${cellY}`;
}

export class EnemySpatialIndex {
  private readonly cellSize: number;

  private readonly buckets: Map<string, Set<EnemyData>>;

  private bucketByEnemy: WeakMap<EnemyData, string>;

  constructor(cellSize: number) {
    this.cellSize = Math.max(1, cellSize);
    this.buckets = new Map();
    this.bucketByEnemy = new WeakMap();
  }

  rebuild(enemies: readonly EnemyData[]): void {
    this.buckets.clear();
    this.bucketByEnemy = new WeakMap();
    enemies.forEach((enemy) => {
      this.add(enemy);
    });
  }

  add(enemy: EnemyData): void {
    const key = this.getBucketKey(enemy.x, enemy.y);
    const bucket = this.getOrCreateBucket(key);
    bucket.add(enemy);
    this.bucketByEnemy.set(enemy, key);
  }

  remove(enemy: EnemyData): void {
    const key = this.bucketByEnemy.get(enemy);
    if (!key) {
      return;
    }

    const bucket = this.buckets.get(key);
    if (bucket) {
      bucket.delete(enemy);
      if (bucket.size === 0) {
        this.buckets.delete(key);
      }
    }

    this.bucketByEnemy.delete(enemy);
  }

  update(enemy: EnemyData, previousX: number, previousY: number): void {
    const previousKey = this.getBucketKey(previousX, previousY);
    const nextKey = this.getBucketKey(enemy.x, enemy.y);
    if (previousKey === nextKey) {
      this.bucketByEnemy.set(enemy, nextKey);
      return;
    }

    const previousBucket = this.buckets.get(previousKey);
    if (previousBucket) {
      previousBucket.delete(enemy);
      if (previousBucket.size === 0) {
        this.buckets.delete(previousKey);
      }
    }

    const nextBucket = this.getOrCreateBucket(nextKey);
    nextBucket.add(enemy);
    this.bucketByEnemy.set(enemy, nextKey);
  }

  findNearest(worldX: number, worldY: number, maxDistance: number): EnemyData | null {
    if (!this.buckets.size) {
      return null;
    }

    const maxDistanceSquared = maxDistance * maxDistance;
    const queryCellX = Math.floor(worldX / this.cellSize);
    const queryCellY = Math.floor(worldY / this.cellSize);
    const radiusInCells = Math.ceil(maxDistance / this.cellSize);

    let nearest: EnemyData | null = null;
    let nearestDistanceSquared = maxDistanceSquared;

    for (let cellX = queryCellX - radiusInCells; cellX <= queryCellX + radiusInCells; cellX += 1) {
      for (let cellY = queryCellY - radiusInCells; cellY <= queryCellY + radiusInCells; cellY += 1) {
        const bucket = this.buckets.get(bucketKey(cellX, cellY));
        if (!bucket) {
          continue;
        }

        bucket.forEach((enemy) => {
          const distanceSquared = squaredDistance(enemy.x, enemy.y, worldX, worldY);
          if (distanceSquared <= nearestDistanceSquared) {
            nearestDistanceSquared = distanceSquared;
            nearest = enemy;
          }
        });
      }
    }

    return nearest;
  }

  queryRange(worldX: number, worldY: number, maxDistance: number): EnemyData[] {
    if (!this.buckets.size) {
      return [];
    }

    const maxDistanceSquared = maxDistance * maxDistance;
    const queryCellX = Math.floor(worldX / this.cellSize);
    const queryCellY = Math.floor(worldY / this.cellSize);
    const radiusInCells = Math.ceil(maxDistance / this.cellSize);
    const results: EnemyData[] = [];

    for (let cellX = queryCellX - radiusInCells; cellX <= queryCellX + radiusInCells; cellX += 1) {
      for (let cellY = queryCellY - radiusInCells; cellY <= queryCellY + radiusInCells; cellY += 1) {
        const bucket = this.buckets.get(bucketKey(cellX, cellY));
        if (!bucket) {
          continue;
        }

        bucket.forEach((enemy) => {
          const distanceSquared = squaredDistance(enemy.x, enemy.y, worldX, worldY);
          if (distanceSquared <= maxDistanceSquared) {
            results.push(enemy);
          }
        });
      }
    }

    return results;
  }

  private getBucketKey(worldX: number, worldY: number): string {
    return bucketKey(Math.floor(worldX / this.cellSize), Math.floor(worldY / this.cellSize));
  }

  private getOrCreateBucket(key: string): Set<EnemyData> {
    const existing = this.buckets.get(key);
    if (existing) {
      return existing;
    }

    const created = new Set<EnemyData>();
    this.buckets.set(key, created);
    return created;
  }
}
