export function toColor(hex: string): number {
  if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) {
    return 0x000000;
  }

  return Phaser.Display.Color.HexStringToColor(hex).color;
}
