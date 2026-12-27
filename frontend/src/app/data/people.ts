import { useCallback, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';

import { markLocalInvalidate } from '@/api/invalidationTracker';
import { keys } from '@/api/queryKeys';
import { parseOutboundLink } from '@/api/outboundLink';
import { normalizeClientHwids } from '@/lib/clients/hwid-log';
import { normalizeClientIps } from '@/lib/clients/ip-log';
import { normalizeClientUsageHistory } from '@/lib/clients/usage-history';
import { queryClient } from '@/queryClient';
import {
  ClientHydrateSchema,
  hasForbiddenClientChars,
  InboundOptionsSchema,
  WireguardDevicesSchema,
} from '@/schemas/client';
import type { ClientRecord, InboundOption } from '@/schemas/client';
import {
  ExternalShareLinkValueSchema,
  ExternalSubscriptionValueSchema,
} from '@/schemas/external-link';
import type { ExternalLinkInput } from '@/schemas/external-link';
import { publicHostOf } from '@/api/queries/defaultSettings';
import { useRawHostsQuery } from '@/api/queries/useRawHostsQuery';
import type { RawHost } from '@/api/queries/useRawHostsQuery';
import { FileManager, Wireguard } from '@/utils';

import { del, get, json, post, Refused, revise, why } from '../api';
import { ago, amount, DAY, daysUntil, GB, speed } from '../ui/format';
import { L, NB, T } from '../ui/lang';
import type { Pair } from '../ui/lang';
import { useDraft } from '../ui/sheet';
import type { Problems, Saved, Sheet } from '../ui/sheet';
import { added, beyond, whole } from './checks';
import { isDown, useDefaults, useNodes } from './nodes';
import { PEOPLE, useOnline, useRates } from './live';

export interface Person extends ClientRecord {
  id: number;
  inboundIds: number[];
}
/** The people an address names, as in `?ids=3,8`. */
export function useChosen(): Person[] {
  const [params] = useSearchParams();
  const { data } = usePeople();
  const ids = params.get('ids') ?? '';
  return useMemo(() => {
    const chosen = ids.split(',').map(Number);
    return (data ?? []).filter((p) => chosen.includes(p.id));
  }, [data, ids]);
}
/** By number: a name may hold any character, may change, and may even be “new”. */
export const personPath = (p: Pick<Person, 'id'>) => `/users/${p.id}`;
/** An entrance as the user pages need it: who may use it is a list of these. */
export type Door = InboundOption & { enable?: boolean };

const SHARED = new Set([
  'shadowsocks',
  'vless',
  'vmess',
  'trojan',
  'hysteria',
  'wireguard',
  'mtproto',
  'amneziawg',
  'tuic',
  'masque',
]);
export const usePeople = () =>
  useQuery({
    queryKey: PEOPLE,
    queryFn: async () =>
      ((await get<Person[] | null>('/clients/list')) ?? []).map((p) => ({
        ...p,
        inboundIds: p.inboundIds ?? [],
      })),
    staleTime: Infinity,
    refetchOnWindowFocus: 'always',
  });
export const useDoors = () => {
  const query = useQuery({
    queryKey: keys.inbounds.options(),
    queryFn: async () =>
      InboundOptionsSchema.parse((await get('/inbounds/options')) ?? []) as Door[],
    staleTime: Infinity,
  });
  const { data } = query;
  return {
    ...query,
    doors: useMemo(() => (data ?? []).filter((d) => SHARED.has(d.protocol ?? '')), [data]),
  };
};
export { entryName as doorName } from './protocols';

export function refreshPeople() {
  markLocalInvalidate();
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: keys.clients.root() }),
    queryClient.invalidateQueries({ queryKey: keys.inbounds.root() }),
    queryClient.invalidateQueries({ queryKey: keys.xray.config() }),
  ]);
}

