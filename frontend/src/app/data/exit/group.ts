import { useMemo } from 'react';

import {
  BALANCER_LOOPBACK_PREFIX,
  effectiveDefaultOutbound,
} from '@/lib/xray/outbound-availability';
import {
  balancerRequiresBurstObservatory,
  DEFAULT_BURST_OBSERVATORY,
  syncObservatories,
} from '@/lib/xray/balancer-observers';
import {
  detectBalancerCycles,
  ensureBalancerLoopback,
  loopbackTagFor,
  propagateBalancerTagRename,
  removeBalancerLoopbackIfOrphaned,
  resolveLoopbackFallback,
} from '@/lib/xray/balancer-loopback';
import type { BalancerObject } from '@/schemas/routing';

import { why } from '../../api';
import { L, NB, T } from '../../ui/lang';
import type { Pair } from '../../ui/lang';
import { same } from '../../ui/path';
import type { Json } from '../../ui/path';
import { useDraft } from '../../ui/sheet';
import type { Problems, Saved, Sheet } from '../../ui/sheet';
import { added, beyond, only, whole } from '../checks';
import type { Findings } from '../checks';
import { amend, readCore, useCore } from '../core';
import type { CoreDoc, Template } from '../core';
import { exitName, groupsIn, howOf } from '../exits';
import type { Exit, Group, Net, Outside } from '../exits';
import { withTwins } from '../reshape';
import { patternTrouble } from '../patterns';
import { many } from '../rules';
import { freeTag } from '../exchange';
import { moves, namesIn, outsideTags } from './save';

/** Several exits taken as one, the way the page asks about them. */
export interface GroupValues {
  tag: string;
  selector: string[];
  /** Another exit or group, or nothing for the first exit there is. */
  fallback: string;
  how: string;
  expected: number | '';
  /** Milliseconds. */
  maxRTT: number | '';
  /** Percent. */
  tolerance: number | '';
  baselines: string;
  /** `name 0.5` or `regexp:^us- 2`, one a line. */
  costs: string;
}
/** How the exits are watched, shared by every group that needs it. */
export interface Watch {
  url: string;
  /** Seconds. */
  every: number;
  atOnce: boolean;
  connectivity: string;
  timeout: number;
  sampling: number;
  method: string;
}
export interface GroupDoc {
  g: GroupValues;
  watch: Watch;
}

/* ── Durations, as Go writes them ─────────────────── */
const UNITS: Record<string, number> = { ms: 1e-3, s: 1, m: 60, h: 3600, us: 1e-6, ns: 1e-9 };
const DURATION = /^(\d+(\.\d+)?(ns|us|ms|s|m|h))+$/;
export function secondsOf(text: unknown): number | undefined {
  const written = String(text ?? '').trim();
  if (!DURATION.test(written)) return undefined;
  return [...written.matchAll(/(\d+(?:\.\d+)?)(ns|us|ms|s|m|h)/g)].reduce(
    (sum, [, n, unit]) => sum + Number(n) * UNITS[unit],
    0,
  );
}

/* ── Reading ──────────────────────────────────────── */
const FRESH = DEFAULT_BURST_OBSERVATORY.pingConfig;
export const watchOf = (xray: Template): Watch => {
  const burst = (xray.burstObservatory as Json | undefined)?.pingConfig as Json | undefined;
  const plain = xray.observatory as Json | undefined;
  return {
    url: String(burst?.destination ?? plain?.probeURL ?? FRESH.destination),
    every: secondsOf(burst?.interval ?? plain?.probeInterval) ?? 60,
    atOnce: plain ? plain.enableConcurrency === true : true,
    connectivity: String(burst?.connectivity ?? ''),
    timeout: secondsOf(burst?.timeout) ?? 5,
    sampling: Number(burst?.sampling ?? FRESH.sampling),
    method: String(burst?.httpMethod ?? FRESH.httpMethod),
  };
};
const lineOf = (c: Json) => `${c.regexp ? 'regexp:' : ''}${String(c.match)} ${String(c.value)}`;
export function valuesOfGroup(raw: Group, xray: Template): GroupValues {
  const s = raw.strategy?.settings ?? {};
  const rtt = secondsOf(s.maxRTT);
  return {
    tag: raw.tag,
    selector: many(raw.selector),
    fallback: resolveLoopbackFallback(xray, raw.fallbackTag ?? ''),
    how: howOf(raw),
    expected: Number(s.expected) || '',
    maxRTT: rtt === undefined ? '' : Math.round(rtt * 1000),
    tolerance: s.tolerance === undefined ? '' : Math.round(Number(s.tolerance) * 1e4) / 100,
    baselines: ((s.baselines as string[] | undefined) ?? []).join(', '),
    costs: ((s.costs as Json[] | undefined) ?? []).map(lineOf).join('\n'),
  };
}

