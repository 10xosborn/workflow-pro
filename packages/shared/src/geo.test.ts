import { describe, expect, it } from '@jest/globals';

import { bearingDegrees, distanceMetres, pinCapture, type Fix } from './geo.ts';

// A plot near Kasoa, and points a known distance from it: a thousandth of a degree of latitude is
// 111.2 m anywhere, and of longitude 111.2 m times the cosine of the latitude.
const plot = { lat: 5.5345, lng: -0.4168 };
const north = (metres: number) => ({ lat: plot.lat + metres / 111_195.08, lng: plot.lng });
const east = (metres: number) => ({ lat: plot.lat, lng: plot.lng + metres / (111_195.08 * Math.cos((plot.lat * Math.PI) / 180)) });

describe('distance and bearing', () => {
  it("measures a site's distances to the metre", () => {
    expect(distanceMetres(plot, north(18))).toBeCloseTo(18, 1);
    expect(distanceMetres(plot, east(140))).toBeCloseTo(140, 0);
    expect(distanceMetres(plot, plot)).toBe(0);
  });

  it('is the same either way', () => {
    expect(distanceMetres(north(31), plot)).toBeCloseTo(distanceMetres(plot, north(31)), 9);
  });

  it('gives the bearing clockwise from north', () => {
    expect(bearingDegrees(plot, north(50))).toBeCloseTo(0, 3);
    expect(bearingDegrees(plot, east(50))).toBeCloseTo(90, 3);
    expect(bearingDegrees(north(50), plot)).toBeCloseTo(180, 3);
    expect(bearingDegrees(east(50), plot)).toBeCloseTo(270, 3);
  });
});

describe('the pin capture', () => {
  const fix = (point: { lat: number; lng: number }, accuracy: number): Fix => ({ ...point, accuracy });

  it('keeps readings of 10 m or better and needs 3 of them', () => {
    const result = pinCapture([fix(plot, 4), fix(north(2), 6), fix(east(2), 8), fix(north(40), 25)]);
    expect(result).toMatchObject({ ok: true, fixes: 3, medianAccuracy: 6 });
  });

  it('weights each reading by the inverse square of its accuracy', () => {
    // A 3 m reading at the plot and a 9 m one 10 m north, twice: the pin sits a tenth of the way north.
    const result = pinCapture([fix(plot, 3), fix(north(10), 9), fix(plot, 3), fix(north(10), 9)]);
    if (!result.ok) throw new Error('expected a pin');
    expect(distanceMetres(plot, result.point)).toBeCloseTo(1, 1);
    expect(result.medianAccuracy).toBe(6);
  });

  it('reports the median accuracy to a tenth of a metre', () => {
    const result = pinCapture([fix(plot, 2.34), fix(plot, 5.66), fix(plot, 9.9)]);
    expect(result).toMatchObject({ ok: true, medianAccuracy: 5.7 });
  });

  it('fails with fewer than 3 good readings, saying how many and the best seen', () => {
    expect(pinCapture([fix(plot, 12), fix(plot, 9), fix(plot, 30), fix(plot, 7)])).toEqual({ ok: false, goodFixes: 2, bestAccuracy: 7 });
    expect(pinCapture([])).toEqual({ ok: false, goodFixes: 0, bestAccuracy: null });
  });

  it('ignores readings the phone could not have taken', () => {
    const result = pinCapture([fix(plot, 4), fix(plot, 4), fix({ lat: 95, lng: 0 }, 2), fix(plot, Number.NaN), fix(plot, -1)]);
    expect(result).toEqual({ ok: false, goodFixes: 2, bestAccuracy: 4 });
  });
});
