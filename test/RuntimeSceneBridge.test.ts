import { describe, expect, it } from 'vitest';

import { findSceneByKey } from '../src/client/scenes/runtime/RuntimeSceneBridge.js';

interface MockScene {
  scene: {
    key: string;
  };
}

describe('RuntimeSceneBridge', () => {
  it('prefers active scene matches', () => {
    const activeScene: MockScene = { scene: { key: 'MainScene' } };
    const inactiveScene: MockScene = { scene: { key: 'MainScene' } };

    const manager = {
      getScenes(active?: boolean): MockScene[] {
        return active ? [activeScene] : [inactiveScene];
      }
    };

    expect(findSceneByKey(manager, 'MainScene')).toBe(activeScene);
  });

  it('falls back to any registered scene when active match is not present', () => {
    const inactiveScene: MockScene = { scene: { key: 'MainScene' } };

    const manager = {
      getScenes(active?: boolean): MockScene[] {
        return active ? [] : [inactiveScene];
      }
    };

    expect(findSceneByKey(manager, 'MainScene')).toBe(inactiveScene);
  });

  it('returns undefined when the key does not exist', () => {
    const manager = {
      getScenes(): MockScene[] {
        return [{ scene: { key: 'OverlayScene' } }];
      }
    };

    expect(findSceneByKey(manager, 'MainScene')).toBeUndefined();
  });
});
