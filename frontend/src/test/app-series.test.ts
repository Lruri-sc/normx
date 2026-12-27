import { describe, expect, it } from 'vitest';

import { BITS, BYTES, curve, dotOf, stackTop, WHOLE } from '@/app/ui/series';

const MB = 1024 * 1024;

// The two highest values are hardly ever of the same moment: adding those up leaves half of it empty.
it('leaves room for the two on top of each other where they are highest together', () => {
  const net = { id: 'net', step: 2, last: 0, a: [9, 1, null], b: [1, 7, 4] };
  expect(stackTop(net)).toBe(10);
  expect(stackTop({ ...net, limit: 100 })).toBe(100);
});

describe('the line through what was recorded', () => {
  /** As large as it is drawn: 24 px from one value to the next, and 212 px high. */
  const drawn = (values: number[]) => {
    const line = curve(values);
    return (x: number) => (line(x / 24) / Math.max(...values)) * 212;
  };
  const bend = (y: (x: number) => number, at: number, h: number) =>
    (y(at) - 2 * y(at + h) + y(at + 2 * h)) / h ** 2;

  // A line of 2 px that turns within less than 1 px has a corner on the inside.
  it.each([
    ['a peak out of nowhere', [5, 8, 1700, 6, 9]],
    ['one climb after the other', [0, 100, 110, 1200, 1210, 1700]],
    ['a level top', [0, 0, 1700, 1700, 0, 0]],
  ])('has no corners: %s', (_, values) => {
    const y = drawn(values);
    let tightest = Infinity;
    for (let x = 0; x <= (values.length - 1) * 24 - 0.5; x += 0.25) {
      const slope = (y(x + 0.5) - y(x)) / 0.5;
      tightest = Math.min(tightest, (1 + slope ** 2) ** 1.5 / Math.abs(bend(y, x, 0.25)));
    }
    expect(tightest).toBeGreaterThan(1);
  });

  // The bend changed at once at every value on the way up, and each of them looked like a step.
  it.each([
    ['evenly', [30, 0, 50, 100, 20], [48], 0.05],
    ['steep and level in turns', [0, 100, 110, 1200, 1210, 1700], [48, 72], 0.2],
  ])('goes up in one go: %s', (_, values, places, most) => {
    const y = drawn(values);
    for (const at of places)
      expect(Math.abs(bend(y, at, 0.1) - bend(y, at, -0.1))).toBeLessThan(most);
  });

  it('is straight where what was recorded is', () => {
    const line = curve([0, 10, 20, 30, 40, 50]);
    for (let t = 0; t <= 5; t += 0.1) expect(line(t)).toBeCloseTo(10 * t, 9);
  });

  it('goes through every value, and never past the two it is between', () => {
    const values = [3, 5, 8, 8, 40, 0, 0, 7, 6.5, 1700, 1, 2];
    const line = curve(values);
    expect(values.map((_, i) => line(i))).toEqual(values);
    for (let t = 0; t < values.length - 1; t += 0.01) {
      const ends = [values[Math.floor(t)], values[Math.floor(t) + 1]];
      expect(line(t)).toBeGreaterThanOrEqual(Math.min(...ends) - 1e-9);
      expect(line(t)).toBeLessThanOrEqual(Math.max(...ends) + 1e-9);
    }
  });
});

describe('what one dot stands for', () => {
  it.each([
    ['a speed', 40 * MB, BYTES, 1.5 * MB],
    ['the same speed for whoever reads it in Mbps', 40 * MB, BITS, 15e6 / 8],
    ['the end of a unit, where 1 MB comes next and not 1000 KB', 900 * 1024 * 32, BYTES, MB],
    ['connections, of which there is no half', 40, WHOLE, 2],
    ['fewer than there are rows', 3, WHOLE, 1],
  ])('is a round number: %s', (_, top, grain, dot) => {
    expect(dotOf({ id: 'x', step: 2, last: 0, a: [top, 1], grain }, 32)).toBe(dot);
  });

  // Otherwise the limit would run through the middle of a dot.
  it.each([
    ['with room to spare', 3, 14 / 32],
    ['when it went over', 17.66, 14 / 25],
    ['when all of it is less than one dot', 1000, 1000 / 32],
  ])('leaves a whole number of them below a limit: %s', (_, top, dot) => {
    expect(dotOf({ id: 'x', step: 2, last: 0, a: [top, 1], limit: 14 }, 32)).toBe(dot);
  });
});
