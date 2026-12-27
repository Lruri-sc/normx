import { describe, expect, it } from 'vitest';

import type { CoreDoc } from '@/app/data/core';
import { addExits, recognise } from '@/app/data/exchange';
import {
  applyGroup,
  circle,
  freshGroup,
  groupDocOf,
  groupTroubles,
  toggled,
} from '@/app/data/exit/group';
import type { GroupDoc } from '@/app/data/exit/group';
import { carryOut, changedRaw, docOf, encryptOut, freshValues } from '@/app/data/exit/model';
import { exitTroubles, rename } from '@/app/data/exit/save';
import { groupsIn, netOf } from '@/app/data/exits';
import type { Group, Outbound, Outside } from '@/app/data/exits';
import type { Stream } from '@/app/data/entry/model';
import { getIn, setIn } from '@/app/ui/path';

const socks = (tag: string, port = 1080): Outbound => ({
  tag,
  protocol: 'socks',
  settings: { address: '127.0.0.1', port },
});
const docWith = (more: { outbounds?: Outbound[]; rules?: object[]; balancers?: object[] }) =>
  structuredClone({
    xray: {
      outbounds: more.outbounds ?? [socks('tokyo'), socks('osaka')],
      routing: { rules: more.rules ?? [], balancers: more.balancers ?? [] },
    },
    testUrl: '',
    shared: { rules: [], nodeIds: [] },
  }) as unknown as CoreDoc;
const exitsIn = (doc: CoreDoc) => (doc.xray.outbounds ?? []) as unknown as Outbound[];

describe('what a pasted text holds', () => {
  it('sorts a whole configuration, without what the other panel kept for itself', () => {
    const text = JSON.stringify({
      inbounds: [
        { tag: 'api', port: 62789, protocol: 'tunnel' },
        { tag: 'in-443', port: 443, protocol: 'vless' },
      ],
      outbounds: [socks('tokyo'), { tag: 'api', protocol: 'freedom' }, socks('_bl_fast')],
      routing: {
        rules: [
          { type: 'field', inboundTag: ['api'], outboundTag: 'api' },
          { type: 'field', inboundTag: ['_bl_fast'], balancerTag: 'fast' },
          { type: 'field', domain: ['a.com'], outboundTag: 'tokyo' },
        ],
      },
    });
    const { entries, exits, rules, links } = recognise(text);
    expect(entries.map((e) => e.tag)).toEqual(['in-443']);
    expect(exits.map((e) => e.tag)).toEqual(['tokyo']);
    expect(rules).toEqual([{ type: 'field', domain: ['a.com'], outboundTag: 'tokyo' }]);
    expect(links).toEqual([]);
  });

  it('tells single things apart, and finds links among other words', () => {
    expect(recognise(JSON.stringify(socks('a'))).exits).toHaveLength(1);
    expect(recognise('{"outboundTag":"a","domain":["b"]}').rules).toHaveLength(1);
    const text = 'here: vless://x@y:1#z\nhysteria2://p@h:2 ftp://no';
    expect(recognise(text).links).toEqual(['vless://x@y:1#z', 'hysteria2://p@h:2']);
  });
});

describe('adding exits', () => {
  // Two outbounds under one tag and the core does not start.
  it('gives a taken name a number, and the rules that came along follow it', () => {
    const doc = docWith({ balancers: [{ tag: 'home', selector: ['tokyo'] }] });
    const rules = [{ type: 'field', domain: ['a.com'], outboundTag: 'tokyo' }];
    const names = addExits(doc, [socks('tokyo', 1), socks('home', 2)], rules, ['tokyo-2']);
    expect(names).toEqual(['tokyo-3', 'home-2']);
    expect(doc.xray.routing?.rules?.[0]).toMatchObject({ outboundTag: 'tokyo-3' });
  });

  it('does not add one that is already there', () => {
    const doc = docWith({});
    expect(addExits(doc, [socks('tokyo')])).toEqual([]);
    expect(exitsIn(doc)).toHaveLength(2);
  });
});

