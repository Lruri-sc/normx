import { useQuery } from '@tanstack/react-query';

import { keys } from '@/api/queryKeys';
import { isUdpOutbound, outboundTestKey } from '@/api/xray-config';
import { flatServerSettings } from '@/lib/xray/flat-server';
import {
  BALANCER_LOOPBACK_PREFIX,
  effectiveDefaultOutbound,
  externalOutboundsOf,
  isOutboundDisabled,
  lostRuleTarget,
  outboundLostVia,
  resolveOutboundAvailability,
  runningOutbounds,
} from '@/lib/xray/outbound-availability';
import type { ExternalOutbounds } from '@/lib/xray/outbound-availability';
import { queryClient } from '@/queryClient';
import { normalizeStrategyType } from '@/schemas/routing';
import { OutboundTestResultListSchema } from '@/schemas/xray';
import type { OutboundTestResult } from '@/schemas/xray';

import { get, post, Refused } from '../api';
import { L, T } from '../ui/lang';
import type { Pair } from '../ui/lang';
import type { Json } from '../ui/path';
import { store } from '../ui/store';
import { NETWORKS } from './protocols';
import { useCore } from './core';
import type { Template } from './core';
import { many, restRule, targetOf } from './rules';
import type { Rule } from './rules';

/** One outbound as the template stores it. */
export type Outbound = Json;
export interface Group extends Json {
  tag: string;
  selector?: string[];
  fallbackTag?: string;
  strategy?: { type?: string; settings?: Json };
}
export interface Exit {
  /** Names it in addresses and lists. Tags are unique; one without a tag goes by its place. */
  id: string;
  tag: string;
  /** Written here, several taken as one, brought by a subscription, or a user’s own way back. */
  from: 'own' | 'group' | 'feed' | 'back';
  at: number;
  raw: Outbound;
}
export const isLoopback = (tag: string) => tag.startsWith(BALANCER_LOOPBACK_PREFIX);
export const protocolOf = (o: Outbound) => String(o.protocol ?? '').toLowerCase();

/* ── Names ────────────────────────────────────────── */
export const OUT_NAMES: Record<string, Pair> = {
  vless: ['VLESS', 'VLESS'],
  vmess: ['VMess', 'VMess'],
  trojan: ['Trojan', 'Trojan'],
  shadowsocks: ['Shadowsocks', 'Shadowsocks'],
  hysteria: ['Hysteria2', 'Hysteria2'],
  masque: ['MASQUE', 'MASQUE'],
  wireguard: ['WireGuard', 'WireGuard'],
  amneziawg: ['AmneziaWG', 'AmneziaWG'],
  openvpn: ['OpenVPN', 'OpenVPN'],
  socks: ['SOCKS', 'SOCKS'],
  http: ['HTTP', 'HTTP'],
  freedom: ['直连', 'Direct'],
  blackhole: ['拦截', 'Blocked'],
  dns: ['DNS', 'DNS'],
  loopback: ['Loopback', 'Loopback'],
};
export const outName = (protocol: string) =>
  OUT_NAMES[protocol] ? T(OUT_NAMES[protocol]) : protocol || L('未指定协议', 'No protocol');
/** The two every template starts with are called what they do. */
const PLAIN: Record<string, string> = {
  direct: 'freedom',
  blocked: 'blackhole',
  block: 'blackhole',
  warp: '',
};
export const exitName = (x: Pick<Exit, 'tag' | 'raw'>) => {
  const protocol = protocolOf(x.raw);
  if (!x.tag) return outName(protocol);
  if (x.tag === 'warp') return 'WARP';
  return PLAIN[x.tag] && PLAIN[x.tag] === protocol ? outName(protocol) : x.tag;
};
export const HOW: Record<string, Pair> = {
  leastPing: ['最低延迟', 'least ping'],
  leastLoad: ['最小负载', 'least load'],
  roundRobin: ['轮询', 'round robin'],
  random: ['随机', 'random'],
};
export const howOf = (g: Group) =>
  String(normalizeStrategyType(g.strategy?.type ?? '') || 'random');
