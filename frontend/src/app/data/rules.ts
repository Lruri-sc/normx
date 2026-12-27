import { setDefaultOutboundTag } from '@/lib/xray/template-edits';

import { L, list, NB, T } from '../ui/lang';
import type { Pair } from '../ui/lang';
import { same } from '../ui/path';
import type { Json } from '../ui/path';
import { isLoopback } from './exits';
import { isIp } from './checks';
import type { CoreDoc, Template } from './core';

/** One routing rule as the template stores it. */
export type Rule = Json;

/** The core reads a list from an array or from one comma separated string. */
export const many = (value: unknown): string[] =>
  value === undefined || value === null || value === ''
    ? []
    : (Array.isArray(value) ? value : String(value).split(','))
        .map((v) => String(v).trim())
        .filter(Boolean);
/** Two spellings are accepted; when both are there this is the one that counts. */
export const sitesOf = (rule: Rule) => many(rule.domains ?? rule.domain);
export const sourcesOf = (rule: Rule) => many(rule.sourceIP ?? rule.source);

/* ── Names ────────────────────────────────────────── */
const KNOWN: Record<string, Pair> = {
  'geosite:category-ads-all': ['广告', 'Ads'],
  'geosite:category-ads': ['广告', 'Ads'],
  'geosite:category-ai-!cn': ['AI 服务', 'AI services'],
  'geosite:category-porn': ['成人网站', 'Adult sites'],
  'geosite:private': ['内网', 'Local network'],
  'geoip:private': ['内网', 'Local network'],
  'geosite:cn': ['中国网站', 'Sites in China'],
  'geosite:geolocation-cn': ['中国网站', 'Sites in China'],
  'geosite:tld-cn': ['中国网站', 'Sites in China'],
  'geoip:cn': ['中国 IP', 'IPs in China'],
  'geosite:geolocation-!cn': ['非中国网站', 'Sites outside China'],
};
const BRANDS =
  'Netflix YouTube Google Telegram OpenAI Anthropic Spotify Disney GitHub Apple iCloud Microsoft Steam TikTok Twitter Facebook Instagram WhatsApp Discord Reddit Twitch Amazon Cloudflare Bilibili Pinterest PayPal HBO Hulu Speedtest'
    .split(' ')
    .reduce<Record<string, string>>((all, name) => ({ ...all, [name.toLowerCase()]: name }), {});
const PROTOCOL_NAMES: Record<string, Pair> = {
  bittorrent: ['BT 下载', 'BitTorrent'],
  http: ['HTTP', 'HTTP'],
  tls: ['TLS', 'TLS'],
  quic: ['QUIC', 'QUIC'],
};

/** `geosite:netflix` as people would say it. */
export function matcherName(matcher: string): string {
  const known = KNOWN[matcher.toLowerCase()];
  if (known) return T(known);
  const [kind, ...rest] = matcher.split(':');
  const body = rest.join(':');
  if (!rest.length) return matcher;
  if (kind === 'geosite' || kind === 'geoip') {
    const bare = body.replace(/^!?category-/, '');
    if (bare.startsWith('!')) {
      const but = bare.slice(1);
      return L(`非 ${but.toUpperCase()}`, `outside ${but.toUpperCase()}`);
    }
    return BRANDS[bare.toLowerCase()] ?? (kind === 'geoip' ? bare.toUpperCase() : bare);
  }
  if (kind === 'keyword') return L(`包含“${body}”的域名`, `domains with “${body}”`);
  if (kind.startsWith('ext')) return rest.at(-1) as string;
  return /^(domain|full|regexp|dotless)$/.test(kind) ? body : matcher;
}
/** The first of them, and how many more there are. */
export function few(all: string[]): string {
  const names = [...new Set(all)];
  return names.length < 3
    ? list(names)
    : L(`${names[0]} 等 ${names.length}${NB}项`, `${names[0]} and ${names.length - 1} more`);
}

/** What someone called it, or else what it looks for. */
export function ruleName(rule: Rule, entryOf: (tag: string) => string = (tag) => tag): string {
  const own = String(rule.comment ?? '').trim();
  if (own) return own;
  const what = few([...sitesOf(rule), ...many(rule.ip)].map(matcherName));
  const who = few([...many(rule.user), ...many(rule.inboundTag).map(entryOf)]);
  const how = few(many(rule.protocol).map((p) => (PROTOCOL_NAMES[p] ? T(PROTOCOL_NAMES[p]) : p)));
  const port = many(rule.port).join(', ');
  const network = many(rule.network);
  const from = few(sourcesOf(rule));
  const rest = [
    from && L(`来源 ${from}`, `from ${from}`),
    many(rule.sourcePort).length > 0 && L('来源端口', 'source port'),
    many(rule.vlessRoute).length > 0 && L('VLESS 路由', 'VLESS route'),
    few(many(rule.process)),
    few(many(rule.localOS)),
    many(rule.localIP).length > 0 && L('本机 IP', 'local IP'),
    many(rule.localPort).length > 0 && L('本机端口', 'local port'),
    Object.keys((rule.attrs as Json | undefined) ?? {}).length > 0 &&
      L('HTTP 属性', 'HTTP attributes'),
  ];
  const parts = [
    who,
    what,
    how,
    port && L(`端口 ${port}`, `port ${port}`),
    network.length === 1 && network[0].toUpperCase(),
    ...rest,
  ].filter(Boolean);
  return parts.slice(0, 2).join(' · ') || L('全部流量', 'All traffic');
}

