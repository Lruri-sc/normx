import { describe, expect, it } from 'vitest';

import { buildSubApps, resolveSubStatus } from '@/lib/sub/sub-page-model';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 8, 15, 12, 0, 0);

describe('resolveSubStatus', () => {
  const base = { enabled: true, usedByte: 10, totalByte: 100, expireMs: NOW + DAY };

  it.each([
    // The panel pauses whoever has run out by itself, so a pause alone says nothing about why.
    ['ended, not paused', { ...base, enabled: false, expireMs: NOW - DAY }, 'expired'],
    ['used up, not paused', { ...base, enabled: false, usedByte: 100 }, 'depleted'],
    ['paused with days and data left', { ...base, enabled: false }, 'disabled'],
    ['expired at the expiry instant', { ...base, expireMs: NOW }, 'expired'],
    ['expired beats depleted', { ...base, usedByte: 100, expireMs: NOW - DAY }, 'expired'],
    ['depleted once usage reaches the quota', { ...base, usedByte: 100 }, 'depleted'],
    [
      'unlimited with neither quota nor expiry',
      { ...base, totalByte: 0, expireMs: 0 },
      'unlimited',
    ],
    ['active without quota but with a future expiry', { ...base, totalByte: 0 }, 'active'],
    ['active inside quota and before expiry', base, 'active'],
  ] as const)('%s', (_name, input, want) => {
    expect(resolveSubStatus(input, NOW)).toBe(want);
  });
});

describe('buildSubApps', () => {
  const subUrl = 'https://sub.example.com/sub/abc';
  const encSub = encodeURIComponent(subUrl);
  const sub = { subUrl, sId: 'abc', subTitle: 'Nova Net' };

  it('offers Android and iOS app lists only', () => {
    expect(Object.keys(buildSubApps(sub))).toEqual(['android', 'ios']);
  });

  it('gives every Android app a one-tap import link', () => {
    expect(buildSubApps(sub).android).toEqual([
      { name: 'V2Box', url: `v2box://install-sub?url=${encSub}&name=abc` },
      { name: 'V2RayNG', url: `v2rayng://install-config?url=${encSub}` },
      { name: 'V2RayTun', url: `v2raytun://import/${subUrl}` },
      { name: 'Happ', url: `happ://add/${subUrl}` },
      { name: 'Incy', url: `incy://add/${subUrl}` },
    ]);
  });

  it('gives every iOS app a one-tap import link', () => {
    const rocket = Buffer.from(`${subUrl}?flag=shadowrocket`).toString('base64');
    expect(buildSubApps(sub).ios).toEqual([
      { name: 'Shadowrocket', url: `shadowrocket://add/sub://${rocket}?remark=Nova%20Net` },
      { name: 'V2Box', url: `v2box://install-sub?url=${encSub}&name=abc` },
      { name: 'Streisand', url: `streisand://import/${encSub}` },
      { name: 'V2RayTun', url: `v2raytun://import/${subUrl}` },
      { name: 'Happ', url: `happ://add/${subUrl}` },
      { name: 'Incy', url: `incy://add/${subUrl}` },
    ]);
  });

  it('appends flag=shadowrocket with & when the subscription URL already has a query', () => {
    const withQuery = { ...sub, subUrl: `${subUrl}?token=1` };
    const rocket = Buffer.from(`${subUrl}?token=1&flag=shadowrocket`).toString('base64');
    expect(buildSubApps(withQuery).ios[0].url).toBe(
      `shadowrocket://add/sub://${rocket}?remark=Nova%20Net`,
    );
  });
});
