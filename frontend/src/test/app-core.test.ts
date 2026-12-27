import { describe, expect, it } from 'vitest';

import type { CoreDoc } from '@/app/data/core';
import { coreTroubles } from '@/app/data/core-check';
import { coreSheet } from '@/app/pages/prefs/core';
import type { Sheet } from '@/app/ui/sheet';

// The core either stops over these or, for the pool, says so only when it is about to start.
describe('a number the core would not start with', () => {
  const rows = (xray: object) =>
    Object.keys(
      coreTroubles({ xray, testUrl: '', shared: { rules: [], nodeIds: [] } } as unknown as CoreDoc),
    );

  it('in how long it waits and how much it buffers', () => {
    const level = (settings: object) => rows({ policy: { levels: { 0: settings } } });
    expect(level({ handshake: 4, connIdle: 0, bufferSize: -1 })).toEqual([]);
    expect(level({ handshake: -1, bufferSize: 1.5 })).toEqual([
      'xray.policy.levels.0.handshake',
      'xray.policy.levels.0.bufferSize',
    ]);
  });

  it('and says so on the row that shows the number', () => {
    const found = coreTroubles({
      xray: { policy: { levels: { 0: { handshake: -1 } } } },
    } as unknown as CoreDoc);
    const sheet = { problem: (key: string) => found[key] } as Sheet<CoreDoc>;
    expect(coreSheet(sheet).problem('policy.handshake')).toBe('请输入不小于 0 的整数');
    expect(coreSheet(sheet).problem('policy.connIdle')).toBeUndefined();
  });

  it('in how it asks a DNS server', () => {
    const server = (settings: object) =>
      rows({ dns: { servers: ['1.1.1.1', { address: '8.8.8.8', ...settings }] } });
    expect(server({ port: 5353, clientIP: 'fd00::1', expectedIPs: ['geoip:cn', '*'] })).toEqual([]);
    expect([server({ port: 70000 }), server({ timeoutMs: -1 })]).toEqual([
      ['xray.dns.servers.1.port'],
      ['xray.dns.servers.1.timeoutMs'],
    ]);
    const lists = { expectedIPs: ['cn'], unexpectedIPs: ['10.0.0'] };
    expect(server({ clientIP: 'me.example', ...lists })).toEqual([
      'xray.dns.servers.1.clientIP',
      'xray.dns.servers.1.expectedIPs',
      'xray.dns.servers.1.unexpectedIPs',
    ]);
    expect(rows({ dns: { clientIp: 'me.example' } })).toEqual(['xray.dns.clientIp']);
  });

  it('in a DNS script next to what only works without one', () => {
    const dns = {
      script: 'dns.lua',
      disableFallback: true,
      servers: [{ address: '1.1.1.1', domains: ['a.com'], finalQuery: false }],
    };
    expect(rows({ dns })).toEqual(['xray.dns.disableFallback', 'xray.dns.servers.0.domains']);
    expect(rows({ dns: { ...dns, script: '' } })).toEqual([]);
  });

  it('in where its own numbers can be read', () => {
    const metrics = (listen: string) => rows({ metrics: { listen } });
    expect([metrics('127.0.0.1:11111'), metrics(':11111'), metrics('11111')]).toEqual([
      [],
      [],
      ['xray.metrics.listen'],
    ]);
  });

  it('in a pool of made-up addresses bigger than its range', () => {
    const pool = (ipPool: string, poolSize: number) => rows({ fakedns: [{ ipPool, poolSize }] });
    expect([pool('198.18.0.0/15', 131071), pool('fc00::/18', 65535)]).toEqual([[], []]);
    expect([pool('198.18.0.0/15', 131072), pool('198.18.0.0/15', 0)]).toEqual([
      ['xray.fakedns.0.poolSize'],
      ['xray.fakedns.0.poolSize'],
    ]);
  });
});
