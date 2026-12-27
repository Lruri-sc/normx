import { detectBalancerCycles } from '@/lib/xray/balancer-loopback';

import { L } from '../ui/lang';
import type { Json } from '../ui/path';
import type { Problems } from '../ui/sheet';
import {
  beyond,
  each,
  isIp,
  isIpRule,
  isListen,
  isNetwork,
  isPorts,
  must,
  notIp,
  notNetwork,
  notRange,
  only,
  portless,
  stray,
  textOf,
  under,
  whole,
} from './checks';
import type { Findings, Limits } from './checks';
import type { CoreDoc } from './core';
import { addressOf } from './dns';
import type { DnsServer } from './dns';
import { groupsIn, isLoopback, outboundsIn } from './exits';
import { fetchingOf, isGeoFile } from './geo';
import { isManaged, many, rulesIn, sitesOf, sourcesOf } from './rules';
import type { Rule } from './rules';

const taken = () => L('名称已存在', 'Name already in use');

/** The core takes any text here and then fails once per connection. */
export function isHook(value: string): boolean {
  if (/^@@?[^@:]+(:\/.*)?$/.test(value) || /^\/[^:]+(:\/.*)?$/.test(value)) return true;
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    return new URL(value).hostname !== '';
  } catch {
    return false;
  }
}
/** A preset, or how many bits to keep of an IPv4 address and, after a plus, of an IPv6 one. */
export function isMask(value: string): boolean {
  if (['', 'quarter', 'half', 'full'].includes(value)) return true;
  const [, four, six = '0'] = /^\/?(\d+)(?:\+\/?(\d+))?$/.exec(value) ?? [];
  return Boolean(four) && Number(four) % 8 === 0 && Number(four) <= 32 && Number(six) <= 128;
}

const LISTS = ['ip', 'localIP', 'user', 'inboundTag', 'protocol', 'process', 'localOS', 'network'];
const PORTS = ['port', 'sourcePort', 'localPort', 'vlessRoute'];
/** A rule without a single condition stops the core. */
export const asksNothing = (rule: Rule) =>
  !sitesOf(rule).length &&
  !sourcesOf(rule).length &&
  ![...LISTS, ...PORTS].some((key) => many(rule[key]).length) &&
  !Object.keys((rule.attrs as Json | undefined) ?? {}).length;

export function ruleTroubles(rule: Rule, tags: string[] = []): Problems {
  const bad: Problems = {
    ...only({
      ip: stray(many(rule.ip), isIpRule, notRange),
      sourceIP: stray(sourcesOf(rule), isIpRule, notRange),
      localIP: stray(many(rule.localIP), isIpRule, notRange),
    }),
    ...beyond(rule, { 'webhook.deduplication': whole(0, 2 ** 32 - 1) }),
  };
  if (!rule.outboundTag && !rule.balancerTag) bad.outboundTag = must();
  for (const key of PORTS) {
    if (!isPorts(many(rule[key]))) {
      bad[key] = L('格式：443, 8000-9000', 'Format: 443, 8000-9000');
    }
  }
  const tag = String(rule.ruleTag ?? '').trim();
  if (tag && tags.includes(tag)) bad.ruleTag = taken();
  else if (isManaged({ ruleTag: tag })) {
    bad.ruleTag = L('该标签由面板保留', 'This tag is reserved by the panel');
  }
  const hook = String((rule.webhook as Json | undefined)?.url ?? '').trim();
  if (hook && !isHook(hook)) {
    bad['webhook.url'] = L('请输入完整的 URL', 'Enter a full URL');
  }
  if (asksNothing(rule)) {
    bad[''] = L('至少设置一个匹配条件', 'Set at least one condition');
  }
  return bad;
}

/** Its own parser has the last word when it is applied; this catches a part left out. */
const isSchedule = (cron: string) => {
  const parts = cron.replace(/^(CRON_)?TZ=\S+\s+/, '');
  return parts.startsWith('@') || parts.split(/\s+/).length === 5;
};

