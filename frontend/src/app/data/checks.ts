import { L, NB } from '../ui/lang';
import { getIn } from '../ui/path';
import type { Json } from '../ui/path';
import type { Problems } from '../ui/sheet';

/* ── Findings ─────────────────────────────────────── */
export type Findings = Record<string, string | false | undefined>;
export const must = () => L('必填项', 'Required');
export const textOf = (value: unknown) => String(value ?? '').trim();
/** What is really wrong, left over from everything that was asked. */
export const only = (found: Findings): Problems =>
  Object.fromEntries(Object.entries(found).filter((e): e is [string, string] => Boolean(e[1])));
export const under = (at: string, found: Findings): Problems =>
  Object.fromEntries(Object.entries(only(found)).map(([key, text]) => [`${at}.${key}`, text]));
/** The same questions about every item of a list, each answer in its own place. */
export const each = <T = Json>(at: string, items: unknown, ask: (item: T) => Findings): Problems =>
  Object.assign(
    {},
    ...((items as T[] | undefined) ?? []).map((item, i) => under(`${at}.${i}`, ask(item))),
  );
/** What there is to say about the first one that does not fit in. */
export function stray(
  items: readonly string[],
  fits: (one: string) => boolean,
  say: (one: string) => string,
): string | undefined {
  const odd = items.find((one) => !fits(one));
  return odd === undefined ? undefined : say(odd);
}
/** Trouble that was already there does not stand in the way of another change. */
export const added = (now: Problems, before: Problems): Problems =>
  Object.fromEntries(Object.entries(now).filter(([key, text]) => before[key] !== text));

/* ── Numbers ──────────────────────────────────────── */
export interface Limit {
  from: number;
  to: number;
  /** One more it takes, outside of the two: as a rule a 0 that stands for "not set". */
  also?: number;
  /** Two of them with a dash between are fine as well, or only with the smaller one first. */
  span?: 'any' | 'rising';
}
export type Limits = Record<string, Limit>;
export const whole = (from = -Infinity, to = Infinity, also?: number): Limit => ({
  from,
  to,
  also,
});
export const span = (from = 0, to?: number, also?: number): Limit => ({
  ...whole(from, to, also),
  span: 'any',
});
export const rising = (from = 0, to?: number): Limit => ({ ...whole(from, to), span: 'rising' });

const within = (text: string, { from, to, also }: Limit) => {
  const n = Number(text);
  return n === also || (Number.isInteger(n) && n >= from && n <= to);
};
function fits(value: unknown, limit: Limit): boolean {
  const text = String(value).trim();
  if (!limit.span) return within(text, limit);
  const [, low, high = low] = /^(-?\d+)(?:-(-?\d+))?$/.exec(text) ?? [];
  if (low === undefined || !within(low, limit) || !within(high, limit)) return false;
  return limit.span === 'any' || Number(low) <= Number(high);
}
function say({ from, to, span: two }: Limit): string {
  if (two) {
    const least = from > 0 ? L(`，不小于 ${from}`, `, ${from} or more`) : '';
    return two === 'any'
      ? L(
          `请输入整数或范围，如 10-20${least}`,
          `Enter a whole number or a range, such as 10-20${least}`,
        )
      : L(
          `请输入整数或从小到大的范围，如 10-20${least}`,
          `Enter a whole number or an ascending range, such as 10-20${least}`,
        );
  }
  if (from === -Infinity) return L('请输入整数', 'Enter a whole number');
  return to === Infinity
    ? L(`请输入不小于 ${from} 的整数`, `Enter a whole number, ${from} or more`)
    : L(`请输入 ${from} 到 ${to}${NB}之间的整数`, `Enter a whole number from ${from} to ${to}`);
}

/** Where a pattern leads: a `*` is each item of a list, or each key of an object. */
function places(root: unknown, pattern: string): string[] {
  const [head, ...rest] = pattern.split('.*');
  if (!rest.length) return [pattern];
  const all = getIn(root, head);
  if (typeof all !== 'object' || all === null) return [];
  return Object.keys(all).flatMap((key) => places(root, `${head}.${key}${rest.join('.*')}`));
}
const isBlank = (value: unknown) =>
  value === undefined || value === null || String(value).trim() === '';
/** Every number that is not one, or not within its limits. A blank one is not set. */
export function beyond(root: unknown, limits: Limits): Problems {
  const bad: Problems = {};
  for (const [pattern, limit] of Object.entries(limits)) {
    for (const place of places(root, pattern)) {
      const value = getIn(root, place);
      if (!isBlank(value) && !fits(value, limit)) bad[place] = say(limit);
    }
  }
  return bad;
}
/* ── Addresses and ports ──────────────────────────── */
const IPV4 = /^(0|[1-9]\d{0,2})(\.(0|[1-9]\d{0,2})){3}$/;
export const isIpv4 = (host: string) =>
  IPV4.test(host) && host.split('.').every((n) => Number(n) <= 255);
export function isIp(host: string): boolean {
  if (!host.includes(':')) return isIpv4(host);
  try {
    return new URL(`http://[${host}]`).hostname !== '';
  } catch {
    return false;
  }
}
/** A whole network such as 10.0.0.0/8. */
export function isNetwork(text: string): boolean {
  const [ip, bits, more] = text.split('/');
  if (more !== undefined || !/^\d{1,3}$/.test(bits ?? '') || !isIp(ip)) return false;
  return Number(bits) <= (ip.includes(':') ? 128 : 32);
}
export const isRange = (text: string) => isIp(text) || isNetwork(text);
/** What the core takes for an IP: a range or a named list, or everything but that. */
export const isIpRule = (text: string) =>
  isRange(text.replace(/^!/, '')) || /^!?(geoip|ext|ext-ip):./.test(text);
export const notNetwork = (like: string) => (odd: string) =>
  L(`“${odd}”格式错误，示例：${like}`, `“${odd}” is invalid. Example: ${like}`);
export const notIp = (odd: string) => L(`“${odd}”不是有效的 IP`, `“${odd}” is not a valid IP`);
export const notRange = (odd: string) =>
  L(`“${odd}”不是有效的 IP 或网段`, `“${odd}” is not a valid IP or range`);

/** A tunnel has room for one address of each kind. */
export function crowded(ranges: readonly string[]): string | false {
  const six = ranges.filter((one) => one.includes(':')).length;
  return (
    Math.max(six, ranges.length - six) > 1 &&
    L('最多一个 IPv4 网段和一个 IPv6 网段', 'At most one IPv4 and one IPv6 range')
  );
}

export const portless = (like: string) =>
  L(`缺少端口，示例：${like}`, `The port is missing. Example: ${like}`);
const isPort = (text: string) => /^(0|[1-9]\d*)$/.test(text) && Number(text) <= 65535;
export function isHostPort(text: string): boolean {
  const [, port] = /^(?:\[[\da-f:.]+\]|[^\s:[\]]+):(\d+)$/i.exec(text) ?? [];
  return port !== undefined && isPort(port) && Number(port) > 0;
}
/** The same with every address there is, or the one asked for, when nothing is in front: `:443`. */
export const isListen = (text: string) => isHostPort(text.replace(/^:/, 'any:'));
/** Each a port, two with a dash between, or a value the core reads from its environment. */
export const isPorts = (parts: string[]) =>
  parts.every((part) => {
    if (part.includes('env:')) return true;
    const ends = part.trim().split('-');
    return ends.length < 3 && ends.every(isPort) && Number(ends[0]) <= Number(ends.at(-1));
  });
