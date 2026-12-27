import { choice, store } from './store';
import { L, NB, zh } from './lang';
import { BITS, BYTES } from './series';

/** A figure and its unit, kept apart so the unit can be set smaller. */
export type Figure = readonly [string, string];

export const DAY = 864e5;
export const GB = 1024 ** 3;
const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const WEEKDAYS = 'Sun Mon Tue Wed Thu Fri Sat'.split(' ');

export type SpeedUnit = 'bytes' | 'bits';
const unitKept = choice<SpeedUnit>('speedUnit', ['bytes', 'bits']);
export const taste = store<{ unit: SpeedUnit; calendar: 'gregorian' | 'jalalian' }>({
  unit: unitKept.read(),
  calendar: 'gregorian',
});
export function setSpeedUnit(unit: SpeedUnit) {
  unitKept.write(unit);
  taste.set({ unit });
}

const digits = (n: number) => (n >= 100 ? 0 : n >= 10 ? 1 : 2);
const trim = (n: number, places: number) => n.toFixed(places).replace(/\.0+$|(\.\d*?)0+$/, '$1');

export function size(bytes: number): Figure {
  const n = Math.max(0, Number(bytes) || 0);
  if (n < 1024) return [String(Math.round(n)), 'B'];
  const units = ['KB', 'MB', 'GB', 'TB', 'PB'];
  let value = n / 1024;
  let at = 0;
  while (value >= 999.5 && at < units.length - 1) {
    value /= 1024;
    at += 1;
  }
  return [trim(value, at < 1 ? 0 : digits(value)), units[at]];
}

const perSecond = (n: number, base: number, units: string[]): Figure => {
  let value = Math.max(0, Number(n) || 0) / base;
  let at = 0;
  while (value >= 999.5 && at < units.length - 1) {
    value /= base;
    at += 1;
  }
  return [at === 0 ? String(Math.round(value)) : value.toFixed(value >= 100 ? 0 : 1), units[at]];
};
export const bytesRate = (n: number): Figure => perSecond(n, 1024, ['KB/s', 'MB/s', 'GB/s']);
export const rate = (n: number): Figure =>
  taste.get().unit === 'bits' ? perSecond(n * 8, 1000, ['Kbps', 'Mbps', 'Gbps']) : bytesRate(n);
export const rateGrain = () => (taste.get().unit === 'bits' ? BITS : BYTES);
export const percent = (n: number): Figure => [
  n < 10 && n % 1 >= 0.05 ? n.toFixed(1) : String(Math.round(n)),
  '%',
];
export const grouped = (n: number) => Math.round(n).toLocaleString('en-US');
export const whole = (n: number): Figure => [grouped(n), ''];

const tight = (unit: string) => unit === '%' || unit.startsWith('/');
export const plain = ([value, unit]: Figure) =>
  !unit ? value : tight(unit) ? `${value}${unit}` : `${value}${NB}${unit}`;
export const isTight = tight;
export const amount = (bytes: number) => plain(size(bytes));
export const speed = (n: number) => plain(rate(n));

const two = (n: number) => String(n).padStart(2, '0');
const toDate = (at: number | Date) => (at instanceof Date ? at : new Date(at));
export const midnight = (at: number | Date) => {
  const d = toDate(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};
/** The start of a day this many days from now. */
export const inDays = (n: number) => midnight(Date.now() + n * DAY).getTime();
const nights = (from: number | Date, to: number | Date) =>
  Math.round((midnight(to).getTime() - midnight(from).getTime()) / DAY);
export const daysAgo = (at: number | Date) => nights(at, Date.now());
export const clock = (at: number | Date, seconds = false) => {
  const d = toDate(at);
  return [d.getHours(), d.getMinutes(), ...(seconds ? [d.getSeconds()] : [])].map(two).join(':');
};
export const weekday = (at: number | Date) =>
  L(`周${'日一二三四五六'[toDate(at).getDay()]}`, WEEKDAYS[toDate(at).getDay()]);
/** For <input type="date">, in the browser's own time zone. */
export const isoDay = (at: number | Date) => {
  const d = toDate(at);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};

export function day(at: number | Date, withYear = false): string {
  const d = toDate(at);
  if (taste.get().calendar === 'jalalian') {
    return new Intl.DateTimeFormat(zh() ? 'zh-CN-u-ca-persian' : 'en-US-u-ca-persian', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(d);
  }
  const today = new Date();
  const far = withYear || Math.abs(d.getTime() - today.getTime()) > 300 * DAY;
  if (!zh()) {
    return `${MONTHS[d.getMonth()]}${NB}${d.getDate()}${far ? `, ${d.getFullYear()}` : ''}`;
  }
  return `${far ? `${d.getFullYear()}${NB}年 ` : ''}${d.getMonth() + 1}${NB}月${NB}${d.getDate()}${NB}日`;
}
/** Today only needs the time, any other day needs its date as well. */
export const moment = (at: number | Date) =>
  midnight(at).getTime() === midnight(Date.now()).getTime() ? clock(at) : `${day(at)} ${clock(at)}`;

export function ago(at: number | null | undefined): string {
  if (!at) return L('从未连接', 'Never');
  const minutes = Math.max(0, Math.floor((Date.now() - at) / 6e4));
  if (minutes < 1) return L('刚刚', 'Just now');
  if (minutes < 60) return L(`${minutes}${NB}分钟前`, `${minutes}${NB}min ago`);
  const days = daysAgo(at);
  const hours = Math.round(minutes / 60);
  if (days < 1) return L(`${hours}${NB}小时前`, `${hours}${NB}h ago`);
  if (days === 1) return L('昨天', 'Yesterday');
  if (days < 60) return L(`${days}${NB}天前`, `${days}${NB}days ago`);
  return day(at);
}
/** Whole calendar days, so “3 days left” does not change with the hour of the day. */
export const daysUntil = (at: number) => nights(Date.now(), at);
export function lasting(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  if (s < 60) return L(`${s}${NB}秒`, `${s}${NB}s`);
  if (s < 3600) return L(`${Math.floor(s / 60)}${NB}分钟`, `${Math.floor(s / 60)}${NB}min`);
  if (s < 172800) return L(`${Math.floor(s / 3600)}${NB}小时`, `${Math.floor(s / 3600)}${NB}h`);
  return L(`${Math.floor(s / 86400)}${NB}天`, `${Math.floor(s / 86400)}${NB}days`);
}
