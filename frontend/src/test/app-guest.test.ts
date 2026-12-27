import { describe, expect, it } from 'vitest';

import { deviceOf, guestOf } from '@/app/data/guest';

const NOW = Date.UTC(2026, 5, 15);
const GB = 1024 ** 3;
const visitor = (more: Partial<SubPageData> = {}): SubPageData => ({
  sId: 'abc',
  enabled: true,
  downloadByte: String(3 * GB),
  uploadByte: String(GB),
  totalByte: String(10 * GB),
  expire: String((NOW + 864e5) / 1000),
  subUrl: 'https://a.example/sub/abc',
  subJsonUrl: 'https://a.example/json/abc',
  subClashUrl: '',
  subTitle: '家',
  links: [],
  emails: [],
  ...more,
});

it.each([
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)', 5, 'ios'],
  // An iPad has called itself a Mac since 2019.
  ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5, 'ios'],
  ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 0, 'pc'],
  ['Mozilla/5.0 (Linux; Android 16; Pixel 9)', 5, 'android'],
  ['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 10, 'pc'],
])('tells the device: %s with %d fingers is %s', (agent, touches, device) => {
  expect(deviceOf(agent, touches)).toBe(device);
});

describe('what a visitor sees', () => {
  it('counts both directions, and turns seconds into milliseconds', () => {
    const mine = guestOf(visitor(), NOW);
    expect([mine.used, mine.total, mine.until]).toEqual([4 * GB, 10 * GB, NOW + 864e5]);
    expect(mine.state).toBe('active');
  });

  it.each([
    ['depleted', { downloadByte: String(10 * GB) }],
    ['expired', { expire: String(NOW / 1000 - 1) }],
    ['disabled', { enabled: false }],
    ['unlimited', { totalByte: '0', expire: '0' }],
  ])('%s', (state, more) => {
    expect(guestOf(visitor(more), NOW).state).toBe(state);
  });

  // Apps are given a date for it all the same, a new one each day.
  it('goes by the length of a term that starts with the first connection', () => {
    const mine = guestOf(visitor({ firstUseTerm: 30 * 86400 }), NOW);
    expect(mine.until).toBe(-30 * 864e5);
    expect(mine.state).toBe('active');
  });

  it('hands out the format the page was opened as, or the usual one if that is off', () => {
    const as = (subFormat: SubPageData['subFormat']) => guestOf(visitor({ subFormat }), NOW).link;
    expect(as('json')).toBe('https://a.example/json/abc');
    expect(as('clash')).toBe('https://a.example/sub/abc');
  });

  it('offers a file for a tunnel, and none for the rest', () => {
    const wg = 'wireguard://cHJpdg==@1.2.3.4:51820?publickey=cHVi&address=10.0.0.2/32#home';
    const mine = guestOf(visitor({ links: [wg, 'vless://x@y:443#web'] }), NOW);
    expect(mine.ways.map((w) => w.conf?.includes('[Interface]') ?? false)).toEqual([true, false]);
    expect(mine.ways.map((w) => w.id)).toEqual(['way-0', 'way-1']);
  });

  // The address comes from the panel’s settings and is a link on a public page.
  it('does not link to anything that would run', () => {
    const support = (subSupportUrl: string) => guestOf(visitor({ subSupportUrl }), NOW).support;
    expect(support('javascript:alert(1)')).toBe('');
    expect(support('https://t.me/someone')).toBe('https://t.me/someone');
  });
});