/* ── How someone is doing ─────────────────────────── */
export const usedOf = (p: Pick<Person, 'traffic'>) => (p.traffic?.up ?? 0) + (p.traffic?.down ?? 0);
/** Older panels kept no time of it: without one, what was used still tells that they connected. */
export const isNew = (p: Pick<Person, 'traffic'>) => !p.traffic?.lastOnline && !usedOf(p);
type Limits = Pick<ClientRecord, 'totalGB' | 'expiryTime'>;
/** Out of data or past the end date: the panel switches such a user off by itself. */
export const isSpent = (limits: Limits, used: number, now = Date.now()) =>
  ((limits.totalGB ?? 0) > 0 && used >= (limits.totalGB ?? 0)) ||
  ((limits.expiryTime ?? 0) > 0 && (limits.expiryTime ?? 0) <= now);

export interface State {
  k: 'on' | 'need' | 'cut' | 'off' | '';
  why: 'quota' | 'until' | 'down' | '';
  text: string;
}
export interface Around {
  online: boolean;
  rate: number;
  /** Every entrance this person has is on a server that cannot be reached. */
  cut: boolean;
  /** When to start warning: days before the end, bytes before the limit. 0 is never. */
  soon: { days: number; bytes: number };
}
export function stateOf(p: Person, { online, rate, cut, soon }: Around): State {
  const quota = p.totalGB ?? 0;
  const until = p.expiryTime ?? 0;
  const left = quota > 0 ? quota - usedOf(p) : Infinity;
  if (left <= 0) return { k: 'cut', why: 'quota', text: L('流量已用尽', 'Data used up') };
  if (until > 0 && until <= Date.now())
    return { k: 'cut', why: 'until', text: L('已到期', 'Expired') };
  if (p.enable === false) return { k: 'off', why: '', text: L('已停用', 'Disabled') };
  if (cut) return { k: 'cut', why: 'down', text: L('服务器离线', 'Server offline') };
  if (left < soon.bytes) {
    return { k: 'need', why: 'quota', text: L(`剩余${NB}${amount(left)}`, `${amount(left)} left`) };
  }
  if (until > 0 && until - Date.now() < soon.days * DAY) {
    const days = daysUntil(until);
    return {
      k: 'need',
      why: 'until',
      text: days
        ? L(`剩余${NB}${days}${NB}天`, `${days}${NB}${days === 1 ? 'day' : 'days'} left`)
        : L('今天到期', 'Expires today'),
    };
  }
  if (online) return { k: 'on', why: '', text: speed(rate) };
  const last = p.traffic?.lastOnline;
  return { k: '', why: '', text: last || isNew(p) ? ago(last) : L('离线', 'Offline') };
}

export function useSoon() {
  const { expireDiff = 0, trafficDiff = 0 } = useDefaults() as Record<string, number>;
  return useMemo(
    () => ({ days: Number(expireDiff), bytes: Number(trafficDiff) * GB }),
    [expireDiff, trafficDiff],
  );
}
export interface Seen extends State {
  online: boolean;
  rate: number;
}
/** One answer for everyone, so the list, the counts and the page of one person agree. */
export function useStates(): (p: Person) => Seen {
  const online = useOnline();
  const rates = useRates('people');
  const soon = useSoon();
  const { nodes } = useNodes();
  const { doors } = useDoors();
  return useMemo(() => {
    const here = new Set(online);
    const lost = new Set(nodes.filter(isDown).map((n) => n.id));
    const cut = new Set(doors.filter((d) => d.nodeId && lost.has(d.nodeId)).map((d) => d.id));
    return (p) => {
      const around = {
        online: here.has(p.email),
        rate: rates[p.email] ?? 0,
        cut: cut.size > 0 && p.inboundIds.length > 0 && p.inboundIds.every((id) => cut.has(id)),
        soon,
      };
      return { ...stateOf(p, around), online: around.online, rate: around.rate };
    };
  }, [online, rates, soon, nodes, doors]);
}

