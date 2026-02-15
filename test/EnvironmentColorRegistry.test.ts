import { describe, expect, it } from 'vitest';

import { LevelManager } from '../src/client/managers/LevelManager.js';
import { collectEnvironmentColorOptions } from '../src/client/managers/ui/EnvironmentColorRegistry.js';

describe('EnvironmentColorRegistry', () => {
  it('collects unique colors and aggregates source labels', () => {
    const manager = new LevelManager();
    const level = manager.data;
    level.settings.playerColor = '#2e86de';
    level.settings.enemyColor = '#ff4757';
    level.enemies = [
      { id: 'enemy-1', name: 'Scout', x: 40, y: 40, enemyColor: '#11aa11' },
      { id: 'enemy-2', name: 'Guard', x: 80, y: 80, enemyColor: '#11aa11' }
    ];
    level.obstacles = [
      { type: 'spike', x: 120, y: 120, color: '#11aa11' },
      { type: 'spike', x: 160, y: 160, color: '#ff4757' }
    ];

    const options = collectEnvironmentColorOptions(level);
    const shared = options.find((option) => option.color === '#11aa11');
    const enemyDefault = options.find((option) => option.color === '#ff4757');
    const walls = options.find((option) => option.color === '#dddddd');

    expect(shared?.sourceLabel).toContain('Scout');
    expect(shared?.sourceLabel).toContain('Guard');
    expect(shared?.sourceLabel).toContain('Spikes');
    expect(shared?.displayLabel).toBe('Spikes +2');
    expect(enemyDefault?.sourceLabel).toContain('Enemy Default');
    expect(enemyDefault?.displayLabel).toBe('Enemy Default +1');
    expect(walls?.sourceLabel).toContain('Walls');
    expect(walls?.displayLabel).toBe('Walls');
  });
});
