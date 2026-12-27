import type { Door, Person, Seen } from '../../data/people';
import { doorName, usedOf } from '../../data/people';
import { GB, size } from '../../ui/format';
import { NB, zh } from '../../ui/lang';
import type { Pair } from '../../ui/lang';
import { store } from '../../ui/store';

export type Only = '' | 'on' | 'need' | 'cut' | 'off';
export type Column = 'name' | 'used' | 'until' | 'seen';
export interface Sift {
  via?: number;
  server?: number;
  protocol?: string;
  from?: number;
  to?: number;
  least?: number;
  most?: number;
  renews?: boolean;
  telegram?: boolean;
  noted?: boolean;
}
export interface Looking {
  only: Only;
  find: string;
  sort: Column;
  up: boolean;
  deep: boolean;
  sift: Sift;
  picking: boolean;
  picked: ReadonlySet<number>;
  dock: '' | 'via' | 'remove' | 'zero';
}
const FRESH: Looking = {
  only: '',
  find: '',
  sort: 'name',
  up: true,
  deep: false,
  sift: {},
  picking: false,
  picked: new Set(),
  dock: '',
};
/** Kept while someone's page is open, dropped once another section is. */
export const looking = store<Looking>(FRESH);
export const lookAfresh = () => looking.set(FRESH);
/** The list as another page wants it shown, with the filter in sight. */
export const lookFor = (sift: Sift) => looking.set({ ...FRESH, sift, deep: true });
export const stopPicking = () => looking.set({ picking: false, picked: new Set(), dock: '' });

export const FILTERS: Record<Exclude<Only, ''>, { name: Pair; test: (s: Seen) => boolean }> = {
  on: { name: ['在线', 'Online'], test: (s) => s.online && s.k !== 'off' && s.k !== 'cut' },
  need: { name: ['即将失效', 'Expiring soon'], test: (s) => s.k === 'need' },
  cut: { name: ['不可用', 'Unavailable'], test: (s) => s.k === 'cut' },
  off: { name: ['已停用', 'Disabled'], test: (s) => s.k === 'off' },
};
export const COLUMNS: Record<Column, Pair> = {
  name: ['名称', 'Name'],
  used: ['已用流量', 'Data used'],
  until: ['到期时间', 'Expires'],
  seen: ['最近在线', 'Last online'],
};

const renews = (p: Person) => Boolean(p.reset || p.resetDay || p.resetWeekday);
export const siftCount = (sift: Sift) => Object.values(sift).filter((v) => v !== undefined).length;
export function passes(p: Person, sift: Sift, doors: Door[]): boolean {
  const mine = () => doors.filter((d) => p.inboundIds.includes(d.id));
  const until = p.expiryTime ?? 0;
  const { via, server, protocol, from, to, least, most } = sift;
  if (via !== undefined && !p.inboundIds.includes(via)) return false;
  if (server !== undefined && !mine().some((d) => (d.nodeId ?? 0) === server)) return false;
  if (protocol !== undefined && !mine().some((d) => d.protocol === protocol)) return false;
  if (from !== undefined && !(until > 0 && until >= from)) return false;
  if (to !== undefined && !(until > 0 && until < to + 864e5)) return false;
  if (least !== undefined && usedOf(p) < least * GB) return false;
  if (most !== undefined && usedOf(p) > most * GB) return false;
  if (sift.renews !== undefined && renews(p) !== sift.renews) return false;
  if (sift.telegram !== undefined && Boolean(Number(p.tgId)) !== sift.telegram) return false;
  return sift.noted === undefined || Boolean(p.comment) === sift.noted;
}

/** A secret only counts once four characters of it are typed; two would match by accident. */
export function matches(p: Person, find: string): boolean {
  const words = find.trim().toLowerCase();
  if (!words) return true;
  if (`${p.email} ${p.comment ?? ''}`.toLowerCase().includes(words)) return true;
  if (words.length < 4) return false;
  return [p.uuid, p.password, p.auth, p.subId, Number(p.tgId) || '']
    .join(' ')
    .toLowerCase()
    .includes(words);
}

const byName = (a: Person, b: Person) =>
  a.email.localeCompare(b.email, zh() ? 'zh-CN' : 'en', { numeric: true });
/** Everyone online shares the top, in name order, so rows hold still while speeds change. */
export function inOrder(
  people: Person[],
  state: (p: Person) => Seen,
  sort: Column,
  up: boolean,
): Person[] {
  const key: Record<Column, (p: Person) => number> = {
    name: () => 0,
    used: (p) => usedOf(p),
    until: (p) => ((p.expiryTime ?? 0) > 0 ? (p.expiryTime ?? 0) : Infinity),
    seen: (p) => (state(p).online ? -Infinity : -(p.traffic?.lastOnline ?? 0)),
  };
  const of = key[sort];
  const turn = up ? 1 : -1;
  return [...people].sort((a, b) => {
    const [x, y] = [of(a), of(b)];
    if (x !== y) return (x > y ? 1 : -1) * turn;
    return sort === 'name' ? byName(a, b) * turn : byName(a, b);
  });
}

/** “12 / 100 GB”: both in the unit of the limit, so the two can be compared at a glance. */
export function usage(p: Person): string {
  const used = usedOf(p);
  const quota = p.totalGB ?? 0;
  if (!quota) {
    const [value, unit] = size(used);
    return `${value}${NB}${unit}`;
  }
  const [limit, unit] = size(quota);
  const inUnit = (used / quota) * Number(limit);
  const short =
    inUnit > 0 && inUnit < 9.95
      ? inUnit.toFixed(1).replace(/\.0$/, '')
      : String(Math.round(inUnit));
  return `${short} / ${limit}${NB}${unit}`;
}
export const viaShort = (p: Person, doors: Door[]): string[] =>
  doors.filter((d) => p.inboundIds.includes(d.id)).map(doorName);