/* ── Writing ──────────────────────────────────────── */
const COST = /^(regexp:)?(\S+)\s+(\d+(?:\.\d+)?)$/;
const costsOf = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [, regexp, match, value] = COST.exec(line) ?? [];
      return { regexp: Boolean(regexp), match, value: Number(value) };
    });
const pieces = (text: string) =>
  text
    .split(/[\s,，、]+/)
    .map((t) => t.trim())
    .filter(Boolean);

/** Puts the changed fields onto the group as it is stored now, and leaves the rest of it alone. */
function writeGroup(raw: Group, was: GroupValues | undefined, next: GroupValues): Group {
  const changed = (...keys: (keyof GroupValues)[]) =>
    keys.some((k) => !was || !same(was[k], next[k]));
  const out: Group = { ...raw, tag: next.tag.trim() };
  if (changed('selector')) out.selector = next.selector;
  if (!changed('how', 'expected', 'maxRTT', 'tolerance', 'baselines', 'costs')) return out;
  if (next.how !== 'leastLoad') {
    out.strategy = next.how === 'random' && !raw.strategy ? undefined : { type: next.how };
    if (!out.strategy) delete out.strategy;
    return out;
  }
  const kept = howOf(raw) === 'leastLoad' ? { ...raw.strategy?.settings } : {};
  const set = (key: string, value: unknown) => {
    if (value === '' || (Array.isArray(value) && !value.length)) delete kept[key];
    else kept[key] = value;
  };
  if (changed('expected', 'how')) set('expected', next.expected);
  if (changed('maxRTT', 'how')) set('maxRTT', next.maxRTT === '' ? '' : `${next.maxRTT}ms`);
  if (changed('tolerance', 'how')) {
    set('tolerance', next.tolerance === '' ? '' : Math.round(Number(next.tolerance) * 100) / 1e4);
  }
  if (changed('baselines', 'how')) set('baselines', pieces(next.baselines));
  if (changed('costs', 'how')) set('costs', costsOf(next.costs));
  out.strategy = { type: 'leastLoad', ...(Object.keys(kept).length ? { settings: kept } : {}) };
  return out;
}

/** Sends it on to another group, which takes a detour through the core itself. */
function writeFallback(xray: Template, raw: Group, next: string): Group {
  const { fallbackTag: _was, ...rest } = raw;
  if (!next) return rest as Group;
  const toGroup = groupsIn(xray).some((g) => g.tag === next);
  if (toGroup) ensureBalancerLoopback(xray, next);
  return { ...rest, fallbackTag: toGroup ? loopbackTagFor(next) : next } as Group;
}

