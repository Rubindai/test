function key(x: number, y: number): string {
  return `${x}:${y}`;
}

export class CollidableIndex {
  private readonly gridSize: number;

  private readonly tiles: Set<string>;

  constructor(gridSize: number) {
    this.gridSize = gridSize;
    this.tiles = new Set<string>();
  }

  add(centerX: number, centerY: number): void {
    this.tiles.add(key(centerX, centerY));
  }

  hasAny(): boolean {
    return this.tiles.size > 0;
  }

  hasNearby(worldX: number, worldY: number): boolean {
    const snappedX = this.snapToGridCenter(worldX);
    const snappedY = this.snapToGridCenter(worldY);

    for (let offsetX = -this.gridSize; offsetX <= this.gridSize; offsetX += this.gridSize) {
      for (let offsetY = -this.gridSize; offsetY <= this.gridSize; offsetY += this.gridSize) {
        if (this.tiles.has(key(snappedX + offsetX, snappedY + offsetY))) {
          return true;
        }
      }
    }

    return false;
  }

  private snapToGridCenter(value: number): number {
    return Math.floor(value / this.gridSize) * this.gridSize + this.gridSize / 2;
  }
}
