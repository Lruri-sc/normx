import { parseOutboundLink } from '@/api/outboundLink';

import { L } from '../ui/lang';
import { same } from '../ui/path';
import type { Json } from '../ui/path';
import type { CoreDoc } from './core';
import { isLoopback, outboundsIn } from './exits';
import type { Outbound } from './exits';
import { addRules, many } from './rules';
import type { Rule } from './rules';

/** What a pasted text turned out to hold. */
export interface Found {
  entries: Json[];
  rules: Rule[];
  exits: Outbound[];
  links: string[];
}
const objects = (value: unknown): Json[] =>
  Array.isArray(value)
    ? value.filter((v): v is Json => Boolean(v) && typeof v === 'object' && !Array.isArray(v))
    : [];
const isRule = (x: Json) => 'outboundTag' in x || 'balancerTag' in x || x.type === 'field';
const isEntry = (x: Json) => 'port' in x && 'protocol' in x;
const isExit = (x: Json) => typeof x.protocol === 'string';

/** One of these, a list of them, or a whole configuration: it is told by what is inside. */
export function recognise(text: string): Found {
  const found: Found = { entries: [], rules: [], exits: [], links: [] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    found.links = text
      .split(/\s+/)
      .filter((word) => /^[a-z][a-z\d+.-]*:\/\/\S/i.test(word) && !/^(ftp|file):/i.test(word));
    return found;
  }
  const sort = (x: Json) => {
    if (isRule(x)) found.rules.push(x);
    else if (isEntry(x)) found.entries.push(x);
    else if (isExit(x)) found.exits.push(x);
  };
  if (Array.isArray(parsed)) objects(parsed).forEach(sort);
  else if (parsed && typeof parsed === 'object') {
    const whole = parsed as Json;
    if (isRule(whole) || isExit(whole)) sort(whole);
    else {
      const routing = (whole.routing ?? {}) as Json;
      [whole.inbounds, whole.outbounds, whole.rules, routing.rules].flatMap(objects).forEach(sort);
    }
  }
  // These belong to the panel that wrote the file; this one has its own.
  found.entries = found.entries.filter((x) => x.tag !== 'api');
  found.exits = found.exits.filter((x) => x.tag !== 'api' && !isLoopback(String(x.tag ?? '')));
  found.rules = found.rules.filter(
    (r) =>
      r.outboundTag !== 'api' &&
      !many(r.inboundTag).some(isLoopback) &&
      !/^xui-dns-allow/.test(String(r.ruleTag ?? '')),
  );
  return found;
}

/** `warp`, `warp-2`, `warp-3`: the core refuses two outbounds under one tag. */
export function freeTag(want: string, taken: readonly string[]): string {
  const stem = want.trim() || 'exit';
  if (!taken.includes(stem)) return stem;
  let n = 2;
  while (taken.includes(`${stem}-${n}`)) n += 1;
  return `${stem}-${n}`;
}

/** Adds what is not there yet, at the end. Rules that came along keep pointing at the right one. */
export function addExits(
  doc: CoreDoc,
  raws: Outbound[],
  rules: Rule[] = [],
  /** Names used outside the template, by subscriptions and by users who lend a way out. */
  others: readonly string[] = [],
): string[] {
  const mine = outboundsIn(doc.xray);
  const groups = ((doc.xray.routing?.balancers ?? []) as { tag?: string }[]).map((b) =>
    String(b.tag ?? ''),
  );
  const taken = [...mine.map((o) => String(o.tag ?? '')), ...groups, ...others];
  const renamed: Record<string, string> = {};
  const added: Outbound[] = [];
  for (const raw of raws) {
    if (mine.some((o) => same(o, raw))) continue;
    const old = String(raw.tag ?? '');
    const tag = freeTag(old || String(raw.protocol), taken);
    taken.push(tag);
    if (old && tag !== old) renamed[old] = tag;
    added.push({ ...raw, tag });
  }
  doc.xray.outbounds = [...mine, ...added] as never;
  if (rules.length) {
    addRules(
      doc,
      rules.map((r) => {
        const to = renamed[String(r.outboundTag ?? '')];
        return to ? { ...r, outboundTag: to } : r;
      }),
    );
  }
  return added.map((o) => String(o.tag));
}

/** Reads each share link the way the core would; the first one that cannot be read stops it. */
export async function exitsFrom(links: string[]): Promise<Outbound[]> {
  const all: Outbound[] = [];
  for (const link of links) {
    const answer = await parseOutboundLink(link, { includeProxy: true });
    if (!answer.ok) {
      throw new Error(
        L(`无法识别的链接：${link.slice(0, 40)}`, `Unrecognized link: ${link.slice(0, 40)}`),
      );
    }
    all.push(answer.outbound);
  }
  return all;
}