const text = (seconds: number) => `${seconds}s`;
function writeWatch(xray: Template, was: Watch, next: Watch) {
  const burst = (xray.burstObservatory as Json | undefined)?.pingConfig as Json | undefined;
  const plain = xray.observatory as Json | undefined;
  const put = (target: Json | undefined, key: keyof Watch, name: string, value: unknown) => {
    if (target && !same(was[key], next[key])) target[name] = value;
  };
  put(burst, 'url', 'destination', next.url.trim());
  put(burst, 'every', 'interval', text(next.every));
  put(burst, 'connectivity', 'connectivity', next.connectivity.trim());
  put(burst, 'timeout', 'timeout', text(next.timeout));
  put(burst, 'sampling', 'sampling', next.sampling);
  put(burst, 'method', 'httpMethod', next.method);
  put(plain, 'url', 'probeURL', next.url.trim());
  put(plain, 'every', 'probeInterval', text(next.every));
  put(plain, 'atOnce', 'enableConcurrency', next.atOnce);
}
export function applyGroup(doc: CoreDoc, id: string, next: GroupDoc, base?: GroupDoc) {
  const { xray } = doc;
  if (!xray.routing) xray.routing = { rules: [], balancers: [] } as never;
  const all = groupsIn(xray);
  const i = all.findIndex((g) => g.tag === id);
  if (base && i < 0) throw new Error(L('该负载均衡已不存在', 'This balancer no longer exists'));
  const tag = next.g.tag.trim();
  const raw = writeGroup(i < 0 ? ({ tag } as Group) : all[i], base?.g, next.g);
  const was = base?.g.fallback ?? '';
  const moved = was !== next.g.fallback || i < 0;
  const list = i < 0 ? [...all, raw] : all.map((g, at) => (at === i ? raw : g));
  (xray.routing as unknown as { balancers: Group[] }).balancers = list;
  if (moved) {
    const at = i < 0 ? list.length - 1 : i;
    list[at] = writeFallback(xray, list[at], next.g.fallback);
    if (was) removeBalancerLoopbackIfOrphaned(xray, was);
  }
  if (base && tag !== id) {
    withTwins(doc, () => {
      for (const rule of xray.routing?.rules ?? []) {
        if (rule.balancerTag === id) rule.balancerTag = tag;
      }
    });
    propagateBalancerTagRename(xray, id, tag);
  }
  syncObservatories(xray);
  writeWatch(xray, base?.watch ?? watchOf(xray), next.watch);
}

/** What watches the exits for it: one that needs the thorough kind takes every other group along. */
export type Observer = 'none' | 'plain' | 'burst';
export const observes = (g: Pick<GroupValues, 'how' | 'fallback'>): Observer =>
  g.how === 'leastLoad' || (['random', 'roundRobin'].includes(g.how) && g.fallback)
    ? 'burst'
    : g.how === 'leastPing'
      ? 'plain'
      : 'none';
export const observerOf = (xray: Template, g: GroupValues): Observer => {
  const own = observes(g);
  if (own === 'none') return own;
  const others = groupsIn(xray).filter((x) => x.tag !== g.tag) as unknown as BalancerObject[];
  return own === 'burst' || others.some(balancerRequiresBurstObservatory) ? 'burst' : 'plain';
};

/* ── Checking ─────────────────────────────────────── */
export async function groupTroubles(
  { g, watch }: GroupDoc,
  taken: readonly string[],
): Promise<Problems> {
  const bad: Findings = {};
  const tag = g.tag.trim();
  bad['g.tag'] =
    (!tag && L('请填写名称', 'Name is required')) ||
    (tag.startsWith(BALANCER_LOOPBACK_PREFIX) &&
      L('以 _bl_ 开头的名称由面板保留', 'Names starting with _bl_ are reserved')) ||
    (taken.includes(tag) && L('名称已存在', 'Name already in use'));
  bad['g.selector'] = !g.selector.length && L('至少选择一个出站', 'Select at least one outbound');
  if (g.how === 'leastLoad') {
    const percent = Number(g.tolerance);
    bad['g.expected'] = beyond(g, { expected: whole(0) }).expected;
    bad['g.maxRTT'] = Number(g.maxRTT) < 0 && L('必须大于 0', 'Must be greater than 0');
    bad['g.tolerance'] =
      !(percent >= 0 && percent <= 100) && L(`范围：0${NB}到 100`, 'Must be 0 to 100');
    const spans = pieces(g.baselines);
    bad['g.baselines'] =
      spans.some((t) => secondsOf(t) === undefined) &&
      L('格式：100ms, 300ms', 'Format: 100ms, 300ms');
    const lines = g.costs.split('\n').filter((l) => l.trim());
    const odd = lines.find((l) => !COST.test(l.trim()));
    bad['g.costs'] =
      odd !== undefined &&
      L(
        `“${odd.trim()}”格式错误，格式：名称 数字`,
        `“${odd.trim()}” is invalid. Format: name number`,
      );
    bad['g.costs'] ||= await patternTrouble(
      costsOf(g.costs)
        .filter((cost) => cost.regexp)
        .map((cost) => cost.match),
    );
  }
  if (observes(g) !== 'none') {
    bad['watch.url'] =
      !/^https?:\/\/[^\s/]+/i.test(watch.url.trim()) && L('请输入完整的 URL', 'Enter a full URL');
    bad['watch.every'] = !(watch.every >= 10) && L(`不能小于 10${NB}秒`, 'At least 10 seconds');
    bad['watch.sampling'] = beyond(watch, { sampling: whole(1) }).sampling;
    bad['watch.timeout'] = !(watch.timeout > 0) && L('必须大于 0', 'Must be greater than 0');
  }
  return only(bad);
}
/** `A → B` when A gives up on B, which gives up on A. */
export const circle = (xray: Template) => {
  const [round] = detectBalancerCycles(xray);
  return round ? [...round, round[0]].join(' → ') : '';
};

