import { describe, expect, it } from 'vitest';

import { gridOf } from '@/app/data/server';
import { lineOf } from '@/app/ui/series';

const at = (t: number, v: number) => ({ t, v });
/** The last few of the sixty places, oldest first. */
const tail = (points: { t: number; v: number }[], step: number, n: number) =>
  gridOf('net/live', [points], step)?.a.slice(-n);

describe('the picture of what was recorded', () => {
  // A server under load is late with a sample or two. That is no reason for a broken line.
  it('goes straight on over the few seconds in which a busy server took no note', () => {
    expect(tail([at(1000, 10), at(1006, 40), at(1008, 20)], 2, 5)).toEqual([10, 20, 30, 40, 20]);
  });

  it('stays empty where there was nobody to take notes', () => {
    const down = tail([at(1000, 10), at(1014, 24)], 2, 8);
    expect(down).toEqual([10, null, null, null, null, null, null, 24]);
    expect(tail([at(6000, 10), at(6120, 30)], 60, 3)).toEqual([10, null, 30]);
  });

  // Each note is drawn half a step to either side, and nobody knows which way it went from there.
  it('keeps its height right up to the edge of a hole', () => {
    expect(lineOf([null, null, 99])(1.6)).toBe(99);
    expect(lineOf([99, null, null])(0.4)).toBe(99);
    const both = lineOf([20, 40, null, null, null, 80, 10]);
    expect([both(1), both(1.4), both(4.6), both(5)]).toEqual([40, 40, 80, 80]);
    expect(both(5.5)).toBeCloseTo(45);
  });

  it('does not make up what came before the first note', () => {
    const nearlyFull = Array.from({ length: 58 }, (_, i) => at(1000 + i * 2, 10));
    expect(tail(nearlyFull, 2, 60)?.slice(0, 3)).toEqual([null, null, 10]);
  });
});