describe('saving an exit', () => {
  const raw = { ...socks('tokyo'), enabled: false, nordServer: 'jp1' };

  it('keeps what the page does not show, and what changed on the server meanwhile', () => {
    const was = docOf(raw);
    const next = { ...was, v: setIn(was.v, 'settings.port', 2080) as typeof was.v };
    const now = { ...raw, settings: { address: '10.0.0.9', port: 1080 } };
    expect(changedRaw(now, was, next)).toMatchObject({
      enabled: false,
      nordServer: 'jp1',
      settings: { address: '10.0.0.9', port: 2080 },
    });
  });

  it('sends back exactly what was there when nothing changed', () => {
    const was = docOf(raw);
    expect(changedRaw(raw, was, was)).toEqual(raw);
  });

  // Its row promises that; the server refuses a peer without any.
  it('gives an AmneziaWG peer all traffic once its ranges are emptied', () => {
    const awg = { tag: 'a', protocol: 'amneziawg', settings: { peers: [{ endpoint: 'a.com:1' }] } };
    const was = docOf(awg as Outbound);
    const next = { ...was, v: setIn(was.v, 'settings.peers.0.allowedIPs', []) as typeof was.v };
    expect(changedRaw(awg as Outbound, was, next)).toMatchObject({
      settings: { peers: [{ allowedIPs: ['0.0.0.0/0', '::/0'] }] },
    });
  });

  it('takes its new name to the rules, the groups and the copies for other servers', () => {
    const rule = { type: 'field', domain: ['a.com'], outboundTag: 'tokyo' };
    const doc = docWith({ rules: [rule], balancers: [{ tag: 'fast', selector: ['tokyo'] }] });
    doc.shared.rules = [{ ...rule }];
    exitsIn(doc)[0].tag = 'jp';
    rename(doc, 'tokyo', 'jp');
    expect(doc.xray.routing?.rules?.[0]).toMatchObject({ outboundTag: 'jp' });
    expect(groupsIn(doc.xray)[0].selector).toEqual(['jp']);
    expect(doc.shared.rules).toEqual([{ ...rule, outboundTag: 'jp' }]);
  });

  it('says what is missing beside its own row', () => {
    const doc = docOf({ tag: 'fast', protocol: 'vless', settings: {} });
    const rows = Object.keys(exitTroubles(doc, ['fast'])).sort();
    expect(rows).toEqual(expect.arrayContaining(['v.settings.address', 'v.settings.id', 'v.tag']));
    expect(exitTroubles(docOf(socks('ok')), ['fast'])).toEqual({});
  });
});

describe('an exit that connects another way', () => {
  const reality: Stream = {
    network: 'tcp',
    security: 'reality',
    tcpSettings: { header: { type: 'none' } },
    realitySettings: { serverName: 'a.com', publicKey: 'theirs' },
    sockopt: { mark: 7 },
  };
  const vless = (streamSettings: Stream) => ({ ...freshValues('vless'), streamSettings });

  it('keeps its encryption as long as the new transport can carry it', () => {
    const [xhttp, ws] = ['xhttp', 'ws'].map((to) => carryOut(vless(reality), to));
    expect(getIn(xhttp, 'realitySettings.publicKey')).toBe('theirs');
    expect([ws.security, ws.realitySettings, ws.tcpSettings]).toEqual([
      'none',
      undefined,
      undefined,
    ]);
    expect([xhttp.sockopt, ws.sockopt]).toEqual([{ mark: 7 }, { mark: 7 }]);
  });

  it('gets back exactly what the server has when it changes its mind', () => {
    const ws = carryOut(vless(reality), 'ws', reality);
    expect(carryOut(vless(ws), 'tcp', reality)).toEqual(reality);
    const tls = encryptOut(vless(reality), 'tls', reality);
    expect(encryptOut(vless(tls), 'reality', reality)).toEqual(reality);
  });

  it('takes the wrapper for old mKCP peers off along with mKCP', () => {
    const udp = [{ type: 'mkcp-legacy' }, { type: 'salamander' }];
    const kcp = { network: 'kcp', security: 'none', finalmask: { udp } };
    expect(getIn(carryOut(vless(kcp), 'ws'), 'finalmask.udp')).toEqual([{ type: 'salamander' }]);
  });
});

