import { describe, expect, it, vi } from 'vitest';

import { BombRuntimeSystem } from '../src/client/scenes/runtime/BombRuntimeSystem.js';

import type { ObstacleData, Team } from '../src/client/types/domain.js';

type BombSpriteStub = {
  x: number;
  y: number;
  setVisible: ReturnType<typeof vi.fn>;
  disableBody: ReturnType<typeof vi.fn>;
};

type TimerTextStub = {
  setOrigin: ReturnType<typeof vi.fn>;
  setDepth: ReturnType<typeof vi.fn>;
  setPosition: ReturnType<typeof vi.fn>;
  setText: ReturnType<typeof vi.fn>;
  setVisible: ReturnType<typeof vi.fn>;
  destroy: ReturnType<typeof vi.fn>;
};

function createBombSprite(x: number, y: number): BombSpriteStub {
  return {
    x,
    y,
    setVisible: vi.fn().mockReturnThis(),
    disableBody: vi.fn().mockReturnThis()
  };
}

function createTimerText(): TimerTextStub {
  return {
    setOrigin: vi.fn().mockReturnThis(),
    setDepth: vi.fn().mockReturnThis(),
    setPosition: vi.fn().mockReturnThis(),
    setText: vi.fn().mockReturnThis(),
    setVisible: vi.fn().mockReturnThis(),
    destroy: vi.fn()
  };
}

function createRuntime(overrides: Partial<ObstacleData> = {}): {
  system: BombRuntimeSystem;
  bombSprite: BombSpriteStub;
  paintSurface: ReturnType<typeof vi.fn>;
  freezeTarget: ReturnType<typeof vi.fn>;
  isWallSurface: ReturnType<typeof vi.fn>;
  logBombEvent: ReturnType<typeof vi.fn>;
  timerText: TimerTextStub;
} {
  const bombSprite = createBombSprite(40, 40);
  const timerText = createTimerText();
  const bombs = {
    getChildren: vi.fn(() => [bombSprite])
  } as unknown as Phaser.Physics.Arcade.StaticGroup;

  const paintSurface = vi.fn();
  const freezeTarget = vi.fn();
  const isWallSurface = vi.fn((x: number, y: number) => Number.isFinite(x) && Number.isFinite(y));
  const logBombEvent = vi.fn();
  const scene = {
    add: {
      text: vi.fn(() => timerText)
    }
  } as unknown as Phaser.Scene;

  const system = new BombRuntimeSystem({
    scene,
    bombs,
    gridSize: 40,
    settings: {
      playerPaintDecay: false,
      playerPaintDuration: 20,
      enemyTrailDecay: false,
      enemyTrailDuration: 20,
      bombDelayedDefault: false,
      bombDelaySecondsDefault: 0.5,
      bombFreezeSecondsDefault: 0.5,
      bombSprayRadiusTilesDefault: 1,
      bombSingleUseDefault: true,
      bombPaintDecayDefault: false,
      bombPaintDurationDefault: 2,
      bombFadeModeDefault: 'bomb'
    },
    paintSurface,
    freezeTarget,
    isWallSurface,
    logBombEvent
  });

  const obstacle: ObstacleData = {
    x: 40,
    y: 40,
    type: 'bomb',
    ...overrides
  };
  system.syncBombs([obstacle]);
  return { system, bombSprite, paintSurface, freezeTarget, isWallSurface, logBombEvent, timerText };
}

function createTouch(
  team: Team,
  target: object
): { team: Team; color: number; target: Phaser.GameObjects.GameObject } {
  return {
    team,
    color: team === 'player' ? 0x2e86de : 0xff4757,
    target: target as Phaser.GameObjects.GameObject
  };
}