/** `VLESS · XHTTP · REALITY`; RAW goes without saying. */
export function exitKind(x: Exit): string {
  if (x.from === 'back') return L('反向代理', 'Reverse proxy');
  const protocol = protocolOf(x.raw);
  if (protocol === 'freedom') return 'Freedom';
  if (protocol === 'blackhole') return 'Blackhole';
  const stream = x.raw.streamSettings as { network?: string; security?: string } | undefined;
  const network = String(stream?.network ?? '').toLowerCase();
  const security = stream?.security;
  return [
    outName(protocol),
    network && !['tcp', 'raw', 'hysteria', 'masque'].includes(network) && NETWORKS[network],
    security === 'reality' && 'REALITY',
    security === 'tls' && !['hysteria', 'masque'].includes(protocol) && 'TLS',
  ]
    .filter(Boolean)
    .join(' · ');
}
/** Where it connects to, for the ones that connect anywhere. */
export function serverOf(raw: Outbound): string {
  const settings = (raw.settings ?? {}) as Json;
  const peers = settings.peers as { endpoint?: string }[] | undefined;
  if (Array.isArray(peers)) return peers.map((p) => p?.endpoint).find(Boolean) ?? '';
  if (['freedom', 'blackhole', 'loopback', 'openvpn'].includes(protocolOf(raw))) return '';
  const { rewriteAddress, rewritePort } = settings;
  const flat = flatServerSettings(settings);
  const [address, port] =
    protocolOf(raw) === 'dns'
      ? [rewriteAddress || flat.address, rewritePort || flat.port]
      : [flat.address, flat.port];
  return address ? `${String(address)}${port ? `:${String(port)}` : ''}` : '';
}

/* ── The list ─────────────────────────────────────── */
export const outboundsIn = (xray: Template) => (xray.outbounds ?? []) as unknown as Outbound[];
export const groupsIn = (xray: Template) => (xray.routing?.balancers ?? []) as unknown as Group[];
export interface Outside extends ExternalOutbounds {
  feeds: Outbound[];
}
export function exitsOf(xray: Template, outside: Outside): Exit[] {
  const tagOf = (o: Outbound) => String(o?.tag ?? '');
  const own = outboundsIn(xray)
    .map((raw, at) => ({
      id: tagOf(raw) || `@${at}`,
      tag: tagOf(raw),
      from: 'own' as const,
      at,
      raw,
    }))
    .filter((x) => x.raw && !isLoopback(x.tag));
  const groups = groupsIn(xray).map((raw, at) => ({
    id: raw.tag,
    tag: raw.tag,
    from: 'group' as const,
    at,
    raw: raw as Outbound,
  }));
  const feeds = outside.feeds.map((raw, at) => ({
    id: tagOf(raw),
    tag: tagOf(raw),
    from: 'feed' as const,
    at,
    raw,
  }));
  const backs = (outside.reverseTags ?? []).map((tag, at) => ({
    id: tag,
    tag,
    from: 'back' as const,
    at,
    raw: { tag, protocol: 'reverse' } as Outbound,
  }));
  const seen = new Set<string>();
  // A group owns the tag it shares with an outbound, as the core reads it.
  return [...groups, ...own, ...feeds, ...backs].filter((x) => {
    if (seen.has(x.id)) return false;
    seen.add(x.id);
    return true;
  });
}
export const exitPath = (x: Pick<Exit, 'id' | 'from'>) =>
  `/network/${x.from === 'group' ? 'groups' : 'exits'}/${encodeURIComponent(x.id)}`;

export interface Net {
  exits: Exit[];
  byTag: (tag: string) => Exit | undefined;
  /** Whether the core runs it, given what is switched off. */
  runs: (x: Exit) => boolean;
  works: (rule: Rule) => boolean;
  /** Where everything no rule has caught ends up. */
  rest: Exit | undefined;
  /** A subscription placed first decides that, unless a rule for everything does. */
  restFixed: boolean;
  outside: Outside;
}
export function netOf(xray: Template, outside: Outside): Net {
  const exits = exitsOf(xray, outside);
  const lost = resolveOutboundAvailability(xray, outside);
  const byTag = (tag: string) => exits.find((x) => x.tag === tag);
  const works = (rule: Rule) => rule.enabled !== false && !lostRuleTarget(rule, lost);
  const last = restRule(xray)?.rule;
  const first = effectiveDefaultOutbound(xray, outside);
  return {
    exits,
    byTag,
    runs: (x) =>
      x.from === 'group' ? !lost.balancers.has(x.tag) : outboundLostVia(x.raw, lost) === undefined,
    works,
    rest:
      last && works(last)
        ? byTag(targetOf(last))
        : first
          ? (byTag(first.tag) ?? exits.find((x) => !x.tag && protocolOf(x.raw) === first.protocol))
          : undefined,
    restFixed: first?.subscribed ?? false,
    outside,
  };
}
/** Selectors are the beginnings of tags, so one that is added later may join by itself. */
export const membersOf = (net: Net, group: Group): Exit[] => {
  const wanted = many(group.selector);
  return net.exits.filter(
    (x) => x.from !== 'group' && x.tag && wanted.some((start) => x.tag.startsWith(start)),
  );
};
/** What runs besides the template: subscriptions, and users who lend their own connection. */
export function useOutside(): Outside {
  const { data } = useCore();
  return {
    ...externalOutboundsOf(data),
    feeds: (data?.subscriptionOutbounds ?? []) as Outbound[],
  };
}
export const isPaused = (x: Exit) => x.from === 'own' && isOutboundDisabled(x.raw);