// The core fills in what is left out; a form that asks for it has no row to say so on.
it.each([
  { network: 'tcp', security: 'tls', tlsSettings: { serverName: 'a.com' } },
  { network: 'raw' },
  { network: 'websocket', security: 'none' },
  { network: 'grpc', security: 'tls' },
  { method: 'xhttp' },
  { security: 'tls' },
])('can save an exit written by hand as %j', (streamSettings) => {
  const settings = { address: 'a.com', port: 443, id: crypto.randomUUID() };
  const raw = { tag: 'x', protocol: 'vless', settings, streamSettings } as Outbound;
  expect(exitTroubles(docOf(raw), [])).toEqual({});
});

// Every one of these passes the form, and then the server answers in the words of its own code.
describe('a setting the server would turn down', () => {
  const KEY = Buffer.alloc(32, 7).toString('base64');
  const AT = 'v.settings.';
  /** The rows of an exit that say something, once its settings read like this. */
  const said = (protocol: string, settings: object) =>
    Object.keys(exitTroubles(docOf({ tag: 'x', protocol, settings } as Outbound), []))
      .sort()
      .map((key) => key.replace(AT, ''));

  it('about WireGuard', () => {
    const wg = (more: object, peer: object = {}) =>
      said('wireguard', {
        secretKey: KEY,
        address: ['10.0.0.2/32', 'fd00::2'],
        peers: [{ publicKey: KEY, endpoint: '203.0.113.7:51820', ...peer }],
        ...more,
      });
    expect(wg({ reserved: [1, 2, 3], remoteDNS: ['1.1.1.1'] })).toEqual([]);
    expect(wg({ secretKey: 'abc', address: ['10.0.0'] })).toEqual(['address', 'secretKey']);
    expect(wg({ reserved: [1, 2], remoteDNS: ['dns.google'] })).toEqual(['remoteDNS', 'reserved']);
    expect(wg({}, { publicKey: 'abc', preSharedKey: 'abc', keepAlive: 70000 })).toEqual([
      'peers.0.keepAlive',
      'peers.0.psk',
      'peers.0.publicKey',
    ]);
    expect([wg({}, { endpoint: 'a.com' }), wg({}, { endpoint: '[fd00::1]:51820' })]).toEqual([
      ['peers.0.endpoint'],
      [],
    ]);
  });

  it('about AmneziaWG', () => {
    const awg = (more: object, peer: object = {}) =>
      said('amneziawg', {
        secretKey: KEY,
        address: ['10.8.1.2/32'],
        peers: [
          { publicKey: KEY, endpoint: 'a.com:51820', allowedIPs: ['0.0.0.0/0', '::1'], ...peer },
        ],
        ...more,
      });
    expect(awg({ dns: '1.1.1.1:53', s1: 60000 })).toEqual([]);
    expect(awg({ dns: 'dns.google', address: ['10.8.1.2'], h1: '9-1' })).toEqual([
      'address',
      'dns',
      'h1',
    ]);
    expect(awg({ dns: 'dns.google:53' })).toEqual(['dns']);
    expect(awg({ address: [] }, { allowedIPs: ['10.0.0.0/33'] })).toEqual([
      'address',
      'peers.0.allowedIPs',
    ]);
  });

  it('about a direct one', () => {
    const direct = (settings: object) => said('freedom', settings);
    expect(
      direct({
        redirect: ':443',
        fragment: { packets: 'tlshello', length: '100-200', interval: '0' },
        noises: [{ type: 'hex', packet: '0aff', delay: '10-16', applyTo: 'ip' }],
        finalRules: [{ action: 'block', port: '1-1000,2000', ip: ['geoip:private', '10.0.0.0/8'] }],
      }),
    ).toEqual([]);
    expect(direct({ redirect: '10.0.0.1' })).toEqual(['redirect']);
    expect(direct({ fragment: { packets: '0-3', length: '0-200', interval: '10' } })).toEqual([
      'fragment.length',
      'fragment.packets',
    ]);
    const noise = (type: string, packet: string) =>
      direct({ noises: [{ type, packet, delay: '10', applyTo: 'ip' }] });
    expect([noise('rand', '0-20'), noise('hex', 'abc'), noise('str', 'abc')]).toEqual([
      ['noises.0.packet'],
      ['noises.0.packet'],
      [],
    ]);
    expect(direct({ finalRules: [{ action: 'block', port: '9-1', ip: ['10.0.0'] }] })).toEqual([
      'finalRules.0.ip',
      'finalRules.0.port',
    ]);
  });

  // The core draws a number below the second and the fourth, so the panel drops a 0 there.
  it('about the padding of Vision', () => {
    const { v, beside } = docOf({
      tag: 'x',
      protocol: 'vless',
      settings: { address: 'a.com', port: 443, id: crypto.randomUUID(), flow: 'xtls-rprx-vision' },
      streamSettings: { network: 'tcp', security: 'tls' },
    } as Outbound);
    const seed = (...four: number[]) =>
      Object.keys(exitTroubles({ v: setIn(v, 'settings.testseed', four), beside }, []));
    expect([seed(0, 1, 0, 1), seed(900, 0, 900, 256), seed(900, 500, 900, 0)]).toEqual([
      [],
      ['v.settings.testseed'],
      ['v.settings.testseed'],
    ]);
  });

  // The core starts with a range it cannot read, and falls over at the first connection.
  it('about the address it sends from', () => {
    const from = (sendThrough: string) =>
      Object.keys(exitTroubles(docOf({ tag: 'x', protocol: 'freedom', sendThrough }), []));
    expect(['', '10.0.0.5', 'fd00::/64', 'origin', 'srcip'].flatMap(from)).toEqual([]);
    expect(['eth0', '10.0.0.0/40', 'fd00::/x', '10.0.0.0/'].filter((s) => !from(s).length)).toEqual(
      [],
    );
  });

  it('about carrying several connections in one', () => {
    const vless = (multiplex: object, more: object = {}) =>
      said('vless', {
        ...{ address: '10.0.0.1', port: 443, id: crypto.randomUUID(), multiplex },
        ...more,
      });
    expect(vless({ maxInnerConns: 32767, xudpMaxInnerConns: 32767 })).toEqual([]);
    expect(vless({ maxInnerConns: 32768, xudpMaxInnerConns: 40000 })).toEqual([
      'v.multiplex.maxInnerConns',
      'v.multiplex.xudpMaxInnerConns',
    ]);
  });

  it('about the addresses WARP gave it', () => {
    const warp = (...address: string[]) => {
      const masqueSettings = { warp: { privateKey: 'a', publicKey: 'b', address } };
      const streamSettings = { network: 'masque', security: 'tls', masqueSettings };
      const settings = { address: 'a.com', port: 443 };
      const raw = { tag: 'x', protocol: 'masque', settings, streamSettings };
      return Object.keys(exitTroubles(docOf(raw as Outbound), []));
    };
    const said = ['v.streamSettings.masqueSettings.warp.address'];
    expect([warp('172.16.0.2', '2606:4700::1/128'), warp('172.16.0.2/32')]).toEqual([[], []]);
    expect([warp('172.16.0'), warp('172.16.0.2', '172.16.0.3')]).toEqual([said, said]);
  });

  it('about the rest', () => {
    const target = { address: 'a.com', port: 443 };
    const ss = (password: string) =>
      said('shadowsocks', { ...target, method: '2022-blake3-aes-256-gcm', password });
    expect([ss(KEY), ss('short')]).toEqual([[], ['password']]);
    const vless = (encryption: string) =>
      said('vless', { ...target, address: '10.0.0.1', id: crypto.randomUUID(), encryption });
    expect([vless('none'), vless('aes')]).toEqual([[], ['encryption']]);
    expect(said('dns', { rules: [{ action: 'return', qType: '1,x', rCode: 70000 }] })).toEqual([
      'rules.0.qType',
      'rules.0.rCode',
    ]);
    expect(
      said('blackhole', { response: { type: 'custom', customResponseData: 'not base64!' } }),
    ).toEqual(['customResponseData']);
  });
});

