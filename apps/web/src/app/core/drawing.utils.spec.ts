import {
  DRAWING_CANVAS_SIZE,
  MAX_DRAWING_LAYERS,
  roundCoord,
  simplifyFlatPoints,
} from './drawing.utils';

describe('drawing.utils', () => {
  it('uses 1080px square canvas and max 5 layers', () => {
    expect(DRAWING_CANVAS_SIZE).toBe(1080);
    expect(MAX_DRAWING_LAYERS).toBe(5);
  });

  it('rounds coordinates to 1 decimal place', () => {
    expect(roundCoord(123.456)).toBe(123.5);
    expect(roundCoord(0.04)).toBe(0);
  });

  it('simplifies dense points while preserving start and end coordinates', () => {
    const dense = [
      10, 10,
      10.5, 10.5,
      11, 11,
      20, 10,
      20.2, 10.1,
      35, 25,
    ];
    const simplified = simplifyFlatPoints(dense, 3);
    expect(simplified[0]).toBe(10);
    expect(simplified[1]).toBe(10);
    expect(simplified[simplified.length - 2]).toBe(35);
    expect(simplified[simplified.length - 1]).toBe(25);
    expect(simplified.length).toBeLessThan(dense.length);
  });
});
