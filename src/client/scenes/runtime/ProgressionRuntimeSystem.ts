import { getWinPrompt } from './ProgressionRuntimePolicy.js';

export interface ProgressionRuntimeContext {
  scene: Phaser.Scene;
  levelWidth: number;
  levelHeight: number;
  hasNextLevel: () => boolean;
  onContinue: () => void;
}

export class ProgressionRuntimeSystem {
  private readonly scene: Phaser.Scene;

  private readonly levelWidth: number;

  private readonly levelHeight: number;

  private readonly hasNextLevel: () => boolean;

  private readonly onContinue: () => void;

  private winText: Phaser.GameObjects.Text | null;

  constructor(context: ProgressionRuntimeContext) {
    this.scene = context.scene;
    this.levelWidth = context.levelWidth;
    this.levelHeight = context.levelHeight;
    this.hasNextLevel = context.hasNextLevel;
    this.onContinue = context.onContinue;
    this.winText = null;
  }

  showWinScreen(): void {
    if (this.winText) {
      return;
    }

    this.scene.physics.pause();
    this.winText = this.scene.add
      .text(this.levelWidth / 2, this.levelHeight / 2, getWinPrompt(this.hasNextLevel()), {
        fontSize: '48px',
        color: '#fff',
        backgroundColor: '#000',
        align: 'center',
        padding: { x: 20, y: 20 }
      })
      .setOrigin(0.5)
      .setDepth(2000);

    this.scene.input.once('pointerdown', () => {
      this.winText = null;
      this.onContinue();
    });
  }
}