/* ── The list ─────────────────────────────────────── */
/** The panel reads its own statistics through this one; switching it off would blind it. */
const isApi = (rule: Rule) => rule.outboundTag === 'api' && many(rule.inboundTag).includes('api');
/** Groups that fall back on each other are joined by rules nobody wrote. */
const isJoint = (rule: Rule) => many(rule.inboundTag).some(isLoopback);
/** Rebuilt by the panel on every save, so that DNS on a private address can be reached. */
export const isManaged = (rule: Rule) => /^xui-dns-allow(-\d+)?$/.test(String(rule.ruleTag ?? ''));

export const rulesIn = (xray: Template) => (xray.routing?.rules ?? []) as Rule[];
export interface Numbered {
  /** Its place among all the rules, hidden ones included. */
  i: number;
  rule: Rule;
}
export const targetOf = (rule: Rule) => String(rule.outboundTag || rule.balancerTag || '');

const CONDITIONS =
  'domain domains ip port source sourceIP sourcePort localIP localPort user vlessRoute inboundTag protocol attrs process localOS'.split(
    ' ',
  );
/** Nothing gets past it, so at the very end it is where the rest goes, not a rule of its own. */
const takesAll = (rule: Rule) =>
  rule.enabled !== false &&
  Boolean(targetOf(rule)) &&
  ['tcp', 'udp'].every((n) => many(rule.network).includes(n)) &&
  CONDITIONS.every((key) =>
    key === 'attrs'
      ? !Object.keys((rule[key] as Json | undefined) ?? {}).length
      : !many(rule[key]).length,
  );
const visible = (xray: Template): Numbered[] =>
  rulesIn(xray)
    .map((rule, i) => ({ i, rule }))
    .filter(({ rule }) => rule && !isApi(rule) && !isJoint(rule) && !isManaged(rule));
export const restRule = (xray: Template) =>
  visible(xray)
    .slice(-1)
    .find((r) => takesAll(r.rule));
export const ownRules = (xray: Template): Numbered[] => {
  const rest = restRule(xray);
  return visible(xray).filter((r) => r.i !== rest?.i);
};

/** The same rule in the list for other servers. They hold a copy, not a link to this one. */
export const twinOf = (doc: CoreDoc, rule: Rule) =>
  doc.shared.rules.findIndex((r) => same(r, rule));
/** A rule and its copy change together. */
export function changeRule(doc: CoreDoc, i: number, change: (rule: Rule) => Rule) {
  const rules = rulesIn(doc.xray);
  const old = rules[i];
  const next = change(old);
  const twin = twinOf(doc, old);
  if (twin >= 0) doc.shared.rules[twin] = next;
  rules[i] = next;
}
export function dropRules(doc: CoreDoc, which: number[]) {
  const rules = rulesIn(doc.xray);
  for (const i of which) {
    const twin = twinOf(doc, rules[i]);
    if (twin >= 0) doc.shared.rules.splice(twin, 1);
  }
  (doc.xray.routing as Json).rules = rules.filter((_, i) => !which.includes(i));
  arrange(doc);
}
/** Trades places with the next one that can be seen, in either direction. */
export function moveRule(doc: CoreDoc, i: number, by: -1 | 1): number {
  const seen = ownRules(doc.xray).map((r) => r.i);
  const to = seen[seen.indexOf(i) + by];
  if (to === undefined) return i;
  const rules = rulesIn(doc.xray);
  [rules[i], rules[to]] = [rules[to], rules[i]];
  arrange(doc);
  return to;
}
/** The other servers read theirs from the top too, so the copies keep the order of the originals. */
export function arrange(doc: CoreDoc) {
  const { shared } = doc;
  const order = rulesIn(doc.xray).filter((rule) => twinOf(doc, rule) >= 0);
  const spots = shared.rules
    .map((rule, i) => ({ rule, i }))
    .filter(({ rule }) => order.some((o) => same(o, rule)))
    .map(({ i }) => i);
  const next = [...shared.rules];
  spots.forEach((at, n) => {
    if (order[n]) next[at] = order[n];
  });
  shared.rules = next;
}
/** New rules go below the ones already there: whatever is above still wins. */
export function addRules(doc: CoreDoc, rules: Rule[]) {
  doc.xray.routing ??= { rules: [] } as never;
  const routing = doc.xray.routing as Json;
  const now = [...rulesIn(doc.xray)];
  const at = restRule(doc.xray)?.i ?? now.length;
  now.splice(at, 0, ...rules.map((r) => ({ type: 'field', ...r })));
  routing.rules = now;
}
/** Whatever no rule catches leaves through the first exit of the list. Only a last rule for
 *  everything can send it to several taken as one, or past a subscription that comes first. */