/* ── What can be done to them, at once ────────────── */
// Names like “.” cannot be part of a path, so those go in the query instead.
const at = (email: string, action: 'get' | 'update' | 'del') =>
  email === '.' || email === '..'
    ? `/clients/${action}?email=${encodeURIComponent(email)}`
    : `/clients/${action}/${encodeURIComponent(email)}`;
const one = (email: string) => encodeURIComponent(email);

type Was = Pick<Person, 'email' | 'totalGB' | 'expiryTime' | 'enable'>;
/** More time or data also lets in someone the panel had switched off for running out. */
const extended = (p: Person, more: Limits) => ({
  ...more,
  ...(p.enable === false && isSpent(p, usedOf(p)) && !isSpent({ ...p, ...more }, usedOf(p))
    ? { enable: true }
    : {}),
});
export const later = (p: Person, days: number): number => {
  const until = p.expiryTime ?? 0;
  if (until < 0) return until - days * DAY;
  return Math.max(until, Date.now()) + days * DAY;
};
const asWas = ({ totalGB = 0, expiryTime = 0, enable = true }: Was) => ({
  totalGB,
  expiryTime,
  enable,
});
const each = async (people: Person[], patch: (p: Person) => Record<string, unknown>) => {
  for (const p of people) await json(at(p.email, 'update'), patch(p));
  await refreshPeople();
};
export const renew = (people: Person[], days: number) =>
  each(
    people.filter((p) => p.expiryTime),
    (p) => extended(p, { totalGB: p.totalGB, expiryTime: later(p, days) }),
  );
export const topUp = (people: Person[], bytes: number) =>
  each(
    people.filter((p) => p.totalGB),
    (p) => extended(p, { totalGB: (p.totalGB ?? 0) + bytes, expiryTime: p.expiryTime }),
  );
export const putBack = (people: Person[]) => each(people, asWas);

const emails = (people: Pick<Person, 'email'>[]) => people.map((p) => p.email);
export const setEnabled = async (people: Person[], on: boolean) => {
  await json(`/clients/${on ? 'bulkEnable' : 'bulkDisable'}`, { emails: emails(people) });
  await refreshPeople();
};
export const zeroUsage = async (people: Person[]) => {
  await json('/clients/bulkResetTraffic', { emails: emails(people) });
  await refreshPeople();
};
export const zeroEveryone = async () => {
  await post('/clients/resetAllTraffics');
  await refreshPeople();
};
export const removePeople = async (people: Pick<Person, 'email'>[]) => {
  if (people.length === 1) await post(at(people[0].email, 'del'));
  else await json('/clients/bulkDel', { emails: emails(people) });
  await refreshPeople();
};
/** The two sweeps are counted by the server, which knows the newest figures. */
export const sweep = async (which: 'delDepleted' | 'delOrphans') => {
  const { deleted = 0 } = await post<{ deleted?: number }>(`/clients/${which}`);
  await refreshPeople();
  return deleted;
};
export const setDoors = async (people: Person[], ids: number[], doors: Door[]) => {
  const names = emails(people);
  const rest = doors.map((d) => d.id).filter((id) => !ids.includes(id));
  await json('/clients/bulkAttach', { emails: names, inboundIds: ids });
  if (rest.length) await json('/clients/bulkDetach', { emails: names, inboundIds: rest });
  await refreshPeople();
};

