import { describe, expect, it } from 'vitest';

import { added, beyond, isIp, isNetwork, rising, span, whole } from '@/app/data/checks';

const said = (value: unknown, ...range: Parameters<typeof whole>) =>
  beyond({ n: value }, { n: whole(...range) }).n ?? '';

describe('a number out of its range', () => {
  it('takes both ends, and nothing between two whole numbers', () => {
    expect([4, 120].map((n) => said(n, 4, 120))).toEqual(['', '']);
    expect([3, 121, 5.5].map((n) => said(n, 4, 120))).toEqual(
      Array(3).fill('请输入 4 到 120\u00a0之间的整数'),
    );
    expect(said(0, 1)).toBe('请输入不小于 1 的整数');
  });

  // Emptying a row the server had a number in sends 0, which some places read as "not set".
  it('lets a 0 through only where it means not set', () => {
    expect(said(0, 4, 120)).not.toBe('');
    expect(said(0, 4, 120, 0)).toBe('');
    expect([undefined, null, ''].map((v) => said(v, 4, 120))).toEqual(['', '', '']);
  });

  it('may be two with a dash between, in either order only where the core sorts them', () => {
    const two = (value: unknown, limit = span(1)) => 'n' in beyond({ n: value }, { n: limit });
    expect(['7', '50-150', '150-50', 7].map((v) => two(v))).toEqual(Array(4).fill(false));
    expect(['x', '1-', '1-2-3', '0-5'].map((v) => two(v))).toEqual(Array(4).fill(true));
    expect([two('50-150', rising()), two('150-50', rising())]).toEqual([false, true]);
    expect([two('-1', span(-1)), two('-1', span())]).toEqual([false, true]);
  });

  it('is found in every item of a list, under its own place', () => {
    const doc = { peers: [{ beat: 25 }, { beat: 70000 }, {}], byId: { w7: { beat: -1 } } };
    const limit = whole(0, 65535);
    expect(Object.keys(beyond(doc, { 'peers.*.beat': limit, 'byId.*.beat': limit }))).toEqual([
      'peers.1.beat',
      'byId.w7.beat',
    ]);
    expect(beyond({}, { 'peers.*.beat': limit })).toEqual({});
  });

  it('is left alone when it was there before', () => {
    const check = (doc: object) => beyond(doc, { a: whole(1, 9), b: whole(1, 9) });
    expect(Object.keys(added(check({ a: 50, b: 60 }), check({ a: 50, b: 5 })))).toEqual(['b']);
  });
});

it('takes an address the way the server reads it', () => {
  expect(['10.0.0.1', '::1', 'fd86:ea04::7', '::ffff:1.2.3.4'].map(isIp)).toEqual(
    Array(4).fill(true),
  );
  expect(['10.0.0.256', '10.0.0.01', '1::2::3', 'a.com:443', ''].map(isIp)).toEqual(
    Array(5).fill(false),
  );
  expect(
    ['10.0.0.0/8', 'fd00::/64', '10.0.0.0/33', '10.0.0.0', '10.0.0.0/'].map(isNetwork),
  ).toEqual([true, true, false, false, false]);
});