describe('a group', () => {
  const fast: Group = { tag: 'fast', selector: ['tokyo'], strategy: { type: 'leastPing' } };
  const spare: Group = { tag: 'spare', selector: ['osaka'] };
  const start = () =>
    docWith({
      rules: [{ type: 'field', domain: ['a.com'], balancerTag: 'fast' }],
      balancers: [fast, spare],
    });
  const change = (doc: CoreDoc, more: Partial<GroupDoc['g']>) => {
    const raw = groupsIn(doc.xray).find((g) => g.tag === 'fast') as Group;
    const base = groupDocOf(raw, doc.xray);
    applyGroup(doc, 'fast', { ...base, g: { ...base.g, ...more } }, base);
  };

  it('takes its new name to the rules', () => {
    const doc = start();
    change(doc, { tag: 'quick' });
    expect(groupsIn(doc.xray).map((g) => g.tag)).toEqual(['quick', 'spare']);
    expect(doc.xray.routing?.rules?.[0]).toMatchObject({ balancerTag: 'quick' });
  });

  it('is asked only for numbers its way of choosing goes by', async () => {
    const { g, watch } = freshGroup(start().xray, ['tokyo']);
    const rows = async (more: object, seen: object = {}) => {
      const doc = {
        g: { ...g, tag: 'x', how: 'leastLoad', ...more },
        watch: { ...watch, ...seen },
      };
      return Object.keys(await groupTroubles(doc, []));
    };
    expect(await rows({ expected: 2, maxRTT: 0.5, tolerance: 1.5 })).toEqual([]);
    expect(await rows({ expected: 1.5, maxRTT: -5, tolerance: 120 })).toEqual([
      'g.expected',
      'g.maxRTT',
      'g.tolerance',
    ]);
    expect(await rows({}, { sampling: 0, timeout: 0 })).toEqual([
      'watch.sampling',
      'watch.timeout',
    ]);
    expect(await rows({ how: 'random', expected: -1 }, { sampling: 0 })).toEqual([]);
  });

  // The core can only fall back on an outbound, so another group needs a loop through itself.
  it('falls back on another group through a loop, which goes when it is no longer needed', () => {
    const doc = start();
    change(doc, { fallback: 'spare' });
    expect(groupsIn(doc.xray)[0].fallbackTag).toBe('_bl_spare');
    expect(exitsIn(doc).map((o) => o.tag)).toContain('_bl_spare');
    expect(groupDocOf(groupsIn(doc.xray)[0], doc.xray).g.fallback).toBe('spare');
    change(doc, { fallback: 'osaka' });
    expect(groupsIn(doc.xray)[0].fallbackTag).toBe('osaka');
    expect(exitsIn(doc).map((o) => o.tag)).toEqual(['tokyo', 'osaka']);
  });

  it('is found out when the detour leads back to itself', () => {
    const doc = start();
    change(doc, { fallback: 'spare' });
    const base = groupDocOf(groupsIn(doc.xray)[1], doc.xray);
    applyGroup(doc, 'spare', { ...base, g: { ...base.g, fallback: 'fast' } }, base);
    expect(circle(doc.xray)).toBe('fast → spare → fast');
  });

  it('keeps settings of the strategy the page does not know', () => {
    const settings = { expected: 1, odd: true, maxRTT: '1s' };
    const steady = { ...fast, strategy: { type: 'leastLoad', settings } } as Group;
    const doc = docWith({ balancers: [steady] });
    change(doc, { expected: 3 });
    expect(groupsIn(doc.xray)[0].strategy?.settings).toEqual({ ...settings, expected: 3 });
  });

  it('gets the observer its way of choosing needs', () => {
    const doc = docWith({ balancers: [] });
    const fresh = freshGroup(doc.xray, ['tokyo']);
    const g = { ...fresh.g, tag: 'best', how: 'leastLoad', costs: 'regexp:^to 0.5' };
    applyGroup(doc, 'best', { g, watch: { ...fresh.watch, every: 120 } });
    expect(doc.xray.burstObservatory).toMatchObject({
      subjectSelector: ['tokyo'],
      pingConfig: { interval: '120s' },
    });
    expect(groupsIn(doc.xray)[0].strategy?.settings).toEqual({
      costs: [{ regexp: true, match: '^to', value: 0.5 }],
    });
  });
});

// Members are beginnings of names, so one of them may stand for several exits.
it('takes one out of a group whose beginning let in several', () => {
  const doc = docWith({ outbounds: [socks('hk-1'), socks('hk-2'), socks('jp')] });
  const outside = { feeds: [], reverseTags: [] } as unknown as Outside;
  const net = netOf(doc.xray, outside);
  expect(toggled(net, ['hk'], 'hk-1')).toEqual(['hk-2']);
  expect(toggled(net, ['hk'], 'jp')).toEqual(['hk', 'jp']);
});
