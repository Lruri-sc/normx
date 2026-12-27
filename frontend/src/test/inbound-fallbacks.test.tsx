import { describe, expect, it } from 'vitest';

import type { Entry } from '@/app/data/entries';
import { fallTo } from '@/app/pages/entry/fallbacks';

const taken = (streamSettings: Record<string, unknown>) => {
  const { alpn, path, name } = fallTo({ id: 5, port: 8443, streamSettings } as unknown as Entry);
  return { alpn, path, name };
};

// The core compares alpn with the one negotiated protocol and never looks up a path in HTTP/2.
describe('what tells the traffic of another entrance apart', () => {
  it('routes a gRPC entrance by h2, its service name is not a path', () => {
    expect(taken({ network: 'grpc', grpcSettings: { serviceName: 'GunService' } })).toEqual({
      alpn: 'h2',
      path: '',
      name: '',
    });
  });

  it('takes a single ALPN and leaves a list open', () => {
    const ws = { network: 'ws', security: 'tls', wsSettings: { path: '/ws' } };
    const tls = (alpn: string[]) => ({ ...ws, tlsSettings: { serverName: 'a.example', alpn } });
    const rest = { path: '/ws', name: 'a.example' };
    expect(taken(tls(['http/1.1']))).toEqual({ ...rest, alpn: 'http/1.1' });
    expect(taken(tls(['h2', 'http/1.1']))).toEqual({ ...rest, alpn: '' });
  });

  it.each(['ws', 'httpupgrade', 'xhttp'])('goes by the path of a %s entrance', (network) => {
    expect(taken({ network, [`${network}Settings`]: { path: '/child' } }).path).toBe('/child');
  });
});
