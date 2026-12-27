import { isDnsUrlAddress, isSpecialDnsAddress } from '@/schemas/dns';

import { L, NB, T } from '../ui/lang';
import type { Pair } from '../ui/lang';
import type { Shape } from '../ui/lens';
import { getIn, same, setIn } from '../ui/path';
import type { Json } from '../ui/path';
import { inside } from '../ui/sheet';
import type { Sheet } from '../ui/sheet';
import type { CoreDoc, Template } from './core';

export type DnsServer = string | (Json & { address?: string });
export interface Resolver {
  name: Pair;
  /** Asked over an encrypted connection. */
  safe: boolean;
  also?: Pair;
  servers: string[];
}
const ADS: Pair = ['拦截广告', 'blocks ads'];
const ADULT: Pair = ['拦截成人内容', 'blocks adult sites'];
const known = (name: string, safe: boolean, servers: string[], also?: Pair): Resolver => ({
  name: [name, name],
  safe,
  servers,
  also,
});
export const RESOLVERS: Resolver[] = [
  known('Cloudflare', true, ['https://cloudflare-dns.com/dns-query']),
  known('Google', true, ['https://dns.google/dns-query']),
  known('Quad9', true, ['https://dns.quad9.net/dns-query'], ['拦截恶意网站', 'blocks malware']),
  known(
    'AdGuard',
    true,
    ['https://dns.adguard-dns.com/dns-query', 'quic+local://dns.adguard-dns.com'],
    ADS,
  ),
  known(
    'Control D',
    true,
    ['https://freedns.controld.com/p2', 'quic+local://p2.freedns.controld.com'],
    ADS,
  ),
  {
    name: ['Control D 家庭版', 'Control D Family'],
    safe: true,
    also: ADULT,
    servers: ['https://freedns.controld.com/p4', 'quic+local://p4.freedns.controld.com'],
  },
  known('Cloudflare', false, [
    '1.1.1.1',
    '1.0.0.1',
    '2606:4700:4700::1111',
    '2606:4700:4700::1001',
  ]),
  known('Google', false, ['8.8.8.8', '8.8.4.4', '2001:4860:4860::8888', '2001:4860:4860::8844']),
  known(
    'AdGuard',
    false,
    ['94.140.14.14', '94.140.15.15', '2a10:50c0::ad1:ff', '2a10:50c0::ad2:ff'],
    ADS,
  ),
  {
    name: ['AdGuard 家庭版', 'AdGuard Family'],
    safe: false,
    also: ADULT,
    servers: ['94.140.14.15', '94.140.15.16', '2a10:50c0::bad1:ff', '2a10:50c0::bad2:ff'],
  },
  {
    name: ['Cloudflare 家庭版', 'Cloudflare Family'],
    safe: false,
    also: ADULT,
    servers: ['1.1.1.3', '1.0.0.3', '2606:4700:4700::1113', '2606:4700:4700::1003'],
  },
];

export const addressOf = (server: DnsServer) =>
  (typeof server === 'string' ? server : String(server?.address ?? '')).trim();
/** An address that carries its own port, or needs none. */
export const hasOwnPort = (address: string) =>
  isDnsUrlAddress(address) || isSpecialDnsAddress(address);
const isSafe = (address: string) => /^(https|quic)/i.test(address);

export interface DnsNow {
  servers: DnsServer[];
  /** One of the well-known ones, exactly as it comes. */
  known?: Resolver;
  /** How many of them anyone on the way can read. */
  plain: number;
}
export function dnsNow(xray: Template): DnsNow {
  const servers = ((xray.dns as Json | undefined)?.servers ?? []) as DnsServer[];
  const all = servers.map(addressOf);
  return {
    servers,
    known: RESOLVERS.find(
      (r) => r.servers.length === all.length && r.servers.every((a, i) => a === all[i]),
    ),
    plain: all.filter((a) => a && !isSafe(a) && !isSpecialDnsAddress(a)).length,
  };
}
/** In a few words, for the line that leads to its page. */
export function dnsWord(xray: Template): string {
  const { servers, known: hit } = dnsNow(xray);
  if (!servers.length) return L('系统默认', 'System default');
  if (hit) return `${T(hit.name)}${hit.safe ? L('，加密', ', encrypted') : ''}`;
  return L(`${servers.length}${NB}个`, String(servers.length));
}