/** Several people at once. Whatever is left out stays as it is for each of them. */
export interface Sweep {
  addDays: number;
  addBytes: number;
  flow: string;
  limitHwid?: number;
  adTag: string;
  zero: boolean;
  join: number[];
  leave: number[];
  links: OutsideLink[];
}
const REFUSED: Record<string, Pair> = {
  'reduction exceeds remaining time': [
    '缩短的时间超过剩余有效期',
    'the reduction exceeds the remaining time',
  ],
  'reduction exceeds delay window': [
    '缩短的时间超过剩余有效期',
    'the reduction exceeds the remaining time',
  ],
  'reduction exceeds remaining quota': [
    '减少的流量超过剩余流量',
    'the reduction exceeds the remaining data',
  ],
  'flow not supported on inbound': ['入站不支持 Flow', 'their inbounds don’t support Flow'],
  'adTag not supported on inbound': ['没有 MTProto 入站', 'they have no MTProto inbound'],
};
/** Returns who was left as they were, and why, beyond what the page already says. */
export async function changeAll(people: Person[], next: Sweep): Promise<string[]> {
  const who = emails(people);
  const { addDays, addBytes, flow, limitHwid, adTag, zero, join, leave, links } = next;
  const left: string[] = [];
  try {
    if (addDays || addBytes || flow || adTag || limitHwid !== undefined) {
      const { skipped } = await json<{ skipped?: { email: string; reason: string }[] | null }>(
        '/clients/bulkAdjust',
        { emails: who, addDays, addBytes, flow, adTag, limitHwid },
      );
      for (const { email, reason } of skipped ?? []) {
        if (!reason.startsWith('unlimited'))
          left.push(`${email}${L('：', ': ')}${T(REFUSED[reason] ?? [reason, reason])}`);
      }
    }
    if (links.length)
      await json('/clients/bulkAdjust', { emails: who, externalLinks: outgoing(links) });
    if (join.length) await json('/clients/bulkAttach', { emails: who, inboundIds: join });
    if (leave.length) await json('/clients/bulkDetach', { emails: who, inboundIds: leave });
    if (zero) await json('/clients/bulkResetTraffic', { emails: who });
  } finally {
    await refreshPeople();
  }
  return left;
}

/* ── One person, read and written ─────────────────── */
export interface PersonDoc {
  client: ClientRecord;
  via: number[];
  links: OutsideLink[];
  /** The address inside each tunnel, by entrance. */
  addresses: Record<string, string>;
}
export type OutsideLink = ExternalLinkInput & { lastFetchAt?: number; lastFetchError?: string };

const DETAIL = (email: string) => [...keys.clients.root(), 'person', email] as const;
export const usePerson = (email: string) =>
  useQuery({
    queryKey: DETAIL(email),
    queryFn: async (): Promise<PersonDoc> => {
      const raw = ClientHydrateSchema.parse(await get(at(email, 'get')));
      const { reverse, ...client } = raw.client;
      return {
        client: reverse?.tag ? { ...client, reverse } : client,
        via: raw.inboundIds,
        links: (raw.externalLinks ?? []).map((l) => ({
          kind: l.kind,
          value: l.value,
          remark: l.remark,
          enable: l.enable,
          expiryTime: l.expiryTime,
          namePrefix: l.namePrefix,
          lastFetchAt: l.lastFetchAt,
          lastFetchError: l.lastFetchError,
        })),
        addresses: Object.fromEntries(
          Object.entries(raw.tunnelAllowedIPs ?? {}).map(([id, ip]) => [id, String(ip)]),
        ),
      };
    },
    enabled: Boolean(email),
    staleTime: Infinity,
    retry: false,
  });

