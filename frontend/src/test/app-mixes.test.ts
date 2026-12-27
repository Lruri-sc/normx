import { describe, expect, it } from 'vitest';

import { bodyOf, mixTroubles, newMix } from '@/app/data/mixes';
import type { Mix } from '@/app/data/mixes';

const mix = (more: Partial<Mix> = {}): Mix => ({ ...newMix([1, 2], '自动选择'), ...more });

describe('what is sent for a group in a subscription', () => {
  // The server replaces the whole row: anything left over would come back to life later.
  it('drops what the way of choosing has no use for', () => {
    const all = { weights: { w1: 0.5 as const }, url: 'https://a.example/', every: 300 as const };
    const how = (strategy: Mix['strategy']) => Object.keys(bodyOf(mix({ ...all, strategy })));
    expect(how('random')).not.toContain('observatory');
    expect(how('random')).not.toContain('memberWeights');
    expect(how('leastPing')).toContain('observatory');
    expect(how('leastPing')).not.toContain('memberWeights');
    expect(how('leastLoad')).toEqual(expect.arrayContaining(['observatory', 'memberWeights']));
  });

  it('writes only weights that differ, and only for entrances still in it', () => {
    const m = mix({ strategy: 'leastLoad', weights: { w1: 1, w2: 0.5, w9: 3 } });
    expect(bodyOf(m).memberWeights).toBe('{"2":0.5}');
  });

  it('leaves the test to the common settings unless it has its own', () => {
    expect(bodyOf(mix()).observatory).toBeUndefined();
    expect(bodyOf(mix({ every: 300 })).observatory).toBe('{"interval":"300s"}');
  });
});

it('says what is wrong beside its own row, and only where it applies', () => {
  const bad = mixTroubles([
    mix({ remark: ' ', inboundIds: [], every: 30 }),
    mix({ strategy: 'random', every: 30, url: 'nope' }),
    mix({ strategy: 'leastLoad', weights: { w1: -1, w9: -1 }, sampling: 2000 }),
  ]);
  expect(Object.keys(bad).sort()).toEqual([
    'mixes.0.every',
    'mixes.0.inboundIds',
    'mixes.0.remark',
    'mixes.2.sampling',
    'mixes.2.weights.w1',
  ]);
});
