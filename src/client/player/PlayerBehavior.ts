import type { LevelSettings, PlayerBehaviorType } from '../types/domain.js';

export interface PlayerInputState {
  left: boolean;
  right: boolean;
  jump: boolean;
}

export interface PlayerBehaviorHost {
  player: Phaser.Physics.Arcade.Sprite;
  body: Phaser.Physics.Arcade.Body;
  settings: LevelSettings;
}

export interface PlayerBehaviorContext {
  input: PlayerInputState;
  time: number;
}

export interface PlayerBehavior {
  readonly type: PlayerBehaviorType;
  update(host: PlayerBehaviorHost, context: PlayerBehaviorContext): void;
}