const TUNNELS = ['wireguard', 'amneziawg'];
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const splitIps = (text: string) => text.split(/[\s,，]+/).filter(Boolean);
/** Addresses of an entrance they no longer use must not stay chosen. */
export const boundHosts = (next: PersonDoc, base: PersonDoc, hosts: RawHost[]) => {
  const left = base.via.filter((id) => !next.via.includes(id));
  const bound = next.client.clientHostRuleIds ?? [];
  return left.length
    ? bound.filter((id) => !hosts.some((h) => h.id === id && left.includes(h.inboundId ?? 0)))
    : bound;
};
/** Only what changed is sent: the panel keeps every field that is left out. */
export function patchOf(next: PersonDoc, base: PersonDoc, doors: Door[], used: number) {
  const patch: Record<string, unknown> = {};
  const { client, addresses } = next;
  const RENAMED: Record<string, string> = { uuid: 'id' };
  const SKIP = new Set([
    'privateKey',
    'publicKey',
    'preSharedKey',
    'keepAlive',
    'reverse',
    'traffic',
  ]);
  for (const key of new Set([...Object.keys(client), ...Object.keys(base.client)])) {
    const now = (client as Record<string, unknown>)[key];
    if (SKIP.has(key) || same(now, (base.client as Record<string, unknown>)[key])) continue;
    patch[RENAMED[key] ?? key] = now ?? '';
  }
  if (!same(client.reverse, base.client.reverse)) {
    patch.reverse = client.reverse?.tag ? { tag: client.reverse.tag } : null;
  }
  const mine = doors.filter((d) => next.via.includes(d.id) && TUNNELS.includes(d.protocol ?? ''));
  const tunnel = ['privateKey', 'publicKey', 'preSharedKey', 'keepAlive'] as const;
  const moved = !same(addresses, base.addresses);
  if (
    mine.length &&
    (moved || Object.keys(patch).length || tunnel.some((k) => !same(client[k], base.client[k])))
  ) {
    const rekeyed = client.privateKey && client.privateKey !== base.client.privateKey;
    Object.assign(patch, {
      privateKey: client.privateKey,
      publicKey: rekeyed
        ? Wireguard.generateKeypair(client.privateKey).publicKey
        : client.publicKey,
      ...(client.preSharedKey ? { preSharedKey: client.preSharedKey } : {}),
      ...(client.keepAlive === undefined ? {} : { keepAlive: client.keepAlive }),
    });
    const own = mine.filter((d) => addresses[d.id]);
    if (own.length) {
      patch.allowedIPsByInbound = Object.fromEntries(
        own.map((d) => [d.id, splitIps(addresses[d.id])]),
      );
      patch.allowedIPs = splitIps(addresses[own[0].id]);
    }
  }
  const wasSpent = base.client.enable === false && isSpent(base.client, used);
  if (Object.keys(patch).length && !('enable' in patch) && wasSpent && !isSpent(client, used)) {
    patch.enable = true;
  }
  return patch;
}

export const linkKind = (value: string): OutsideLink['kind'] =>
  /^https?:/i.test(value.trim()) ? 'subscription' : 'link';
export const newLink = (value = ''): OutsideLink => ({
  kind: linkKind(value),
  value,
  remark: '',
  enable: true,
  expiryTime: 0,
  namePrefix: '',
});
export const outgoing = (links: OutsideLink[]): ExternalLinkInput[] =>
  links
    .filter((l) => l.value.trim())
    .map((l) => ({
      kind: linkKind(l.value),
      value: l.value.trim(),
      remark: (l.remark ?? '').trim(),
      enable: l.enable !== false,
      expiryTime: Number(l.expiryTime) || 0,
      namePrefix: (l.namePrefix ?? '').trim(),
    }));

export const nameTrouble = (name: string): string => {
  const text = name.trim();
  if (!text) return L('请填写名称', 'Name is required');
  if (text === '.' || text === '..') return L('名称无效', 'Invalid name');
  if (hasForbiddenClientChars(text)) {
    return L('名称不能包含空格和斜杠', 'The name can’t contain spaces or slashes');
  }
  return '';
};
/** Links are vetted before anything is saved, so nobody ends up saved without theirs. */
export async function linkTroubles(links: OutsideLink[], path: string): Promise<Problems> {
  const bad: Problems = {};
  await Promise.all(
    links.map(async ({ value }, i) => {
      const text = value.trim();
      if (!text) return;
      const web = linkKind(text) === 'subscription';
      const shape = (
        web ? ExternalSubscriptionValueSchema : ExternalShareLinkValueSchema
      ).safeParse(text);
      if (!shape.success) {
        bad[`${path}.${i}.value`] = L(
          '无法识别，请输入 vless:// 等分享链接或 https:// 订阅地址',
          'Not recognized. Enter a share link such as vless://, or an https:// subscription.',
        );
        return;
      }
      if (web) return;
      const read = await parseOutboundLink(text);
      if (!read.ok) bad[`${path}.${i}.value`] = why(new Refused(read.error));
    }),
  );
  return bad;
}
export const adTagTrouble = (tag: string) =>
  !tag || /^[0-9a-f]{32}$/i.test(tag)
    ? ''
    : L(`需要 32${NB}位十六进制字符`, '32 hexadecimal characters are required');
