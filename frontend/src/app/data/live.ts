import { useQuery } from '@tanstack/react-query';

import { keys } from '@/api/queryKeys';
import { getSharedWebSocketClient } from '@/api/websocket';
import { TRAFFIC_POLL_INTERVAL_S } from '@/lib/traffic/poll-interval';
import { queryClient } from '@/queryClient';
import type { ClientTraffic } from '@/schemas/client';

import { post } from '../api';
import { store } from '../ui/store';

type Rates = Record<string, number>;
type Rows = readonly object[];
export interface TrafficEvent {
  onlineClients?: string[];
  /** Moved since the last sample, per user. Xray, TUIC and the nodes each send their own. */
  clientTraffics?: Rows | null;
  clientTrafficSource?: string;
  clientTrafficIntervalMs?: number;
  /** The same per tag, for entrances and exits of this machine. */
  traffics?: Rows | null;
  nodeTraffics?: Rows | null;
  /** Who is online, and which entrances carried anything, by the server they are on. */
  onlineByGuid?: Record<string, string[]> | null;
  activeInbounds?: Record<string, string[] | null> | null;
}
export interface Live {
  people: Rates;
  entries: Rates;
  exits: Rates;
}
const NOTHING: Live = { people: {}, entries: {}, exits: {} };

/** Bytes per second by name; whatever did not move is left out. */
export function ratesOf(rows: Rows, name: string, seconds: number): Rates {
  const all: Rates = {};
  for (const row of rows as Record<string, unknown>[]) {
    const key = row?.[name];
    const moved = (Number(row?.up ?? row?.Up) || 0) + (Number(row?.down ?? row?.Down) || 0);
    if (typeof key === 'string' && moved > 0) all[key] = (all[key] ?? 0) + moved / seconds;
  }
  return all;
}

const parts = new Map<string, { live: Partial<Live>; until: number }>();
export const live = store<Live>(NOTHING);

const total = (pick: keyof Live) => {
  const all: Rates = {};
  for (const { live: part } of parts.values()) {
    for (const [name, rate] of Object.entries(part[pick] ?? {}))
      all[name] = (all[name] ?? 0) + rate;
  }
  return all;
};
let timer = 0;
function settle() {
  const now = Date.now();
  // A source that went quiet stopped; its last figure must not stay on the page.
  for (const [source, part] of parts) if (part.until <= now) parts.delete(source);
  live.set({ people: total('people'), entries: total('entries'), exits: total('exits') });
  window.clearTimeout(timer);
  const next = Math.min(...[...parts.values()].map((p) => p.until));
  if (Number.isFinite(next)) timer = window.setTimeout(settle, next - now + 50);
}

/** Splits one push into what each source said, each replacing only its own last word. */
export function partsOf(event: TrafficEvent): Map<string, { live: Partial<Live>; ms: number }> {
  const said = new Map<string, { live: Partial<Live>; ms: number }>();
  const ms = Number(event.clientTrafficIntervalMs) || TRAFFIC_POLL_INTERVAL_S * 1000;
  if (Array.isArray(event.clientTraffics)) {
    said.set(`people:${event.clientTrafficSource ?? 'xray'}`, {
      live: { people: ratesOf(event.clientTraffics, 'email', ms / 1000) },
      ms,
    });
  }
  const tagged = (rows: Rows) => {
    const [ins, outs] = [true, false].map((inbound) =>
      rows.filter((r) => ((r as { IsInbound?: boolean }).IsInbound !== false) === inbound),
    );
    return {
      entries: ratesOf(ins, 'Tag', TRAFFIC_POLL_INTERVAL_S),
      exits: ratesOf(outs, 'Tag', TRAFFIC_POLL_INTERVAL_S),
    };
  };
  const span = TRAFFIC_POLL_INTERVAL_S * 1000;
  if (Array.isArray(event.traffics))
    said.set('tags:here', { live: tagged(event.traffics), ms: span });
  if (Array.isArray(event.nodeTraffics)) {
    said.set('tags:nodes', { live: tagged(event.nodeTraffics), ms: span });
  }
  return said;
}

export const PEOPLE = [...keys.clients.root(), 'people'] as const;
type Counted = { email: string; traffic?: ClientTraffic | null };

let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  const socket = getSharedWebSocketClient();
  socket.on('traffic', (payload) => {
    const event = (payload ?? {}) as TrafficEvent;
    if (Array.isArray(event.onlineClients)) {
      queryClient.setQueryData(keys.clients.onlines(), event.onlineClients);
    }
    if (event.onlineByGuid) {
      queryClient.setQueryData(keys.clients.onlinesByGuid(), event.onlineByGuid);
    }
    if (event.activeInbounds) {
      queryClient.setQueryData(keys.clients.activeInbounds(), event.activeInbounds);
    }
    const said = partsOf(event);
    if (!said.size) return;
    for (const [source, part] of said) {
      parts.set(source, { live: part.live, until: Date.now() + Math.min(part.ms * 2, 12e4) });
    }
    settle();
  });
  socket.on('client_stats', (payload) => {
    const { clients } = (payload ?? {}) as { clients?: (ClientTraffic & { email?: string })[] };
    if (!clients?.length) return;
    const fresh = new Map(clients.map((c) => [c.email, c]));
    queryClient.setQueryData<Counted[]>(PEOPLE, (old) =>
      old?.map((p) => {
        const traffic = fresh.get(p.email);
        return traffic ? { ...p, traffic: { ...p.traffic, ...traffic } } : p;
      }),
    );
  });
  socket.connect();
}

export const useOnline = () => {
  listen();
  return (
    useQuery({
      queryKey: keys.clients.onlines(),
      queryFn: async () => (await post<string[] | null>('/clients/onlines')) ?? [],
      staleTime: Infinity,
    }).data ?? []
  );
};
type ByServer<T> = Record<string, T>;
interface Place {
  tag: string;
  enable: boolean;
  nodeId?: number | null;
  originNodeGuid?: string;
}
/** Xray counts users, not entrances: someone is on this one if it moved bytes while they were
 *  online on its server. `undefined` when its server does not say. */
export function onlineAt(
  e: Place,
  online: ByServer<string[]>,
  active: ByServer<string[] | null>,
): string[] | undefined {
  if (!e.enable) return [];
  const server = e.originNodeGuid || (e.nodeId ? `node:${e.nodeId}` : '');
  const [names, tags] = [online[server], active[server]];
  if (!names || tags === undefined) return undefined;
  if (tags === null || tags.includes(e.tag)) return names;
  // A server that could only report in part marks it with a tag nothing can have.
  return tags.includes('\0') ? undefined : [];
}
export function useOnlineAt(): (e: Place) => string[] | undefined {
  listen();
  const { data: online = {} } = useQuery({
    queryKey: keys.clients.onlinesByGuid(),
    queryFn: async () => (await post<ByServer<string[]> | null>('/clients/onlinesByGuid')) ?? {},
    staleTime: Infinity,
  });
  const { data: active = {} } = useQuery({
    queryKey: keys.clients.activeInbounds(),
    queryFn: async () =>
      (await post<ByServer<string[] | null> | null>('/clients/activeInbounds')) ?? {},
    staleTime: Infinity,
  });
  return (e) => onlineAt(e, online, active);
}
export function useRate(kind: keyof Live, name: string): number {
  listen();
  return live.use((now) => now[kind][name] ?? 0);
}
export function useRates(kind: keyof Live): Rates {
  listen();
  return live.use((now) => now[kind]);
}
