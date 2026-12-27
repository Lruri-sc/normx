import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';

import { keys } from '@/api/queryKeys';
import { statusQuery, useStatusQuery } from '@/api/queries/useStatusQuery';
import type { Status } from '@/models/status';
import { queryClient } from '@/queryClient';
import { PromiseUtil } from '@/utils';

import { get, post } from '../api';
import { percent, bytesRate, grouped, rate, rateGrain, whole } from '../ui/format';
import type { Figure } from '../ui/format';
import { L } from '../ui/lang';
import type { Pair } from '../ui/lang';
import { bridge, BYTES, POINTS } from '../ui/series';
import type { Grain, Track } from '../ui/series';
import { store } from '../ui/store';

export const useStatus = useStatusQuery;
export const coresOf = (status: Status) => status.logicalPro || status.cpuCores;
/** More to do than it can take, a quarter of an hour on end. A container only sees its host’s load. */
export const isSwamped = (status: Status) =>
  !status.resourceScope && coresOf(status) > 0 && (status.loads[2] ?? 0) > coresOf(status);

/** The metrics the server keeps a history of, and how the panel reads them. */
export interface Metric {
  name: Pair;
  pair?: readonly [Pair, Pair];
  keys: readonly [string, string?];
  show: (value: number) => Figure;
  limit?: number | 'cores';
  /** What it is counted in, unless that is whole numbers. */
  grain?: () => Grain;
}
export const METRICS = {
  net: {
    name: ['网速', 'Speed'],
    pair: [
      ['上传', 'Upload'],
      ['下载', 'Download'],
    ],
    keys: ['netUp', 'netDown'],
    show: rate,
    grain: rateGrain,
  },
  cpu: { name: ['CPU', 'CPU'], keys: ['cpu'], show: percent, limit: 100 },
  mem: { name: ['内存', 'Memory'], keys: ['mem'], show: percent, limit: 100 },
  disk: { name: ['磁盘', 'Disk'], keys: ['diskUsage'], show: percent, limit: 100 },
  swap: { name: ['交换空间', 'Swap'], keys: ['swap'], show: percent, limit: 100 },
  conn: {
    name: ['连接', 'Connections'],
    pair: [
      ['TCP', 'TCP'],
      ['UDP', 'UDP'],
    ],
    keys: ['tcpCount', 'udpCount'],
    show: whole,
  },
  load: {
    name: ['负载', 'Load'],
    keys: ['load1'],
    show: (n) => [n.toFixed(2), ''],
    limit: 'cores',
    grain: () => [0.01, 1000],
  },
  io: {
    name: ['磁盘读写', 'Disk activity'],
    pair: [
      ['读', 'Read'],
      ['写', 'Write'],
    ],
    keys: ['diskRead', 'diskWrite'],
    show: bytesRate,
    grain: () => BYTES,
  },
  pkt: {
    name: ['数据包', 'Packets'],
    pair: [
      ['发送', 'Sent'],
      ['接收', 'Received'],
    ],
    keys: ['pktUp', 'pktDown'],
    show: (n) => [grouped(n), L('个/秒', '/s')],
  },
  online: {
    name: ['在线用户', 'Online users'],
    keys: ['online'],
    show: (n) => [String(Math.round(n)), L('个', '')],
  },
} satisfies Record<string, Metric>;
export type MetricId = keyof typeof METRICS;
export const metricOf = (id: MetricId): Metric => METRICS[id];

export const RANGES = {
  live: { step: 2, name: ['实时', 'Live'] },
  hour: { step: 60, name: ['1 小时', '1 hour'] },
  day: { step: 1440, name: ['24 小时', '24 hours'] },
  week: { step: 10080, name: ['7 天', '7 days'] },
} satisfies Record<string, { step: number; name: Pair }>;
export type Range = keyof typeof RANGES;

export interface Point {
  t: number;
  v: number;
}

type Row = (number | null)[];
/** Evenly spaced and `POINTS` long; where nobody took notes it stays empty instead of zero. */
function rowsOf(series: Point[][], step: number) {
  const maps = series.map((points) => {
    const at = new Map<number, number>();
    for (const p of points) at.set(Math.floor(p.t / step) * step, p.v);
    return at;
  });
  const last = Math.max(...maps.flatMap((m) => [...m.keys()]), 0);
  const places = Array.from({ length: POINTS }, (_, i) => last - (POINTS - 1 - i) * step);
  return { last, rows: maps.map((m): Row => places.map((t) => m.get(t) ?? null)) };
}
/** Seconds: a busy server is late by this much at times, and only a longer silence means anything. */
const LATE = 10;

/* ── the last two minutes, kept while the panel is open ── */
const LIVE_KEYS = [
  'netUp',
  'netDown',
  'cpu',
  'mem',
  'diskUsage',
  'swap',
  'tcpCount',
  'udpCount',
  'load1',
  'diskRead',
  'diskWrite',
  'pktUp',
  'pktDown',
] as const;
type LiveKey = (typeof LIVE_KEYS)[number];
const sampleOf = (s: Status): Record<LiveKey, number> => ({
  netUp: s.netIO.up,
  netDown: s.netIO.down,
  cpu: s.cpu.percent,
  mem: s.mem.percent,
  diskUsage: s.disk.percent,
  swap: s.swap.percent,
  tcpCount: s.tcpCount,
  udpCount: s.udpCount,
  load1: s.loads[0] ?? 0,
  diskRead: s.diskIO.read,
  diskWrite: s.diskIO.write,
  pktUp: s.netIO.pktUp ?? 0,
  pktDown: s.netIO.pktDown ?? 0,
});

