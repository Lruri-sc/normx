import { describe, expect, it } from 'vitest';

import {
  freshServer,
  refusal,
  serverTroubles,
  sharedNow,
  wayTroubles,
} from '@/app/data/server-doc';
import type { ServerDoc } from '@/app/data/server-doc';
import type { NodeRecord } from '@/schemas/node';

const server = (more: Partial<ServerDoc> = {}): ServerDoc => ({
  ...freshServer(),
  name: '法兰克福',
  address: 'fra.example.com',
  apiToken: 't',
  ...more,
});
const PINNED = { tlsVerifyMode: 'pin', pinnedCertSha256: 'AB:'.repeat(31) + 'ab' } as const;
const IN_BASE64 = btoa(String.fromCharCode(0xab).repeat(32));
const rows = (more: Partial<ServerDoc>) => Object.keys(serverTroubles(server(more))).sort();

describe('what another server cannot be reached without', () => {
  it('is a token, unless a certificate stands in for it', () => {
    expect(rows({ apiToken: '' })).toEqual(['apiToken']);
    expect(rows({ apiToken: '', tokenOf: server() })).toEqual([]);
    const cleared = server({ apiToken: '', tokenOf: server(), clearApiToken: true });
    expect(serverTroubles(cleared)).toEqual({ apiToken: '请填写令牌' });
    expect(rows({ apiToken: '', tlsVerifyMode: 'mtls' })).toEqual([]);
    expect(rows({ apiToken: '', tlsVerifyMode: 'mtls', scheme: 'http' })).toEqual(['apiToken']);
  });

  // The same answers as provesSameServer on the panel, which refuses what this lets through.
  it.each<[string, Partial<ServerDoc>, Partial<ServerDoc>, boolean]>([
    ['another name', {}, { name: '巴黎', basePath: '/x/' }, false],
    ['another name where nothing is checked', { tlsVerifyMode: 'skip' }, { name: '巴黎' }, false],
    ['the address in capitals', {}, { address: ' FRA.example.com ' }, false],
    ['the address in brackets', { address: '2001:db8::1' }, { address: '[2001:db8::1]' }, false],
    ['another address', {}, { address: 'par.example.com' }, true],
    ['another port', {}, { port: 2054 }, true],
    ['no check any more', {}, { tlsVerifyMode: 'skip' }, true],
    ['no TLS any more', {}, { scheme: 'http', tlsVerifyMode: 'skip' }, true],
    [
      'TLS at last',
      { scheme: 'http', tlsVerifyMode: 'skip' },
      { scheme: 'https', tlsVerifyMode: 'verify' },
      false,
    ],
    ['a check at last', { tlsVerifyMode: 'skip' }, { tlsVerifyMode: 'verify' }, false],
    ['a pin for a server that was checked', {}, PINNED, true],
    ['a pin that was there unused', { ...PINNED, tlsVerifyMode: 'verify' }, PINNED, true],
    ['the same pin elsewhere', PINNED, { ...PINNED, address: 'par.example.com' }, false],
    ['the same pin in base64', PINNED, { ...PINNED, pinnedCertSha256: IN_BASE64 }, false],
    ['another pin', PINNED, { ...PINNED, pinnedCertSha256: 'cd'.repeat(32) }, true],
    ['the certificate of this panel', {}, { tlsVerifyMode: 'mtls' }, false],
  ])('is the token once more after %s: %#', (_, was, now, asks) => {
    const tokenOf = server(was);
    const troubles = serverTroubles(server({ ...was, ...now, apiToken: '', tokenOf }));
    expect(troubles).toEqual(asks ? { apiToken: '地址或证书验证已更改，请重新填写令牌' } : {});
    expect(rows({ ...was, ...now, apiToken: 'its own', tokenOf })).toEqual([]);
  });

  it('is leave to use a private address', () => {
    const near = (address: string) => rows({ address }).includes('allowPrivateAddress');
    expect(['192.168.1.5', 'localhost', '172.20.0.1', '100.64.0.9', '::1'].map(near)).toEqual(
      Array.from({ length: 5 }, () => true),
    );
    expect(['172.32.0.1', '100.128.0.1', '11.0.0.1', 'fd-host.com'].map(near)).toEqual(
      Array.from({ length: 4 }, () => false),
    );
    expect(rows({ address: '10.0.0.1', allowPrivateAddress: true })).toEqual([]);
  });

  it('is a whole fingerprint once one is asked for, in either way of writing it', () => {
    const pin = (pinnedCertSha256: string) => rows({ tlsVerifyMode: 'pin', pinnedCertSha256 });
    expect(pin('')).toEqual(['pinnedCertSha256']);
    expect(pin('ab:cd')).toEqual(['pinnedCertSha256']);
    expect(pin(Array.from({ length: 32 }, () => 'AB').join(':'))).toEqual([]);
    expect(pin(`${'a'.repeat(43)}=`)).toEqual([]);
  });

  // The name can wait: the way there may be tried before the server has one.
  it('is not a name while only the way there is tried', () => {
    expect(wayTroubles(server({ name: '', apiToken: '' }))).toEqual({});
  });
});

describe('the rules shared with another server', () => {
  const node = (more: Partial<NodeRecord>) => ({ id: 7, status: 'online', ...more }) as NodeRecord;

  it('are in sync only when it has the same ones', () => {
    expect(sharedNow(node({ routingHash: 'a' }), 'a')).toBe('已同步');
    expect(sharedNow(node({ routingHash: 'b' }), 'a')).toBe('同步中');
    expect(sharedNow(node({ routingHash: 'b', status: 'offline' }), 'a')).toBe('等待上线');
    expect(sharedNow(node({ routingHash: 'a', routingError: 'x' }), 'a')).toBe('已拒绝');
  });

  it('are refused for reasons the panel can put into words, or in the words of that server', () => {
    expect(refusal(node({ routingError: 'unsupported' }))).toContain('版本过低');
    expect(refusal(node({ routingError: 'boom' }))).toBe('boom');
    expect(refusal(node({}))).toBeUndefined();
  });
});