const isBeat = (text: string) => {
  if (!/^(0|[1-9]\d{0,4})(-(0|[1-9]\d{0,4}))?$/.test(text)) return false;
  const [from, to = from] = text.split('-').map(Number);
  return from <= to && to <= 65535;
};
/** The panel’s own bounds. With no limit written, a person may have five. */
const MOST_DEVICES = 32;
const USUAL_DEVICES = 5;
const roomTrouble = ({ wgDeviceLimit = 0, wireguardDevices }: PersonDoc['client']) => {
  const have = (wireguardDevices?.length ?? 0) + 1;
  if (!Number.isInteger(wgDeviceLimit) || wgDeviceLimit < 0 || wgDeviceLimit > MOST_DEVICES)
    return L(`范围：1${NB}到 ${MOST_DEVICES}`, `Enter 1 to ${MOST_DEVICES}`);
  return have > (wgDeviceLimit || USUAL_DEVICES)
    ? L(
        `已有 ${have}${NB}台设备，请先移除部分设备`,
        `There are ${have} devices already. Remove some first.`,
      )
    : '';
};
/** A person cannot be given less than nothing; 0 is as much as they like. */
const LEAST = Object.fromEntries(
  ['limitIp', 'limitHwid', 'resetMax', 'totalGB'].map((key) => [`client.${key}`, whole(0)]),
);
/** Everything but the name, which is asked for on its own when someone is new. */
export async function troubles({ client, links }: PersonDoc, was?: PersonDoc): Promise<Problems> {
  const beat = String(client.keepAlive ?? '');
  const tag = adTagTrouble(client.adTag ?? '');
  const room = client.wgDeviceLimit === was?.client.wgDeviceLimit ? '' : roomTrouble(client);
  return {
    ...added(beyond({ client }, LEAST), beyond({ client: was?.client }, LEAST)),
    ...(tag ? { 'client.adTag': tag } : {}),
    ...(room ? { 'client.wgDeviceLimit': room } : {}),
    // Older panels stored whatever was typed: only a new value has to be right.
    ...(beat && beat !== String(was?.client.keepAlive ?? '') && !isBeat(beat)
      ? {
          beat: L(
            '请输入 0 到 65535 的秒数或范围，如 20-30',
            'Enter 0 to 65535 seconds, or a range such as 20-30',
          ),
        }
      : {}),
    ...(await linkTroubles(links, 'links')),
  };
}
export function usePersonSheet(
  person: Person | undefined,
  base: PersonDoc | undefined,
): Sheet<PersonDoc> | null {
  const { doors } = useDoors();
  const { hosts } = useRawHostsQuery();
  const email = person?.email ?? '';
  const used = person ? usedOf(person) : 0;
  const save = useCallback(
    async (wanted: PersonDoc, was: PersonDoc): Promise<Saved> => {
      const name = nameTrouble(wanted.client.email);
      const bad = { ...(name ? { 'client.email': name } : {}), ...(await troubles(wanted, was)) };
      if (Object.keys(bad).length) return bad;
      const bound = boundHosts(wanted, was, hosts);
      const next = same(bound, wanted.client.clientHostRuleIds ?? [])
        ? wanted
        : { ...wanted, client: { ...wanted.client, clientHostRuleIds: bound } };
      try {
        const patch = patchOf(next, was, doors, used);
        if (typeof patch.email === 'string') patch.email = patch.email.trim();
        if (Object.keys(patch).length) await json(at(email, 'update'), patch);
        const now = one((patch.email as string) || email);
        const join = next.via.filter((id) => !was.via.includes(id));
        const leave = was.via.filter((id) => !next.via.includes(id));
        if (join.length) await json(`/clients/${now}/attach`, { inboundIds: join });
        if (leave.length) await json(`/clients/${now}/detach`, { inboundIds: leave });
        if (!same(outgoing(next.links), outgoing(was.links))) {
          await json(`/clients/${now}/externalLinks`, { externalLinks: outgoing(next.links) });
        }
      } catch (e) {
        void refreshPeople();
        return why(e);
      }
      await refreshPeople();
      return true;
    },
    [email, doors, hosts, used],
  );
  return useDraft(`person:${person?.id ?? 0}`, base, { name: email, save });
}

