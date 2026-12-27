import { describe, expect, it } from 'vitest';

import { isTestable } from '@/app/data/exits';
import type { Exit } from '@/app/data/exits';

// The test is offered by this gate alone: a spelling the core resolves but the gate
// misses reports the panel host's own reachability as a tunnel.
const exit = (protocol: string, tag = 'probe'): Exit => ({
  id: tag,
  tag,
  from: 'own',
  at: 0,
  raw: { tag, protocol } as Exit['raw'],
});

describe('isTestable', () => {
  it.each(['Freedom', 'FREEDOM', 'fReEdOm'])('never offers it for %s', (protocol) => {
    expect(isTestable(exit(protocol))).toBe(false);
  });

  it.each(['DNS', 'Dns'])('never offers it for %s', (protocol) => {
    expect(isTestable(exit(protocol))).toBe(false);
  });

  it.each(['Blackhole', 'BLACKHOLE', 'Loopback'])('never offers it for %s', (protocol) => {
    expect(isTestable(exit(protocol))).toBe(false);
  });

  it.each(['vless', 'VMess', 'Trojan', 'Socks'])('offers it for %s', (protocol) => {
    expect(isTestable(exit(protocol))).toBe(true);
  });
});