const LIMITS: Limits = {
  'policy.levels.*.handshake': whole(0),
  'policy.levels.*.connIdle': whole(0),
  'policy.levels.*.uplinkOnly': whole(0),
  'policy.levels.*.downlinkOnly': whole(0),
  // -1 is a buffer without an end.
  'policy.levels.*.bufferSize': whole(-1),
  'dns.serveExpiredTTL': whole(0),
  'dns.servers.*.port': whole(1, 65535),
  'dns.servers.*.serveExpiredTTL': whole(0),
  'dns.servers.*.timeoutMs': whole(0),
};
/** With a script the core takes no other word on whom to ask. */
const UNSCRIPTED = {
  dns: ['disableFallback', 'disableFallbackIfMatch', 'enableParallelQuery'],
  server: ['domains', 'skipFallback', 'finalQuery'],
};
function dnsTroubles(dns: Json): Problems {
  const notIpText = (value: unknown) => stray(many(value), isIp, notIp);
  const both = (from: Json, keys: string[]) =>
    Object.fromEntries(
      keys.map((key) => [
        key,
        textOf(dns.script) !== '' &&
          Boolean(Array.isArray(from[key]) ? from[key].length : from[key]) &&
          L('使用脚本时不能设置此项', 'Not available with a script'),
      ]),
    );
  return only({
    ...both(dns, UNSCRIPTED.dns),
    clientIp: notIpText(dns.clientIp),
    ...each('servers', dns.servers, (server) => {
      const own = typeof server === 'string' ? {} : (server ?? {});
      const listed = (key: string) =>
        stray(many(own[key]), (one) => one === '*' || isIpRule(one), notRange);
      return {
        ...both(own, UNSCRIPTED.server),
        address: !addressOf(server as unknown as DnsServer) && must(),
        clientIP: notIpText(own.clientIP),
        expectedIPs: listed('expectedIPs'),
        unexpectedIPs: listed('unexpectedIPs'),
      };
    }),
  });
}
/** The core counts on fewer made-up addresses than the range has room for. */
function poolTroubles({ ipPool, poolSize }: Json): Findings {
  const range = textOf(ipPool);
  if (!isNetwork(range)) return { ipPool: notNetwork('198.18.0.0/15')(range) };
  const [ip, bits] = range.split('/');
  const room = 2 ** ((ip.includes(':') ? 128 : 32) - Number(bits));
  return beyond({ poolSize }, { poolSize: whole(1, room > 2 ** 32 ? undefined : room - 1) });
}

/** Whatever would keep the core from starting, by where it is written. */
export function coreTroubles({ xray }: CoreDoc): Problems {
  const { dns, fakedns, log, metrics } = xray as Record<string, Json | undefined>;
  const listen = textOf(metrics?.listen);
  const bad: Problems = under('xray', {
    ...beyond(xray, LIMITS),
    ...under('dns', dnsTroubles(dns ?? {})),
    ...each('fakedns', Array.isArray(fakedns) ? fakedns : [], poolTroubles),
    'metrics.listen': listen !== '' && !isListen(listen) && portless('127.0.0.1:11111'),
  });
  if (!isMask(String(log?.maskAddress ?? ''))) {
    bad['xray.log.maskAddress'] = L('格式：/16+/64', 'Format: /16+/64');
  }

  const { cron, assets = [] } = fetchingOf(xray);
  if (cron && !isSchedule(cron)) {
    bad['xray.geodata.cron'] = L(
      '格式：分 时 日 月 星期，用空格分隔',
      'Format: minute hour day month weekday, separated by spaces',
    );
  }
  const files = assets.map((a) => a.file);
  assets.forEach(({ url, file }, i) => {
    const at = `xray.geodata.assets.${i}`;
    if (!/^https:\/\/[^\s/]+\S*$/i.test(url)) {
      bad[`${at}.url`] = L('必须以 https:// 开头', 'Must start with https://');
    }
    if (!file) bad[`${at}.file`] = must();
    else if (!isGeoFile(file)) {
      bad[`${at}.file`] = L('仅填写文件名，以 .dat 结尾', 'File name only, ending in .dat');
    } else if (files.indexOf(file) !== i) {
      bad[`${at}.file`] = L('该文件已在列表中', 'This file is already listed');
    }
  });

  const groups = groupsIn(xray);
  const tags = groups.map((g) => g.tag);
  groups.forEach((g, i) => {
    const at = `xray.routing.balancers.${i}`;
    if (!g.tag) bad[`${at}.tag`] = must();
    else if (tags.indexOf(g.tag) !== i) bad[`${at}.tag`] = taken();
    if (!many(g.selector).length)
      bad[`${at}.selector`] = L('至少选择一个出站', 'Select at least one outbound');
  });
  for (const [from, to] of detectBalancerCycles(xray)) {
    bad[`xray.routing.balancers.${tags.indexOf(from)}.fallbackTag`] = L(
      `与“${to}”循环引用`,
      `Circular reference with “${to}”`,
    );
  }
  const names = outboundsIn(xray).map((o) => String(o?.tag ?? ''));
  names.forEach((tag, i) => {
    if (tag && names.indexOf(tag) !== i) bad[`xray.outbounds.${i}.tag`] = taken();
  });

  const rules = rulesIn(xray);
  const marks = rules.map((r) => String(r?.ruleTag ?? '').trim());
  rules.forEach((rule, i) => {
    // The panel leaves a rule that is switched off out of what it hands to the core.
    if (!rule || rule.enabled === false || isManaged(rule)) return;
    const at = `xray.routing.rules.${i}`;
    const others = marks.filter((_, j) => j !== i);
    for (const [key, text] of Object.entries(ruleTroubles(rule, others))) {
      bad[key ? `${at}.${key}` : at] = text;
    }
    const group = String(rule.balancerTag ?? '');
    if (!rule.outboundTag && group && !isLoopback(group) && !tags.includes(group)) {
      bad[`${at}.balancerTag`] = L(`负载均衡“${group}”不存在`, `Balancer “${group}” doesn’t exist`);
    }
  });
  return bad;
}
/** Only what this change brought in: a config that already ran must never get stuck here. */
export function newTroubles(next: CoreDoc, base: CoreDoc): Problems {
  const old = Object.values(coreTroubles(base));
  return Object.fromEntries(
    Object.entries(coreTroubles(next)).filter(([, text]) => !old.includes(text)),
  );
}
