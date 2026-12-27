import { L } from '../ui/lang';
import type { Json } from '../ui/path';
import type { Problems } from '../ui/sheet';
import { textOf } from './checks';
import { notKey } from './secrets';

const MOST = 4294967295;
type Ends = [low: number, high: number];
/** Spaces are fine around the dash; the panel takes them out. */
function endsOf(value: string): Ends | undefined {
  const [, low, high = low] = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(value) ?? [];
  return low === undefined ? undefined : [Number(low), Number(high)];
}
const isWithin = (ends: Ends | undefined, from: number): ends is Ends =>
  ends !== undefined && ends[0] >= from && ends[0] <= ends[1] && ends[1] <= MOST;
const notRange = (from: number) =>
  L(
    `请输入整数或从小到大的范围，如 100-800${from ? `，不小于 ${from}` : ''}`,
    `Enter a whole number or an ascending range, such as 100-800${from ? `, ${from} or more` : ''}`,
  );

const SIZED = ['r', 'rc', 'rd', 'dz'];
const TAGS = [...SIZED, 'b', 't', 'd', 'ds'];
const LONGEST = 65535;
/** One packet, spelled as a chain of `<tag value>`. */
function isPacket(spec: string): boolean {
  let bytes = 0;
  for (let left = spec; left.includes('<');) {
    const [, inner, rest] = /^[^<]*<([^>]*)>(.*)$/s.exec(left) ?? [];
    if (inner === undefined) return false;
    const [tag, size = '', more] = inner.trim().split(/\s+/);
    if (!TAGS.includes(tag)) return false;
    if (SIZED.includes(tag)) {
      if (!/^\d+$/.test(size) || more !== undefined) return false;
      bytes += Number(size);
    } else if (tag === 'b') bytes += size.replace(/^0x/, '').length / 2;
    else if (tag === 't') bytes += 4;
    left = rest;
  }
  return bytes <= LONGEST;
}

/* ── How AmneziaWG hides itself ───────────────────── */
const HEADERS = ['h1', 'h2', 'h3', 'h4'];
/** Of two that overlap the later one says so, or the only one that is filled in. */
function headerTroubles(s: Json): Problems {
  const bad: Problems = {};
  const own = HEADERS.map((key) => textOf(s[key]));
  const kinds = own.map((value, i): Ends => endsOf(value) ?? [i + 1, i + 1]);
  own.forEach((value, i) => {
    if (!value) return;
    if (!isWithin(endsOf(value), 0)) {
      bad[HEADERS[i]] = notRange(0);
      return;
    }
    const other = kinds.findIndex(
      ([low, high], j) =>
        (j < i || (j > i && !own[j])) && low <= kinds[i][1] && high >= kinds[i][0],
    );
    if (other < 0) return;
    bad[HEADERS[i]] = own[other]
      ? L(`与 H${other + 1} 重叠`, `Overlaps H${other + 1}`)
      : L(
          `H${other + 1} 留空时为 ${other + 1}，此处不能包含该值`,
          `H${other + 1} defaults to ${other + 1}, so this can’t include it`,
        );
  });
  return bad;
}

const TIMES = [
  'rekeyAfterTime',
  'rekeyTimeout',
  'rejectAfterTime',
  'keepaliveTimeout',
  'maxHandshakeAttempts',
];
/** How long WireGuard itself keeps a session before it renews it, and before it drops it. */
const [RENEWS, DROPS] = [120, 180];
function timeTroubles(s: Json): Problems {
  const bad: Problems = {};
  for (const key of TIMES) {
    if (textOf(s[key]) && !isWithin(endsOf(textOf(s[key])), 1)) bad[key] = notRange(1);
  }
  if (bad.rekeyAfterTime || bad.rejectAfterTime) return bad;
  const renews = endsOf(textOf(s.rekeyAfterTime));
  const drops = endsOf(textOf(s.rejectAfterTime));
  const [last, first] = [renews?.[1] ?? RENEWS, drops?.[0] ?? DROPS];
  if (last < first) return bad;
  if (renews) {
    bad.rekeyAfterTime = L(
      `必须小于 RejectAfterTime（小于 ${first}）`,
      `Must be below RejectAfterTime (under ${first})`,
    );
  } else {
    bad.rejectAfterTime = L(
      `必须大于 RekeyAfterTime（大于 ${last}）`,
      `Must be above RekeyAfterTime (over ${last})`,
    );
  }
  return bad;
}

/** What a protected header takes up in front of each packet. */
const ROOM = 12;
/** Everything both ends agree on to look unlike WireGuard; the keys are those of the rows. */
export function tuningTroubles(s: Json): Problems {
  const bad = { ...headerTroubles(s), ...timeTroubles(s) };
  const n = (key: string) => Number(s[key] ?? 0);
  if (n('jmin') > n('jmax')) bad.jmin = L('不能大于 Jmax', 'Can’t be more than Jmax');
  if (n('s1') + 56 === n('s2')) {
    bad.s2 = L('不能等于 S1 + 56', 'Can’t equal S1 + 56');
  }
  const key = textOf(s.headerProtectionKey);
  if (key && !/^[A-Za-z\d+/]{43}=$/.test(key)) bad.headerProtectionKey = notKey();
  else if (key) {
    for (const size of ['s1', 's2', 's3', 's4']) {
      if (n(size) >= ROOM) continue;
      bad[size] = L(
        `设置 HeaderProtectionKey 时不能小于 ${ROOM}`,
        `At least ${ROOM} with a HeaderProtectionKey`,
      );
    }
  }
  const padding = textOf(s.contentPaddingAddition);
  if (padding && !isWithin(endsOf(padding), 0)) bad.contentPaddingAddition = notRange(0);
  for (const i of ['i1', 'i2', 'i3', 'i4', 'i5']) {
    if (isPacket(textOf(s[i]))) continue;
    bad[i] = L('格式：<r 64>，可连续填写多个', 'Format: <r 64>. Several can follow each other.');
  }
  return bad;
}
