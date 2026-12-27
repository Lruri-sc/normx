import { describe, expect, it } from 'vitest';

import type { Entry } from '@/app/data/entries';
import { carry, encrypt, newValues, NOT_WATCHED, portHolder } from '@/app/data/entry/model';
import type { Address, EntryDoc, Values } from '@/app/data/entry/model';
import { portTrouble, troublesIn, troublesOf } from '@/app/data/entry/save';
import { getIn, setIn } from '@/app/ui/path';

const entry = (more: object) =>
  ({
    id: 1,
    port: 443,
    listen: '',
    protocol: 'vless',
    remark: '网页',
    nodeId: null,
    settings: {},
    streamSettings: { network: 'tcp' },
    ...more,
  }) as unknown as Entry;
const wants = (protocol: string, port: number, more: Partial<Values> = {}) => ({
  ...newValues(protocol, port),
  ...more,
});

describe('a port that is taken', () => {
  const taken = (v: Values, ...entries: Entry[]) => portHolder(v, entries)?.id;

  // QUIC and TCP on one port is how most people run Hysteria next to a website.
  it('is only taken for the same kind of traffic', () => {
    expect(taken(wants('trojan', 443), entry({}))).toBe(1);
    expect(taken(wants('hysteria', 443), entry({}))).toBeUndefined();
    const both = entry({ protocol: 'shadowsocks', settings: { network: 'tcp,udp' } });
    expect(taken(wants('hysteria', 443), both)).toBe(1);
  });

  it('is free on another server and on another address', () => {
    expect(taken(wants('trojan', 443), entry({ nodeId: 7 }))).toBeUndefined();
    const at = (listen: string) => wants('trojan', 443, { listen });
    expect(taken(at('10.0.0.1'), entry({ listen: '10.0.0.2' }))).toBeUndefined();
    expect(taken(at('10.0.0.1'), entry({ listen: '0.0.0.0' }))).toBe(1);
  });

  it('is not taken by the entrance itself, nor behind a socket file', () => {
    expect(portHolder(wants('trojan', 443), [entry({})], 1)).toBeUndefined();
    expect(taken(wants('trojan', 443, { listen: '/run/x.sock' }), entry({}))).toBeUndefined();
  });

  it('is said by the name of who has it, the panel included', () => {
    const around = { entries: [entry({})], people: [], own: [2053] };
    expect(portTrouble(wants('trojan', 443), around)).toBe('端口 443 已被“网页”占用');
    expect(portTrouble(wants('trojan', 2053), around)).toContain('面板');
    expect(portTrouble(wants('hysteria', 2053), around)).toBeUndefined();
    expect(portTrouble(wants('trojan', 2053, { nodeId: 7 }), around)).toBeUndefined();
    expect(portTrouble(wants('trojan', 0), around)).toContain('65535');
  });
});

