import { describe, expect, it } from 'vitest';

import { troubles } from '@/app/data/people';
import type { PersonDoc } from '@/app/data/people';
import { buildAmneziaWGClientConfig } from '@/lib/clients/amneziawg-config';
import { genAmneziaWGConfig } from '@/lib/xray/inbound-link';
import { buildWireguardClientConfig } from '@/lib/clients/wireguard-config';
import { ClientRecordSchema } from '@/schemas/client';
import type { ClientRecord, InboundOption } from '@/schemas/client';
import type { AmneziawgInboundSettings } from '@/schemas/protocols/inbound/amneziawg';

const awgInbound = {
  id: 17,
  tag: 'awg-17',
  protocol: 'amneziawg',
  port: 51820,
  awgServer: { publicKey: 'serverPubKey==', jc: 4, jmin: 40, jmax: 100, s1: 30, s2: 90 },
} as unknown as InboundOption;

const baseClient = {
  email: 'peer-1',
  privateKey: 'clientPrivKey==',
  allowedIPs: '10.8.1.2/32',
  keepAlive: 25,
} as unknown as ClientRecord;

describe('AWG keepalive range', () => {
  it('accepts range-valued API records while preserving legacy numeric values', () => {
    expect(ClientRecordSchema.parse({ email: 'peer-1', keepAlive: '15-25' }).keepAlive).toBe(
      '15-25',
    );
    expect(ClientRecordSchema.parse({ email: 'legacy', keepAlive: 70000 }).keepAlive).toBe(70000);
    expect(ClientRecordSchema.safeParse({ email: 'bad', keepAlive: '15-65536' }).success).toBe(
      false,
    );
    expect(ClientRecordSchema.safeParse({ email: 'bad', keepAlive: '015-25' }).success).toBe(false);
    expect(ClientRecordSchema.safeParse({ email: 'bad', keepAlive: '25-15' }).success).toBe(false);
    expect(ClientRecordSchema.parse({ email: 'peer-1', keepAlive: '0-65535' }).keepAlive).toBe(
      '0-65535',
    );
  });

  it('writes the exact range to a native AmneziaWG profile', () => {
    const conf = buildAmneziaWGClientConfig(
      { ...baseClient, keepAlive: '15-25' } as unknown as ClientRecord,
      awgInbound,
      'awg.example.test',
    );
    expect(conf).toContain('PersistentKeepalive = 15-25');
  });

  it('writes the exact range to an AmneziaWG share profile', () => {
    const settings = {
      server: { publicKey: 'serverPubKey==', jc: 4, jmin: 40, jmax: 100, s1: 30, s2: 90 },
      clients: [
        {
          email: 'peer-1',
          privateKey: 'clientPrivKey==',
          allowedIPs: ['10.8.1.2/32'],
          keepAlive: '15-25',
        },
      ],
    } as unknown as AmneziawgInboundSettings;
    const conf = genAmneziaWGConfig({
      settings,
      address: 'awg.example.test',
      port: 51820,
      remark: 'peer-1',
      peerIndex: 0,
    });
    expect(conf).toContain('PersistentKeepalive = 15-25');
  });

  it('never exports a range into a plain WireGuard profile', () => {
    const conf = buildWireguardClientConfig(
      { ...baseClient, keepAlive: '15-25' } as unknown as ClientRecord,
      { id: 18, tag: 'wg-18', protocol: 'wireguard', port: 51821 } as unknown as InboundOption,
      'wg.example.test',
    );
    expect(conf).toContain('PrivateKey = clientPrivKey==');
    expect(conf).toContain('Endpoint = wg.example.test:51821');
    expect(conf).not.toContain('PersistentKeepalive');
  });
});

describe('the keepalive somebody types', () => {
  const typed = async (keepAlive: number | string, was?: number | string) => {
    const doc = (value: number | string) =>
      ({ client: { email: 'peer-1', keepAlive: value }, links: [] }) as unknown as PersonDoc;
    return (await troubles(doc(keepAlive), was === undefined ? undefined : doc(was))).beat;
  };

  it.each([0, 25, 65535, '15-25', '0-65535'])('takes %s', async (value) => {
    expect(await typed(value)).toBeUndefined();
  });

  it.each([65536, '25-15', '15-65536', '015-25', 'often'])('refuses %s', async (value) => {
    expect(await typed(value)).toContain('65535');
  });

  // Older panels stored whatever was typed; that must not stop somebody from changing the rest.
  it('leaves an old value alone until it is changed', async () => {
    expect(await typed(70000, 70000)).toBeUndefined();
    expect(await typed(70001, 70000)).toContain('65535');
  });
});
