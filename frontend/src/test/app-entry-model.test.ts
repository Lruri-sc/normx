import { describe, expect, it } from 'vitest';

import {
  autoTag,
  carry,
  encrypt,
  kindOf,
  newValues,
  securitiesOf,
  takesFalls,
  turnInto,
  valuesOf,
} from '@/app/data/entry/model';
import type { Stream, Values } from '@/app/data/entry/model';
import { getIn, setIn } from '@/app/ui/path';

const vless = (stream: Stream): Values => ({ ...newValues('vless', 443), streamSettings: stream });
const reality: Stream = {
  network: 'tcp',
  security: 'reality',
  tcpSettings: { header: { type: 'none' } },
  realitySettings: { target: 'www.apple.com:443', privateKey: 'old' },
  sockopt: { mark: 7 },
};

describe('changing the transport', () => {
  it('drops an encryption the new transport cannot carry', () => {
    const next = carry(vless(reality), 'ws');
    expect(next.security).toBe('none');
    expect(next).not.toHaveProperty('realitySettings');
    expect(next).not.toHaveProperty('tcpSettings');
    expect(next.sockopt).toEqual({ mark: 7 });
  });

  it('keeps an encryption the new transport can carry', () => {
    const next = carry(vless(reality), 'xhttp');
    expect(next.security).toBe('reality');
    expect(getIn(next, 'realitySettings.privateKey')).toBe('old');
  });

  it('stops TLS from offering h2 to a WebSocket', () => {
    const tls: Stream = { network: 'tcp', security: 'tls', tlsSettings: { alpn: ['h2'] } };
    expect(getIn(carry(vless(tls), 'ws'), 'tlsSettings.alpn')).toEqual(['http/1.1']);
  });

  it('wraps mKCP for old peers and takes the wrapper off again on the way out', () => {
    const kcp = carry(vless({ network: 'tcp', security: 'none' }), 'kcp');
    expect(getIn(kcp, 'finalmask.udp.0.type')).toBe('mkcp-legacy');
    const back = carry(vless(kcp), 'grpc');
    expect(back).not.toHaveProperty('finalmask');
  });

  it('gives back exactly what the server has when it returns to the old transport', () => {
    const away = carry(vless(reality), 'ws', reality);
    expect(carry(vless(away), 'tcp', reality)).toEqual(reality);
  });

  it('leaves the address of the storage API behind with XDRIVE', () => {
    const drive: Stream = { network: 'xdrive', security: 'none', address: '1.1.1.1', port: 443 };
    const next = carry(vless(drive), 'tcp');
    expect(next).not.toHaveProperty('address');
    expect(next).not.toHaveProperty('port');
  });
});

describe('changing the encryption', () => {
  it('gives back the certificate the server has', () => {
    const was: Stream = {
      network: 'tcp',
      security: 'tls',
      tlsSettings: { serverName: 'a.com', certificates: [{ certificateFile: '/a' }] },
    };
    const away = encrypt(vless(was), 'reality', was);
    expect(away).not.toHaveProperty('tlsSettings');
    expect(encrypt(vless(away), 'tls', was)).toEqual(was);
  });

  it('fills both halves of the key pair into a new REALITY', () => {
    const pair = { privateKey: 'P', publicKey: 'Q' };
    const next = encrypt(vless({ network: 'tcp', security: 'none' }), 'reality', undefined, pair);
    expect(getIn(next, 'realitySettings.privateKey')).toBe('P');
    expect(getIn(next, 'realitySettings.settings.publicKey')).toBe('Q');
    expect(getIn(next, 'realitySettings.settings.spiderX')).toMatch(/^\/\w{15}$/);
  });

  it('does not offer REALITY to Shadowsocks until UDP is off', () => {
    const v = newValues('shadowsocks', 443);
    expect(securitiesOf(v)).toEqual(['tls', 'none']);
    expect(securitiesOf(setIn(v, 'settings.network', 'tcp') as Values)).toContain('reality');
  });
});

describe('an entrance as the page edits it', () => {
  const row = (extra: object) => ({
    protocol: 'vless',
    port: 443,
    settings: { decryption: 'none' },
    streamSettings: { network: 'tcp', security: 'none' },
    ...extra,
  });

  it('hides a tag the panel made, and shows one somebody wrote', () => {
    const made = autoTag(valuesOf(row({ tag: '' })));
    expect(valuesOf(row({ tag: made })).tag).toBe('');
    expect(valuesOf(row({ tag: 'my-door' })).tag).toBe('my-door');
  });

  it('opens fragment masks saved before they became lists', () => {
    const old = { type: 'fragment', settings: { packets: '1-3', length: '5-9', delay: '1' } };
    const v = valuesOf(
      row({ streamSettings: { network: 'tcp', security: 'none', finalmask: { tcp: [old] } } }),
    );
    expect(getIn(v, 'streamSettings.finalmask.tcp.0.settings')).toEqual({
      packets: '1-3',
      lengths: ['5-9'],
      delays: ['1'],
    });
  });

  it('never hands the page the users of the entrance', () => {
    const v = valuesOf(row({ settings: { decryption: 'none', clients: [{ email: 'a' }] } }));
    expect(v.settings).not.toHaveProperty('clients');
  });

  it('forgets the server when the new protocol cannot live on another one', () => {
    const v = { ...newValues('vless', 443), nodeId: 3 };
    expect(turnInto(v, 'trojan').nodeId).toBe(3);
    expect(turnInto(v, 'http').nodeId).toBeNull();
  });

  it('passes strangers on only over RAW with an encryption', () => {
    expect(takesFalls(vless(reality))).toBe(true);
    expect(takesFalls(vless({ network: 'tcp', security: 'none' }))).toBe(false);
    expect(takesFalls(vless({ ...reality, network: 'grpc' }))).toBe(false);
    const locked = setIn(vless(reality), 'settings.decryption', 'mlkem768x25519plus.x') as Values;
    expect(takesFalls(locked)).toBe(false);
  });

  it('names the kind without the parts that go without saying', () => {
    expect(kindOf('vless', reality)).toBe('VLESS · REALITY');
    expect(kindOf('vmess', { network: 'ws', security: 'none' })).toBe('VMess · WebSocket');
    expect(kindOf('hysteria', { network: 'hysteria', security: 'tls' })).toBe('Hysteria2');
  });
});