export function sendRest(doc: CoreDoc, to: { tag: string; group: boolean }, direct: boolean) {
  const last = restRule(doc.xray);
  const rule: Rule = {
    type: 'field',
    network: 'tcp,udp',
    [to.group ? 'balancerTag' : 'outboundTag']: to.tag,
  };
  if (last && direct) dropRules(doc, [last.i]);
  else if (last) changeRule(doc, last.i, () => rule);
  else if (!direct) addRules(doc, [rule]);
  if (direct) setDefaultOutboundTag(doc.xray, to.tag);
}

/* ── Which one was it ─────────────────────────────── */
export interface Asked {
  host: string;
  port: number;
  network: string;
  protocol: string;
  /** Tag of the entrance it comes through. */
  through: string;
  who: string;
}

const inPorts = (ranges: string[], port: number) =>
  ranges.some((range) => {
    const [from, to = from] = range.split('-').map(Number);
    return port >= from && port <= to;
  });
const bits = (ip: string) =>
  ip.split('.').reduce((all, part) => all + Number(part).toString(2).padStart(8, '0'), '');
type Fit = 'yes' | 'no' | 'maybe';
const either = (fits: Fit[]): Fit =>
  fits.includes('yes') ? 'yes' : fits.includes('maybe') ? 'maybe' : 'no';

function siteFits(matcher: string, host: string): Fit {
  const [kind, ...rest] = matcher.toLowerCase().split(':');
  const body = rest.join(':');
  const yes = (ok: boolean): Fit => (ok ? 'yes' : 'no');
  if (!rest.length) return yes(host.includes(kind));
  if (kind === 'full') return yes(host === body);
  if (kind === 'domain') return yes(host === body || host.endsWith(`.${body}`));
  if (kind === 'keyword') return yes(host.includes(body));
  if (kind === 'dotless') return yes(!host.includes('.') && host.includes(body));
  if (kind === 'regexp') {
    try {
      return yes(new RegExp(matcher.slice(7), 'i').test(host));
    } catch {
      return 'maybe';
    }
  }
  return 'maybe';
}
function addressFits(matcher: string, host: string): Fit {
  const [range, size] = matcher.split('/');
  if (!isIp(range)) return 'maybe';
  if (range.includes(':') !== host.includes(':')) return 'no';
  if (range.includes(':'))
    return !size || size === '128' ? (range === host ? 'yes' : 'no') : 'maybe';
  const n = size === undefined ? 32 : Number(size);
  return bits(range).slice(0, n) === bits(host).slice(0, n) ? 'yes' : 'no';
}
/** Whether a rule could have caught this. Lists the core looks up in its data files stay “maybe”. */
export function fits(rule: Rule, q: Asked): Fit {
  const all: Fit[] = [];
  const must = (value: unknown, test: (values: string[]) => Fit) => {
    const values = many(value);
    if (values.length) all.push(test(values));
  };
  const yes = (ok: boolean): Fit => (ok ? 'yes' : 'no');
  const ip = isIp(q.host);
  must(rule.domains ?? rule.domain, (v) =>
    ip ? 'no' : either(v.map((m) => siteFits(m, q.host.toLowerCase()))),
  );
  must(rule.ip, (v) => (ip ? either(v.map((m) => addressFits(m, q.host))) : 'maybe'));
  must(rule.port, (v) => (v.some((p) => /[a-z]/i.test(p)) ? 'maybe' : yes(inPorts(v, q.port))));
  must(rule.network, (v) => yes(v.some((n) => n.toLowerCase() === q.network)));
  must(rule.protocol, (v) => yes(Boolean(q.protocol) && v.some((p) => q.protocol.startsWith(p))));
  must(rule.inboundTag, (v) => yes(v.includes(q.through)));
  must(rule.user, (v) =>
    q.who ? either(v.map((u) => (u.startsWith('regexp:') ? 'maybe' : yes(u === q.who)))) : 'no',
  );
  // The question says nothing about these, so a rule that needs them cannot have matched.
  for (const key of ['sourcePort', 'localIP', 'localPort', 'vlessRoute', 'process', 'localOS']) {
    must(rule[key], () => 'no');
  }
  must(rule.sourceIP ?? rule.source, () => 'no');
  if (Object.keys((rule.attrs as Json | undefined) ?? {}).length) all.push('no');
  return all.includes('no') ? 'no' : all.includes('maybe') ? 'maybe' : 'yes';
}
/** The core says where it goes, not why: the first rule leading there that could have said so. */
export const ruleBehind = (
  rules: Numbered[],
  q: Asked,
  answer: { outboundTag: string; groupTags?: string[] | null },
  works: (rule: Rule) => boolean,
): Numbered | undefined => {
  const leads = ({ rule }: Numbered) =>
    rule.outboundTag
      ? rule.outboundTag === answer.outboundTag
      : (answer.groupTags ?? []).includes(String(rule.balancerTag)) || !answer.groupTags?.length;
  return rules.find((r) => works(r.rule) && leads(r) && fits(r.rule, q) !== 'no');
};