/* ── The draft ────────────────────────────────────── */
export const groupDocOf = (raw: Group, xray: Template): GroupDoc => ({
  g: valuesOfGroup(raw, xray),
  watch: watchOf(xray),
});
const saver =
  (id: string) =>
  async (next: GroupDoc, base: GroupDoc): Promise<Saved> => {
    const tag = next.g.tag.trim();
    let bad: Problems = {};
    try {
      const doc = await readCore();
      const taken = namesIn(doc, outsideTags(), base.g.tag);
      bad = added(await groupTroubles(next, taken), await groupTroubles(base, taken));
      if (Object.keys(bad).length) return bad;
      await amend((now) => {
        applyGroup(now, id, next, base);
        const round = circle(now.xray);
        if (round) {
          bad = {
            'g.fallback': L(`循环引用：${round}`, `Circular reference: ${round}`),
          };
          throw new Error('');
        }
        if (tag !== id) moves(id, tag);
      });
    } catch (e) {
      return Object.keys(bad).length ? bad : why(e);
    }
    return true;
  };

export function useGroupSheet(tag: string): Sheet<GroupDoc> | null {
  const { data } = useCore();
  const raw = data && groupsIn(data.xraySetting).find((g) => g.tag === tag);
  const base = useMemo(() => raw && groupDocOf(raw, data.xraySetting), [raw, data]);
  const save = useMemo(() => saver(tag), [tag]);
  return useDraft(`group:${tag}`, base, { name: L(`负载均衡“${tag}”`, `Balancer “${tag}”`), save });
}

/* ── A new one ────────────────────────────────────── */
const CALLED: Record<string, Pair> = {
  leastPing: ['最低延迟', 'least-ping'],
  leastLoad: ['最小负载', 'least-load'],
  roundRobin: ['轮询', 'round-robin'],
  random: ['随机', 'random'],
};
export const freshGroup = (xray: Template, selector: string[]): GroupDoc => ({
  g: {
    tag: '',
    selector,
    fallback: '',
    how: 'leastPing',
    expected: '',
    maxRTT: '',
    tolerance: '',
    baselines: '',
    costs: '',
  },
  watch: watchOf(xray),
});
export const nameGroup = (g: GroupValues, taken: readonly string[]) =>
  g.tag.trim() || freeTag(T(CALLED[g.how]), taken);

/* ── Members ──────────────────────────────────────── */
/** Those a group can choose from: anything that leads somewhere. */
export const canJoin = (x: Exit) =>
  x.from !== 'group' &&
  Boolean(x.tag) &&
  !['blackhole', 'dns', 'loopback'].includes(String(x.raw.protocol).toLowerCase());
/** A beginning that let it in is replaced by the others that beginning let in. */
export function toggled(net: Net, selector: string[], tag: string): string[] {
  if (!selector.some((start) => tag.startsWith(start))) return [...selector, tag];
  const all = net.exits.filter(canJoin).map((x) => x.tag);
  const out = new Set<string>();
  for (const start of selector) {
    if (!tag.startsWith(start)) out.add(start);
    else for (const other of all) if (other !== tag && other.startsWith(start)) out.add(other);
  }
  return [...out];
}
/** Where it goes when there is nothing to fall back on. */
export const lastResort = (net: Net, xray: Template, outside: Outside) => {
  const first = effectiveDefaultOutbound(xray, outside);
  const x = first && net.byTag(first.tag);
  return x ? exitName(x) : '';
};
