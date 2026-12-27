import { describe, expect, it } from 'vitest';

import { HAPP_LENSES } from '@/app/data/happ';
import type { Settings } from '@/app/data/settings-check';

interface Row {
  get: (s: Settings) => unknown;
  set: (s: Settings, value: unknown) => Settings;
}
const row = (name: string) => HAPP_LENSES[`subRoutingRules.${name}`] as Row;
const nothing = { subRoutingRules: '' } as Settings;
const read = (s: Settings) => JSON.parse(String(row('text').get(s))) as Record<string, unknown>;

// It is all one encoded link, so a change to one row could quietly take the others with it.
describe('the rules sent to Happ', () => {
  const mine = row('text').set(
    nothing,
    JSON.stringify({
      Name: '家里用',
      DirectSites: ['a.com'],
      ProxyIp: ['1.1.1.1'],
      DnsHosts: { 'dns.google': '8.8.8.8' },
    }),
  );

  it('change in one list and stay as they were everywhere else', () => {
    const next = row('DirectSites').set(mine, 'a.com\nb.com');
    expect(next.subRoutingRules).toMatch(/^happ:\/\//);
    expect(read(next)).toEqual({ ...read(mine), DirectSites: ['a.com', 'b.com'] });
    expect(read(next)).toMatchObject({ Name: '家里用', DnsHosts: { 'dns.google': '8.8.8.8' } });
  });

  it('are none at all again once the only list is empty', () => {
    const one = row('BlockSites').set(nothing, 'ads.com');
    expect(read(one).BlockSites).toEqual(['ads.com']);
    expect(row('BlockSites').set(one, '')).toEqual(nothing);
  });

  it('go on blocking ads when another set is chosen', () => {
    const china = row('ads').set(row('preset').set(nothing, 'china-direct'), true);
    const iran = row('preset').set(china, 'iran-bypass');
    expect([row('preset').get(iran), row('ads').get(iran)]).toEqual(['iran-bypass', true]);
    expect(row('ads').get(row('ads').set(iran, false))).toBe(false);
  });
});
