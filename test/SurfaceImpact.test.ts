import { describe, expect, it } from 'vitest';

import { projectPointToSurfaceFace } from '../src/client/scenes/runtime/SurfaceImpact.js';

describe('Surface impact projection', () => {
  it('projects a point inside the surface to the nearest face', () => {
    const impact = projectPointToSurfaceFace(40, 40, 40, 40, 40);

    expect(impact.x).toBeCloseTo(40, 5);
    expect(impact.y).toBeCloseTo(20.4, 5);
  });

  it('projects a point to the nearest horizontal face when approaching from above', () => {
    const impact = projectPointToSurfaceFace(40, 40, 40, 80, 40);

    expect(impact.x).toBeCloseTo(40, 5);
    expect(impact.y).toBeCloseTo(60.4, 5);
  });

  it('projects a point to the nearest vertical face when approaching from the left', () => {
    const impact = projectPointToSurfaceFace(40, 40, 80, 40, 40);

    expect(impact.x).toBeCloseTo(60.4, 5);
    expect(impact.y).toBeCloseTo(40, 5);
  });
});