/* ── Changing it ──────────────────────────────────── */
/** What the block says about itself before anyone has said anything. */
export const FRESH: Json = { tag: 'dns_inbound', queryStrategy: 'UseIP' };
/** The first change creates the block, with the tag that rules and the panel know it by. */
export function dnsSheet(sheet: Sheet<CoreDoc>): Sheet {
  const at = inside(sheet as Sheet, 'xray.dns');
  if (sheet.was('xray.dns')) return at;
  const write = (values: Json) => {
    const next = Object.entries(values).reduce(
      (all, [k, v]) => setIn(all, k, v),
      (at.get('') ?? FRESH) as Json,
    );
    const { servers, ...rest } = next as { servers?: unknown[] };
    at.put('', !servers?.length && same(rest, FRESH) ? undefined : next);
  };
  return {
    ...at,
    put: (key, value) => write({ [key]: value }),
    putAll: (_, values) => write(values),
  };
}

/** Bare text until something besides the address is said about it. */
export function serverSheet(own: Sheet): Sheet {
  const read = (value: unknown, key: string) =>
    typeof value === 'string' ? (key === 'address' ? value : undefined) : getIn(value, key);
  const write = (values: Json) => {
    const now = own.get('') as DnsServer | undefined;
    const from: Json = typeof now === 'string' ? { address: now } : (now ?? {});
    const next = Object.entries(values).reduce((all, [k, v]) => setIn(all, k, v), from);
    const { address, port, ...rest } = next;
    const bare = (port === undefined || port === 53) && !Object.keys(rest).length;
    own.put('', bare ? String(address ?? '') : next);
  };
  return {
    ...own,
    get: (key) => read(own.get(''), key),
    was: (key) => read(own.was(''), key),
    put: (key, value) => write({ [key]: value }),
    putAll: (_, values) => write(values),
  };
}
/** `example.com 203.0.113.9`, one site per line. A single address is stored without a list. */
export const hosts: Shape = {
  read: (value) =>
    Object.entries((value ?? {}) as Record<string, string | string[]>)
      .map(([site, to]) => [site, ...(Array.isArray(to) ? to : [to])].join(' '))
      .join('\n'),
  write(value) {
    const all = String(value ?? '')
      .split('\n')
      .map((line) => line.split(/[\s,，]+/).filter(Boolean))
      .filter((line) => line.length > 1)
      .map(([site, ...to]) => [site, to.length === 1 ? to[0] : to] as const);
    return all.length ? Object.fromEntries(all) : undefined;
  },
};

export interface Pool {
  ipPool: string;
  poolSize: number;
}
/** Older templates keep a single one without a list; with none left the key goes too. */
export const POOLS: Record<string, Shape> = {
  pools: {
    at: 'xray.fakedns',
    read: (value) => (Array.isArray(value) ? value : value ? [value] : []),
    write: (value) => ((value as Pool[] | undefined)?.length ? value : undefined),
  },
};
/** One of them, whichever way the template keeps the list. */
export function poolSheet(all: Sheet, i: number): Sheet {
  const read = (from: 'get' | 'was') => (all[from]('pools') ?? []) as Json[];
  const write = (values: Json) =>
    all.put(
      'pools',
      read('get').map((p, j) => (j === i ? { ...p, ...values } : p)),
    );
  return {
    ...all,
    get: (key) => read('get')[i]?.[key],
    was: (key) => read('was')[i]?.[key],
    put: (key, value) => write({ [key]: value }),
    putAll: (_, values) => write(values),
    problem: (key) => all.problem(`xray.fakedns.${i}.${key}`),
  };
}
