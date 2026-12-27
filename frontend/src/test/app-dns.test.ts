import { describe, expect, it } from 'vitest';

import type { CoreDoc, Template } from '@/app/data/core';
import { dnsNow, dnsSheet, hosts, POOLS, poolSheet, RESOLVERS, serverSheet } from '@/app/data/dns';
import { shaped } from '@/app/ui/lens';
import { getIn, setIn } from '@/app/ui/path';
import { inside } from '@/app/ui/sheet';
import type { Sheet } from '@/app/ui/sheet';

/** The core config as a sheet, with what the server had kept apart. */
function core(xray: object) {
  const doc = { xray } as unknown as CoreDoc;
  let now: unknown = doc;
  const sheet = {
    id: 'core',
    now: doc,
    get: (key: string) => getIn(now, key),
    was: (key: string) => getIn(doc, key),
    put: (key: string, value: unknown) => void (now = setIn(now, key, value)),
    putAll: (_: string, values: Record<string, unknown>) => {
      for (const [key, value] of Object.entries(values)) now = setIn(now, key, value);
    },
    edit: () => undefined,
    problem: () => undefined,
  } as unknown as Sheet<CoreDoc>;
  return { sheet, xray: () => (now as { xray: Record<string, unknown> }).xray };
}

describe('choosing whose DNS to use', () => {
  it('writes the block with the tag rules know it by, and takes it back whole', () => {
    const { sheet, xray } = core({ log: {} });
    const at = dnsSheet(sheet);
    at.put('servers', ['1.1.1.1']);
    expect(xray().dns).toEqual({
      tag: 'dns_inbound',
      queryStrategy: 'UseIP',
      servers: ['1.1.1.1'],
    });
    // Back to where it started must not count as a change, so no empty block may stay behind.
    at.put('servers', undefined);
    expect(xray()).toEqual({ log: {} });
  });

  it('leaves a block that was there to its owner, down to the missing tag', () => {
    const { sheet, xray } = core({ dns: { servers: ['8.8.8.8'] } });
    dnsSheet(sheet).put('servers', ['1.1.1.1']);
    expect(xray().dns).toEqual({ servers: ['1.1.1.1'] });
  });

  it('goes back to a block that says next to nothing instead of dropping it', () => {
    const dns = { tag: 'dns_inbound', queryStrategy: 'UseIP' };
    const { sheet, xray } = core({ dns });
    dnsSheet(sheet).put('servers', ['1.1.1.1']);
    dnsSheet(sheet).put('servers', undefined);
    expect(xray()).toEqual({ dns });
  });

  it('knows a well-known one only when all of it is there', () => {
    const quad = RESOLVERS.find((r) => r.name[0] === 'AdGuard' && r.safe);
    const now = (servers: unknown[]) => dnsNow({ dns: { servers } } as unknown as Template);
    expect(now(quad?.servers ?? []).known).toBe(quad);
    expect(now([quad?.servers[0]]).known).toBeUndefined();
  });

  it('counts the ones that can be read on the way', () => {
    const servers = [
      '1.1.1.1',
      'https://dns.google/dns-query',
      'localhost',
      { address: 'tcp://9.9.9.9' },
    ];
    expect(dnsNow({ dns: { servers } } as unknown as Template).plain).toBe(2);
  });
});

describe('one server of several', () => {
  const second = (server: unknown) => {
    const { sheet, xray } = core({ dns: { servers: ['8.8.8.8', server] } });
    const own = serverSheet(inside(sheet as unknown as Sheet, 'xray.dns.servers.1'));
    return { own, now: () => (xray().dns as { servers: unknown[] }).servers[1] };
  };

  // The core reads bare text differently: as an object it stops falling back to the next one.
  it('stays bare text until more than the address is said about it', () => {
    const { own, now } = second('1.1.1.1');
    own.put('address', '9.9.9.9');
    expect(now()).toBe('9.9.9.9');
    own.put('domains', ['a.com']);
    expect(now()).toEqual({ address: '9.9.9.9', domains: ['a.com'] });
    own.put('domains', undefined);
    expect(now()).toBe('9.9.9.9');
  });

  it('keeps a port of its own, and not the usual one', () => {
    const { own, now } = second('1.1.1.1');
    own.put('port', 5353);
    expect(now()).toEqual({ address: '1.1.1.1', port: 5353 });
    own.put('port', 53);
    expect(now()).toBe('1.1.1.1');
  });
});

describe('names that always lead to the same place', () => {
  it('come back the way they were typed', () => {
    const text = 'nas.home 192.168.1.10\ngoogle.com 1.1.1.1 1.0.0.1';
    const stored = { 'nas.home': '192.168.1.10', 'google.com': ['1.1.1.1', '1.0.0.1'] };
    expect(hosts.write(text, undefined)).toEqual(stored);
    expect(hosts.read(stored)).toBe(text);
  });

  it('are not written while their address is missing', () => {
    expect(hosts.write('nas.home', undefined)).toBeUndefined();
  });
});

describe('the pool of made-up addresses', () => {
  const old = { ipPool: '198.18.0.0/15', poolSize: 65535 };

  it('can be changed in the older form too, where there is only one', () => {
    const { sheet, xray } = core({ fakedns: old });
    poolSheet(shaped(sheet as unknown as Sheet, POOLS), 0).put('poolSize', 100);
    expect(xray().fakedns).toEqual([{ ...old, poolSize: 100 }]);
  });

  it('is gone altogether once the last one is', () => {
    const { sheet, xray } = core({ fakedns: [old] });
    shaped(sheet as unknown as Sheet, POOLS).put('pools', []);
    expect(xray()).toEqual({});
  });
});