describe('what keeps an entrance from being saved', () => {
  const docOf = (v: Values, more: Partial<EntryDoc> = {}): EntryDoc => ({
    v,
    falls: [],
    hosts: [],
    watch: NOT_WATCHED,
    who: [],
    ...more,
  });
  const rows = (doc: EntryDoc) =>
    Object.keys(troublesOf(doc, { entries: [], people: [] }).bad).sort();

  it('nothing, for one that was just begun', () => {
    for (const protocol of ['vless', 'vmess', 'trojan', 'shadowsocks', 'wireguard', 'mixed']) {
      expect([protocol, rows(docOf(newValues(protocol, 24430)))]).toEqual([protocol, []]);
    }
  });

  // The server lets it be as well, as long as it is not what is being changed.
  it('something odd only when it is new', () => {
    const was = setIn(newValues('wireguard', 24430), 'settings.secretKey', 'abc');
    const now = (more: object) => docOf({ ...was, remark: '家', ...more });
    const bad = (doc: EntryDoc, had?: Values) =>
      Object.keys(troublesOf(doc, { entries: [], people: [] }, had).bad);
    expect([bad(now({})), bad(now({}), was)]).toEqual([['v.settings.secretKey'], []]);
    const settings = { ...was.settings, subnetIp: '10.0.0' };
    expect(bad(now({ settings }), was)).toEqual(['v.settings.subnetIp']);
  });

  it('REALITY without a site or a key', () => {
    const v = newValues('vless', 24430);
    v.streamSettings = {
      ...v.streamSettings,
      security: 'reality',
      realitySettings: { target: 'www.example.com', privateKey: '' },
    };
    expect(rows(docOf(v))).toEqual([
      'v.streamSettings.realitySettings.privateKey',
      'v.streamSettings.realitySettings.target',
    ]);
  });

  describe('a setting the core turns down, or the panel leaves out without a word', () => {
    const KEY = Buffer.alloc(32, 7).toString('base64');
    /** The rows that say something once these settings read like this. */
    const said = (protocol: string, at: string, settings: object, network?: string) => {
      let v = newValues(protocol, 24430);
      if (network) v = { ...v, streamSettings: carry(v, network) };
      for (const [key, value] of Object.entries(settings)) v = setIn(v, `${at}.${key}`, value);
      const own = rows(docOf(v)).filter((key) => key.startsWith(`v.${at}.`));
      return own.map((key) => key.replace(`v.${at}.`, ''));
    };

    it('about XHTTP', () => {
      const xhttp = (settings: object) =>
        said('vless', 'streamSettings.xhttpSettings', settings, 'xhttp');
      expect(
        xhttp({ xPaddingBytes: '100-1000', scMaxEachPostBytes: '0', scStreamUpServerSecs: '-1' }),
      ).toEqual([]);
      expect(xhttp({ xPaddingBytes: '0-100', uplinkChunkSize: 'big' })).toEqual([
        'uplinkChunkSize',
        'xPaddingBytes',
      ]);
      expect(xhttp({ sessionIDTable: 'абв', sessionIDLength: '32' })).toEqual(['sessionIDTable']);
    });

    it('about the socket and the certificate, under TLS only', () => {
      const line = (security: string) => {
        const pem = { certificateFile: '/a.pem', keyFile: '/a.key', ocspStapling: -1 };
        const tlsSettings = { serverName: 'a.com', certificates: [pem] };
        const sockopt = { mark: -1, happyEyeballs: { interleave: 0 } };
        return said('vless', 'streamSettings', { security, tlsSettings, sockopt });
      };
      const socket = ['sockopt.happyEyeballs.interleave', 'sockopt.mark'];
      expect(line('none')).toEqual(socket);
      expect(line('tls')).toEqual([...socket, 'tlsSettings.certificates.0.ocspStapling']);
    });

    it('about the site Hysteria pretends to be', () => {
      const code = (statusCode: number) =>
        said('hysteria', 'streamSettings.hysteriaSettings.masquerade', {
          type: 'string',
          statusCode,
        });
      expect([code(0), code(404), code(99)]).toEqual([[], [], ['statusCode']]);
    });

    it('about WireGuard', () => {
      const wg = (settings: object) => said('wireguard', 'settings', settings);
      expect(wg({ secretKey: KEY, subnetIp: '10.9.0.0', subnetCidr: 24 })).toEqual([]);
      expect(wg({ secretKey: KEY.slice(4) })).toEqual(['secretKey']);
      // Without how long the network is, the server goes on as if nothing were there.
      expect(wg({ subnetIp: '10.9.0.0', subnetCidr: undefined })).toEqual(['subnetIp']);
    });

    it('about AmneziaWG', () => {
      const awg = (settings: object) => said('amneziawg', 'settings.server', settings);
      expect(awg({ privateKey: '', externalInterface: 'br-lan' })).toEqual([]);
      expect(awg({ privateKey: 'abc', subnetIp: 'fd00::' })).toEqual(['privateKey', 'subnetIp']);
      expect(awg({ externalInterface: 'eth 0', s1: 30, s2: 86 })).toEqual([
        'externalInterface',
        's2',
      ]);
      const six = (ipv6Subnet: string) => awg({ ipv6Enabled: true, ipv6Subnet });
      expect([six(''), six('10.0.0.0/8'), six('fd86:ea04::/64')]).toEqual([
        ['ipv6Subnet'],
        ['ipv6Subnet'],
        [],
      ]);
    });

    it('about Shadowsocks, MASQUE, TUIC and TUN', () => {
      expect(said('shadowsocks', 'settings', { password: 'short' })).toEqual(['password']);
      const masque = (...address: string[]) => said('masque', 'settings', { address });
      expect(masque('10.14.0.1/24', 'fd14::1/64')).toEqual([]);
      expect([masque(), masque('10.14.0.1'), masque('10.1.0.1/24', '10.2.0.1/24')]).toEqual(
        Array(3).fill(['address']),
      );
      expect(said('tuic', 'settings.server', { max_idle_time: -1 })).toEqual(['max_idle_time']);
      expect(said('tun', 'settings', { gateway: ['10.0.0.1'], guid: 'x' })).toEqual([
        'gateway',
        'guid',
      ]);
    });
  });

  it('an address that is written twice, wherever it stands', () => {
    const at = (...hosts: string[]) => ({ hosts, inboundIds: [1] }) as unknown as Address;
    const doc = docOf(newValues('vless', 24430), { hosts: [at('a.com', 'b.com'), at('A.com ')] });
    expect(rows(doc)).toEqual(['hosts.1.hosts']);
  });

  it('a number an address cannot have, where its row is on the page', () => {
    const at = (more: object) =>
      rows(docOf(newValues('vless', 24430), { hosts: [{ hosts: ['a.com'], ...more } as never] }));
    expect(at({ port: 1.5 })).toEqual(['hosts.0.port']);
    const range = ['10.0.0.0/24'];
    expect([at({ randomCount: 101 }), at({ hosts: range, randomCount: 100 })]).toEqual([[], []]);
    expect(at({ hosts: range, randomCount: 101 })).toEqual(['hosts.0.randomCount']);
    expect(at({ muxParams: '{"concurrency":2000,"xudpConcurrency":-1}' })).toEqual([
      'hosts.0.muxParams.concurrency',
    ]);
  });

  it('a link address with a port or a path, but not an IPv6 one', () => {
    const custom = (shareAddr: string) =>
      rows(docOf({ ...newValues('vless', 24430), shareAddrStrategy: 'custom', shareAddr }));
    expect(custom('a.com:443')).toEqual(['v.shareAddr']);
    expect(custom('a.com/path')).toEqual(['v.shareAddr']);
    expect([custom('a.com'), custom('[2001:db8::1]')]).toEqual([[], []]);
  });

  it('a fallback path without its slash', () => {
    const v = newValues('trojan', 24430);
    v.streamSettings = encrypt(v, 'tls');
    Object.assign(getIn(v, 'streamSettings.tlsSettings.certificates.0') as object, {
      certificateFile: '/a.pem',
      keyFile: '/a.key',
    });
    const falls = [{ childId: null, dest: '80', path: 'ws', name: '', alpn: '', xver: 0 }];
    expect(rows(docOf(v, { falls } as never))).toEqual(['falls.0.path']);
  });
});

it('puts a finding inside a list on the row of the whole list as well', () => {
  const issue = { code: 'too_small', origin: 'string', message: '', path: ['tags', 2] };
  expect(troublesIn([issue], 'v')).toEqual({ 'v.tags.2': '必填项', 'v.tags': '必填项' });
});
