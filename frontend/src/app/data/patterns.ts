import { post, Refused, why } from '../api';
import { L } from '../ui/lang';
import type { Json } from '../ui/path';
import type { Problems } from '../ui/sheet';
import { only } from './checks';
import type { Findings } from './checks';
import type { Template } from './core';
import type { DnsServer } from './dns';
import { many, rulesIn, sitesOf } from './rules';

/** Go reads patterns its own way, so the panel has to say whether it can read these. */
export async function patternTrouble(patterns: readonly string[]): Promise<string | undefined> {
  const said = await Promise.all(
    patterns.map(async (regex) => {
      try {
        await post('/setting/validateRegex', { regex });
        return undefined;
      } catch (e) {
        if (!(e instanceof Refused && /^Regular expression /.test(e.raw))) throw e;
        return `“${regex}”${L('', ' ')}${why(e)}`;
      }
    }),
  );
  return said.find(Boolean);
}

/** The patterns in a rule, by the row they are written in. */
export function patternsOf(rule: Json): Record<string, string[]> {
  return {
    domain: regexps(sitesOf(rule)),
    attrs: Object.values((rule.attrs ?? {}) as Json) as string[],
  };
}
const regexps = (sites: string[]) =>
  sites.filter((site) => site.startsWith('regexp:')).map((site) => site.slice(7));

/** All of them in the template. A rule that is switched off never reaches the core. */
export function patternsIn(xray: Template): Record<string, string[]> {
  const { servers = [], hosts = {} } = (xray.dns ?? {}) as { servers?: DnsServer[]; hosts?: Json };
  const all: Record<string, string[]> = { 'xray.dns.hosts': regexps(Object.keys(hosts)) };
  servers.forEach((server, i) => {
    if (typeof server === 'object') {
      all[`xray.dns.servers.${i}.domains`] = regexps(many(server?.domains));
    }
  });
  rulesIn(xray).forEach((rule, i) => {
    if (!rule || rule.enabled === false) return;
    for (const [key, patterns] of Object.entries(patternsOf(rule))) {
      all[`xray.routing.rules.${i}.${key}`] = patterns;
    }
  });
  return all;
}
/** What is wrong with the ones that were not there before. */
export async function patternTroubles(
  next: Record<string, string[]>,
  base: Record<string, string[]> = {},
): Promise<Problems> {
  const known = new Set(Object.values(base).flat());
  const found: Findings = {};
  await Promise.all(
    Object.entries(next).map(async ([key, patterns]) => {
      found[key] = await patternTrouble(patterns.filter((one) => !known.has(one)));
    }),
  );
  return only(found);
}