/* ── New people ───────────────────────────────────── */
export async function addPeople(names: string[], doc: PersonDoc): Promise<Person[]> {
  const { client } = doc;
  const payload = (email: string) => {
    const { traffic: _traffic, id: _id, uuid, ...rest } = client;
    return {
      client: { ...rest, email, ...(uuid ? { id: uuid } : {}), enable: true },
      inboundIds: doc.via,
    };
  };
  if (names.length === 1) await json('/clients/add', payload(names[0]));
  else {
    const { skipped = [] } = await json<{
      created: number;
      skipped?: { email: string; reason: string }[];
    }>('/clients/bulkCreate', names.map(payload));
    if (skipped?.length) {
      await refreshPeople();
      throw new Refused(skipped[0].reason, skipped[0].email);
    }
  }
  const links = outgoing(doc.links);
  if (links.length) {
    for (const name of names)
      await json(`/clients/${one(name)}/externalLinks`, { externalLinks: links });
  }
  await refreshPeople();
  return peopleNamed(names);
}
const peopleNamed = (names: string[]) => {
  const all = queryClient.getQueryData<Person[]>(PEOPLE) ?? [];
  return names.flatMap((name) => all.find((p) => p.email === name) ?? []);
};
/** The same terms under another name; keys and history stay with the first one. */
export async function duplicate(
  person: Person,
  doc: PersonDoc,
  all: Person[],
): Promise<Person | undefined> {
  const stem = person.email.replace(/-\d+$/, '');
  let n = 2;
  while (all.some((p) => p.email.toLowerCase() === `${stem}-${n}`.toLowerCase())) n += 1;
  const { client } = doc;
  const [made] = await addPeople([`${stem}-${n}`], {
    ...doc,
    addresses: {},
    client: {
      email: '',
      ...Object.fromEntries(
        TERMS.map((key) => [key, client[key]]).filter(([, v]) => v !== undefined),
      ),
    },
  });
  return made;
}
const TERMS = [
  'flow',
  'security',
  'totalGB',
  'expiryTime',
  'reset',
  'resetDay',
  'resetWeekday',
  'resetMax',
  'trafficReset',
  'trafficResetDay',
  'limitIp',
  'limitHwid',
  'wgDeviceLimit',
  'comment',
  'clientHostRuleIds',
  'keepAlive',
  'adTag',
] as const satisfies readonly (keyof ClientRecord)[];

/* ── What they were seen with ─────────────────────── */
export const useHistoryOf = (email: string) =>
  useQuery({
    queryKey: keys.clients.usageHistory(email),
    queryFn: async () =>
      normalizeClientUsageHistory(await get(`/clients/usageHistory/${one(email)}`)),
  });
const IPS = (email: string) => [...keys.clients.root(), 'ips', email] as const;
export const useIps = (email: string) =>
  useQuery({
    queryKey: IPS(email),
    queryFn: async () => normalizeClientIps(await post(`/clients/ips/${one(email)}`)),
  });