describe('BombRuntimeSystem', () => {
  it('does not throw when bomb group children are unavailable', () => {
    const bombs = {
      getChildren: () => {
        throw new Error('group destroyed');
      }
    } as unknown as Phaser.Physics.Arcade.StaticGroup;

    const system = new BombRuntimeSystem({
      scene: {} as Phaser.Scene,
      bombs,
      gridSize: 40,
      settings: {
        playerPaintDecay: false,
        playerPaintDuration: 20,
        enemyTrailDecay: false,
        enemyTrailDuration: 20,
        bombDelayedDefault: false,
        bombDelaySecondsDefault: 0.5,
        bombFreezeSecondsDefault: 0.5,
        bombSprayRadiusTilesDefault: 1,
        bombSingleUseDefault: true,
        bombPaintDecayDefault: false,
        bombPaintDurationDefault: 2,
        bombFadeModeDefault: 'bomb'
      },
      paintSurface: () => {},
      freezeTarget: () => {}
    });

    const obstacles: ObstacleData[] = [{ x: 40, y: 40, type: 'bomb' }];
    expect(() => system.syncBombs(obstacles)).not.toThrow();
  });

  it('resolves bombs from either overlap argument and body wrapper', () => {
    const { system, bombSprite } = createRuntime();
    const toucher = { id: 'player' };

    expect(system.resolveBombSprite(toucher, bombSprite)).toBe(
      bombSprite as unknown as Phaser.Physics.Arcade.Image
    );
    expect(system.resolveBombSprite(bombSprite, toucher)).toBe(
      bombSprite as unknown as Phaser.Physics.Arcade.Image
    );
    expect(system.resolveBombSprite({ gameObject: bombSprite })).toBe(
      bombSprite as unknown as Phaser.Physics.Arcade.Image
    );
  });

  it('explodes immediately with toucher color/team and single-use deactivation', () => {
    const { system, bombSprite, paintSurface, freezeTarget, isWallSurface } = createRuntime({
      delayed: false,
      sprayRadiusTiles: 1,
      singleUse: true
    });
    const target = { id: 'player-target' };

    system.onBombTouched(
      bombSprite as unknown as Phaser.Physics.Arcade.Image,
      createTouch('player', target),
      1000
    );

    expect(freezeTarget).toHaveBeenCalledWith(target, 0.5);
    expect(isWallSurface).toHaveBeenCalledTimes(9);
    expect(paintSurface).toHaveBeenCalledTimes(9);
    expect(
      paintSurface.mock.calls.some((call) => {
        const [x, y] = call as [number, number];
        return Math.abs(x - 40) < 1e-6 && Math.abs(y - 40) < 1e-6;
      })
    ).toBe(false);
    const firstPaintCall = paintSurface.mock.calls[0];
    expect(firstPaintCall?.[3]).toBe('player');
    expect(firstPaintCall?.[2]).toBe(0x2e86de);
    expect(bombSprite.setVisible).toHaveBeenCalledWith(false);
    expect(bombSprite.disableBody).toHaveBeenCalledWith(true, true);
  });

  it('paints only wall surfaces within spray radius', () => {
    const validTargets = new Set(['40:40', '80:40', '40:80']);
    const expectedProjectedImpacts = new Set(['40.0:20.4', '60.4:40.0', '40.0:60.4']);
    const { system, bombSprite, paintSurface, isWallSurface } = createRuntime({
      delayed: false,
      sprayRadiusTiles: 1,
      singleUse: false
    });
    isWallSurface.mockImplementation((x: number, y: number) => validTargets.has(`${x}:${y}`));

    system.onBombTouched(
      bombSprite as unknown as Phaser.Physics.Arcade.Image,
      createTouch('player', { id: 'player-target' }),
      1000
    );

    expect(isWallSurface).toHaveBeenCalledTimes(9);
    expect(paintSurface).toHaveBeenCalledTimes(3);
    expect(
      paintSurface.mock.calls.every((call) => {
        const [x, y] = call as [number, number];
        return expectedProjectedImpacts.has(`${x.toFixed(1)}:${y.toFixed(1)}`);
      })
    ).toBe(true);
  });

  it('does not paint or change coverage when no wall surfaces are in range', () => {
    const { system, bombSprite, paintSurface, isWallSurface, logBombEvent } = createRuntime({
      delayed: false,
      sprayRadiusTiles: 1,
      singleUse: false
    });
    isWallSurface.mockReturnValue(false);

    system.onBombTouched(
      bombSprite as unknown as Phaser.Physics.Arcade.Image,
      createTouch('enemy', { id: 'enemy-target' }),
      1000
    );

    expect(paintSurface).not.toHaveBeenCalled();
    expect(logBombEvent).toHaveBeenCalledWith(
      'debug',
      'Bomb explosion resolved',
      expect.objectContaining({ paintedWallTargets: 0, candidateTiles: 9, team: 'enemy' })
    );
  });

  it('delays explosion when configured and then paints after countdown', () => {
    const { system, bombSprite, paintSurface, timerText } = createRuntime({
      delayed: true,
      delaySeconds: 0.25,
      sprayRadiusTiles: 0,
      singleUse: false
    });
    const target = { id: 'enemy-target' };

    system.onBombTouched(
      bombSprite as unknown as Phaser.Physics.Arcade.Image,
      createTouch('enemy', target),
      1000
    );
    expect(paintSurface).not.toHaveBeenCalled();

    system.update(1100);
    expect(paintSurface).not.toHaveBeenCalled();
    expect(timerText.setText).toHaveBeenCalled();

    system.update(1300);
    expect(paintSurface).toHaveBeenCalledTimes(1);
    const paintCall = paintSurface.mock.calls[0];
    expect(paintCall?.[3]).toBe('enemy');
    expect(paintCall?.[2]).toBe(0xff4757);
    expect(timerText.setVisible).toHaveBeenCalledWith(false);
  });

  it('ignores touches when bomb object is unknown', () => {
    const { system, paintSurface, freezeTarget } = createRuntime();

    system.onBombTouched({ id: 'not-a-bomb' }, createTouch('player', { id: 'player' }), 1000);

    expect(paintSurface).not.toHaveBeenCalled();
    expect(freezeTarget).not.toHaveBeenCalled();
  });
});