/* ── Traffic ──────────────────────────────────────── */
export interface Moved {
  tag: string;
  up: number;
  down: number;
}
export function useExitTraffic(): (tag: string) => number {
  const { data = [] } = useQuery({
    queryKey: keys.xray.outboundsTraffic(),
    queryFn: async () => (await get<Moved[] | null>('/xray/getOutboundsTraffic')) ?? [],
    staleTime: Infinity,
  });
  return (tag) => {
    const row = data.find((r) => r.tag === tag);
    return row ? row.up + row.down : 0;
  };
}
/** Without a tag, every exit there is. */
export async function zeroExits(tag = '-alltags-') {
  await post('/xray/resetOutboundsTraffic', { tag });
  await queryClient.invalidateQueries({ queryKey: keys.xray.outboundsTraffic() });
}

/* ── Testing ──────────────────────────────────────── */
export type Way = 'tcp' | 'http' | 'real';
export const WAYS: Record<Way, Pair> = {
  tcp: ['TCP 连接', 'TCP connection'],
  http: ['HTTP 请求', 'HTTP request'],
  real: ['HTTP 请求（含建立连接）', 'HTTP request with connection setup'],
};
interface Tested {
  busy?: boolean;
  result?: OutboundTestResult;
}
/** By what was tested, not by place: moving it keeps the result, changing it drops it. */
export const tests = store<Record<string, Tested>>({});
export const testOf = (raw: Outbound) => tests.get()[outboundTestKey(raw)];
export const useTests = () => {
  const all = tests.use((now) => now);
  return (raw: Outbound): Tested | undefined => all[outboundTestKey(raw)];
};
/** Only something that carries traffic elsewhere has anything to test. */
export const isTestable = (x: Exit) =>
  (x.from === 'own' || x.from === 'feed') &&
  !['blackhole', 'loopback', 'freedom', 'dns'].includes(protocolOf(x.raw)) &&
  x.tag !== 'blocked';
export const isOverUdp = (raw: Outbound) => isUdpOutbound(raw);
export const wayOf = (raw: Outbound, way: Way): Way =>
  way === 'tcp' && isOverUdp(raw) ? 'http' : way;
/** How the next test is done, on whichever page it starts. */
export const testing = store<{ way: Way }>({ way: 'tcp' });

const BATCH = 16;
export async function testExits(xray: Template, outside: Outside, list: Outbound[], way: Way) {
  // One that has been changed but not applied yet is tested the way it is on the screen.
  const mine = new Map(list.filter((raw) => raw.tag).map((raw) => [raw.tag, raw]));
  const all = runningOutbounds(outboundsIn(xray), resolveOutboundAvailability(xray, outside)).map(
    (raw) => mine.get(raw.tag) ?? raw,
  );
  const mark = (raws: Outbound[], value: (raw: Outbound, i: number) => Tested) =>
    tests.set(Object.fromEntries(raws.map((raw, i) => [outboundTestKey(raw), value(raw, i)])));
  const run = async (raws: Outbound[], mode: Way) => {
    try {
      const answer = OutboundTestResultListSchema.parse(
        await post(
          '/xray/testOutbounds',
          {
            outbounds: JSON.stringify(raws),
            allOutbounds: JSON.stringify(all),
            mode,
          },
          { timeout: 12e4 },
        ),
      );
      mark(raws, (_, i) => ({ result: answer[i] }));
    } catch (e) {
      const error = e instanceof Refused ? e.raw : String(e);
      mark(raws, () => ({ result: { success: false, error, mode } }));
      throw e;
    }
  };
  mark(list, () => ({ busy: true }));
  const quick = list.filter((raw) => wayOf(raw, way) === 'tcp');
  const slow = list.filter((raw) => wayOf(raw, way) !== 'tcp');
  const batches = (raws: Outbound[]) =>
    Array.from({ length: Math.ceil(raws.length / BATCH) }, (_, i) =>
      raws.slice(i * BATCH, (i + 1) * BATCH),
    );
  // The server starts one spare core per page test and refuses a second at the same time.
  const inTurn = async () => {
    for (const raws of batches(slow)) await run(raws, wayOf(raws[0], way));
  };
  await Promise.all([...batches(quick).map((raws) => run(raws, 'tcp')), inTurn()]);
  return list.map((raw) => testOf(raw)?.result);
}