/** What was read last, one number for each of the keys. */
let read = { last: 0, scope: '', row: [] as Row };
const ring = store({ last: 0, scope: '', data: {} as Record<string, Row> });
const keep = (rows: Row[]) => {
  const full = rows.map((row) => [...Array<null>(POINTS).fill(null), ...row].slice(-POINTS));
  const data = Object.fromEntries(LIVE_KEYS.map((key, i) => [key, full[i]]));
  ring.set({ data, last: read.last, scope: read.scope });
};

/** The notes of the server up to what was just read here. That is among them, and maybe a newer one. */
function joined(notes: Row[]): Row[] {
  const newer = [0, 1, 2].find((back) => {
    const off = read.row.flatMap((v, i) => {
      const note = notes[i].at(-1 - back) ?? null;
      return v === null || note === null ? [] : [Math.abs(v - note)];
    });
    return off.length > 0 && Math.max(...off) < 0.01;
  });
  return notes.map((row, i) => [...row.slice(0, POINTS - 1 - (newer ?? -1)), read.row[i]]);
}

let asking: Promise<void> | null = null;
/** The server has been writing all along: ask it for what was missed. Until then the last picture stays. */
async function catchUp() {
  try {
    const ask = (key: LiveKey) =>
      get<Point[] | null>(`/server/history/${key}/2`, undefined, { timeout: LATE * 1000 });
    const notes = await Promise.all(LIVE_KEYS.map((key) => ask(key).catch(() => null)));
    // The browser's clock may differ from the server's, so join by position, not by time.
    const { rows } = rowsOf(
      notes.map((points) => points ?? []),
      2,
    );
    keep(joined(rows).map((row) => bridge(row, LATE / 2)));
  } finally {
    asking = null;
  }
}

function push(status: Status) {
  const sample = sampleOf(status);
  const row = LIVE_KEYS.map((key) => (status.metricAvailable(key) ? sample[key] : null));
  read = { last: Date.now(), scope: status.resourceScope, row };
  const { last, scope, data } = ring.get();
  if (read.last - last > 7000 || read.scope !== scope) asking ??= catchUp();
  else keep(LIVE_KEYS.map((key, i) => [...data[key], row[i]]));
}
queryClient.getQueryCache().subscribe((event) => {
  if (event.type !== 'updated' || event.action.type !== 'success') return;
  const [area, name] = event.query.queryKey;
  if (area === 'server' && name === 'status' && event.query.state.data) {
    push(event.query.state.data as Status);
  }
});

/** The front page opens with the last two minutes in place. Not at any price: it also opens without. */
export const lookAhead = () =>
  Promise.race([
    queryClient.prefetchQuery(statusQuery).then(() => asking),
    PromiseUtil.sleep(1500),
  ]);
/** Waits until nothing more is being asked for, but no longer than somebody would notice. */
export async function quiet() {
  const enough = performance.now() + 300;
  while (queryClient.isFetching() && performance.now() < enough) await PromiseUtil.sleep(20);
}

/* ── history ─────────────────────────────────────────── */
export function gridOf(
  id: string,
  series: Point[][],
  step: number,
  extra?: Pick<Track, 'limit' | 'live'>,
): Track | null {
  const { last, rows } = rowsOf(series, step);
  if (!last) return null;
  const [a, b] = rows.map((row) => bridge(row, LATE / step));
  return { id, step, last: last * 1000, a, b, ...extra };
}

/** `where` is the part of the address before `/{metric}/{bucket}`. */
export function useHistory(where: string, metric: Metric, step: number, on = true) {
  const names = metric.keys.filter((k): k is string => Boolean(k));
  return useQuery({
    queryKey: ['history', where, names.join(), step],
    queryFn: () => Promise.all(names.map((k) => get<Point[]>(`${where}/${k}/${step}`))),
    refetchInterval: Math.min(60, step) * 1000,
    staleTime: 0,
    enabled: on,
    placeholderData: undefined,
  });
}

export function useTrack(id: MetricId, range: Range, cores = 0, on = true): Track | null {
  const metric = metricOf(id);
  const live = range === 'live';
  const { step } = RANGES[range];
  const limit = metric.limit === 'cores' ? cores : metric.limit;
  const past = useHistory('/server/history', metric, step, on && !live);
  const now = ring.use((r) => r);
  return useMemo(() => {
    const key = `${id}/${range}`;
    if (!live) return past.data ? gridOf(key, past.data, step, { limit }) : null;
    const [a, b] = metric.keys;
    if (!now.data[a]?.length) return null;
    return {
      id: key,
      step,
      last: now.last,
      a: now.data[a],
      b: b ? now.data[b] : undefined,
      limit,
      live,
    };
  }, [id, range, live, past.data, now, metric, limit, step]);
}
export const useRecent = (keys: readonly string[]) => {
  const { data } = ring.use((r) => r);
  return keys.map((k) => data[k] ?? []);
};

/* ── what the server is asked to do ──────────────────── */
const again = () => queryClient.invalidateQueries({ queryKey: keys.server.status() });
export const startCore = async () => {
  await post('/server/restartXrayService');
  await again();
};
export const stopCore = async () => {
  await post('/server/stopXrayService');
  await again();
};
export const installCore = async (version: string) => {
  await post(`/server/installXray/${encodeURIComponent(version)}`);
  await again();
};
export const useCoreVersions = (on: boolean) =>
  useQuery({
    queryKey: ['server', 'xrayVersions'],
    queryFn: () => get<string[]>('/server/getXrayVersion'),
    staleTime: 15 * 6e4,
    enabled: on,
  });