export const clearIps = async (email: string) => {
  await post(`/clients/clearIps/${one(email)}`);
  queryClient.setQueryData(IPS(email), []);
};
const HWIDS = (email: string) => [...keys.clients.root(), 'hwids', email] as const;
export const useDevices = (email: string) =>
  useQuery({
    queryKey: HWIDS(email),
    queryFn: async () => normalizeClientHwids(await post(`/clients/hwids/${one(email)}`)),
  });
const again = (email: string) => queryClient.invalidateQueries({ queryKey: HWIDS(email) });
export const blockDevice = async (email: string, id: number, blocked: boolean) => {
  await json(`/clients/hwids/${one(email)}/${id}/block`, { blocked });
  await again(email);
};
export const dropDevice = async (email: string, id?: number) => {
  await del(`/clients/hwids/${one(email)}${id === undefined ? '' : `/${id}`}`);
  await again(email);
};

/* ── WireGuard: one key per device ────────────────── */
const WG = (email: string) => [...keys.clients.root(), 'wireguardDevices', email] as const;
export const useTunnelDevices = (email: string, on: boolean) =>
  useQuery({
    queryKey: WG(email),
    queryFn: async () =>
      WireguardDevicesSchema.parse(await get('/clients/wireguardDevices', { email })),
    enabled: on,
  });
export async function tunnelDevice(
  email: string,
  what: 'add' | 'edit' | 'drop',
  id = '',
  body?: object,
) {
  const query = `?email=${one(email)}`;
  const path = `/clients/wireguardDevices${id && `/${one(id)}`}${query}`;
  if (what === 'add') await json(path, body);
  else if (what === 'drop') await del(path);
  else await revise('PATCH', path, body);
  await queryClient.invalidateQueries({ queryKey: keys.clients.root() });
}

/* ── Subscription addresses ───────────────────────── */
export interface Subscribing {
  on: boolean;
  link: (subId?: string) => string;
  json: (subId?: string) => string;
  clash: (subId?: string) => string;
  happ: boolean;
  publicHost: string;
}
/** Fetched through the panel: the subscription server may answer on another, plainer address. */
export async function saveSubscription(subId: string, format: 'standard' | 'json' | 'clash') {
  const { content } = await get<{ content?: string }>(
    `/clients/subscription/download/${one(subId)}`,
    { format },
  );
  if (!content) throw new Error(L('服务器返回的内容为空', 'The server returned nothing'));
  const end = { standard: 'txt', json: 'json', clash: 'yaml' }[format];
  FileManager.downloadTextFile(content, `subscription-${format}.${end}`);
}
export function useSubscribing(): Subscribing {
  const d = useDefaults() as Record<string, unknown>;
  const publicHost = publicHostOf(d);
  return useMemo(() => {
    const on = Boolean(d.subEnable);
    const from = (uri: unknown, enabled: unknown) => (subId?: string) =>
      on && enabled && uri && subId ? `${String(uri)}${subId}` : '';
    return {
      on,
      link: from(d.subURI, true),
      json: from(d.subJsonURI, d.subJsonEnable),
      clash: from(d.subClashURI, d.subClashEnable),
      happ: on && d.happLinkEnable === true,
      publicHost,
    };
  }, [
    d.subEnable,
    d.subURI,
    d.subJsonURI,
    d.subJsonEnable,
    d.subClashURI,
    d.subClashEnable,
    d.happLinkEnable,
    publicHost,
  ]);
}
export const linksOf = (email: string) => ({
  queryKey: [...keys.clients.root(), 'links', email],
  queryFn: async () => (await get<string[] | null>(`/clients/links/${one(email)}`)) ?? [],
});
export const useLinks = (email: string) => useQuery(linksOf(email));
export const happLink = async (id: number) =>
  (await post<{ encryptedLink: string }>(`/clients/happLink/${id}`)).encryptedLink;
