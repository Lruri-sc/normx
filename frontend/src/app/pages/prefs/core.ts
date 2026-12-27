import {
  directFreedomStrategy,
  ensureDirectFreedomOutbound,
  isDirectFreedomOutbound,
  setDirectFreedomStrategy,
} from '@/lib/xray/template-edits';

import type { CoreDoc, Template } from '../../data/core';
import { OWN } from '../../ui/form';
import type { Option, Row } from '../../ui/form';
import { keyed, onCopy } from '../../ui/lens';
import type { Json } from '../../ui/path';
import { through } from '../../ui/sheet';
import type { Lenses, Sheet } from '../../ui/sheet';

export const DOMAIN: Option[] = [
  ['AsIs', ['不解析', 'Don’t resolve']],
  ['IPIfNonMatch', ['未匹配时解析', 'Resolve if nothing matches']],
  ['IPOnDemand', ['按需解析', 'Resolve on demand']],
];
export const FREEDOM: Option[] = [
  ['AsIs', ['不解析', 'Don’t resolve']],
  ['UseIP', ['IPv4 和 IPv6', 'IPv4 and IPv6']],
  ['UseIPv4', ['仅 IPv4', 'IPv4 only']],
  ['UseIPv6', ['仅 IPv6', 'IPv6 only']],
  ['UseIPv4v6', ['优先 IPv4', 'Prefer IPv4']],
  ['UseIPv6v4', ['优先 IPv6', 'Prefer IPv6']],
  ['ForceIP', ['IPv4 和 IPv6，解析失败则断开', 'IPv4 and IPv6, drop if unresolved']],
  ['ForceIPv4', ['仅 IPv4，解析失败则断开', 'IPv4 only, drop if unresolved']],
  ['ForceIPv6', ['仅 IPv6，解析失败则断开', 'IPv6 only, drop if unresolved']],
  ['ForceIPv4v6', ['优先 IPv4，解析失败则断开', 'Prefer IPv4, drop if unresolved']],
  ['ForceIPv6v4', ['优先 IPv6，解析失败则断开', 'Prefer IPv6, drop if unresolved']],
];
const LEVEL: Option[] = [
  ['warning', ['警告', 'Warning']],
  ['info', ['信息', 'Info']],
  ['error', ['错误', 'Error']],
  ['debug', ['调试', 'Debug']],
  ['none', ['关闭', 'Off']],
];
const MASK: Option[] = [
  ['', ['不隐藏', 'Off']],
  ['quarter', ['隐藏 1/4', 'Hide a quarter']],
  ['half', ['隐藏 1/2', 'Hide half']],
  ['full', ['全部隐藏', 'Hide all']],
  [OWN, ['保留位数，如 /16+/64', 'Bits to keep, such as /16+/64']],
];

type Doc = CoreDoc;
const onTemplate = (doc: Doc, change: (t: Template) => void): Doc => ({
  ...doc,
  xray: onCopy(change)(doc.xray),
});
const direct = (doc: Doc) =>
  doc.xray.outbounds?.find((o) => isDirectFreedomOutbound(o)) as Json | undefined;
const eyeballs = (doc: Doc) =>
  ((direct(doc)?.streamSettings as Json | undefined)?.sockopt as Json | undefined)
    ?.happyEyeballs as Json | undefined;
const setEyeballs = (doc: Doc, next: Json | undefined): Doc =>
  onTemplate(doc, (t) => {
    const out = ensureDirectFreedomOutbound(t);
    if (!out) return;
    const stream = { ...(out.streamSettings as Json | undefined) };
    const sockopt = { ...(stream.sockopt as Json | undefined) };
    if (next) sockopt.happyEyeballs = next;
    else delete sockopt.happyEyeballs;
    if (Object.keys(sockopt).length) stream.sockopt = sockopt;
    else delete stream.sockopt;
    if (Object.keys(stream).length) out.streamSettings = stream;
    else delete out.streamSettings;
  });
const eye = (key: string) => ({
  get: (doc: Doc) => eyeballs(doc)?.[key],
  set: (doc: Doc, value: unknown) => setEyeballs(doc, { ...eyeballs(doc), [key]: value }),
});
const file = (key: 'access' | 'error', path: string, off: string) => ({
  get: (doc: Doc) => Boolean(doc.xray.log?.[key]) && doc.xray.log?.[key] !== 'none',
  set: (doc: Doc, on: unknown): Doc => ({
    ...doc,
    xray: { ...doc.xray, log: { ...doc.xray.log, [key]: on ? path : off } },
  }),
});

/** Where the core settings live inside the Xray template. */
export const CORE_LENSES: Lenses = {
  'log.level': 'xray.log.loglevel',
  'log.access': file('access', './access.log', 'none'),
  // Without a file, errors go to the panel's own log instead of disappearing.
  'log.error': file('error', './error.log', ''),
  'log.dns': 'xray.log.dnsLog',
  'log.mask': 'xray.log.maskAddress',
  'freedom.strategy': {
    get: (doc: Doc) => directFreedomStrategy(doc.xray),
    set: (doc: Doc, value: unknown) =>
      onTemplate(doc, (t) => setDirectFreedomStrategy(t, String(value))),
  },
  'freedom.happy': {
    get: (doc: Doc) => Boolean(eyeballs(doc)),
    set: (doc: Doc, on: unknown) =>
      setEyeballs(
        doc,
        on
          ? { tryDelayMs: 250, prioritizeIPv6: false, interleave: 1, maxConcurrentTry: 4 }
          : undefined,
      ),
    clears: ['freedom.delay', 'freedom.v6'],
  },
  'freedom.delay': eye('tryDelayMs'),
  'freedom.v6': eye('prioritizeIPv6'),
  'routing.strategy': 'xray.routing.domainStrategy',
  xrayOutboundTestUrl: 'testUrl',
  'stats.inUp': 'xray.policy.system.statsInboundUplink',
  'stats.inDown': 'xray.policy.system.statsInboundDownlink',
  'stats.outUp': 'xray.policy.system.statsOutboundUplink',
  'stats.outDown': 'xray.policy.system.statsOutboundDownlink',
  'metrics.listen': {
    at: 'xray.metrics.listen',
    get: (doc: Doc) => (doc.xray.metrics as Json | undefined)?.listen,
    set(doc: Doc, value: unknown): Doc {
      const { metrics, ...rest } = doc.xray;
      const listen = String(value ?? '').trim();
      const { listen: _old, ...others } = (metrics ?? {}) as Json;
      const next = { ...others, ...(listen && { listen }) };
      if (!Object.keys(next).length) return { ...doc, xray: rest };
      // The core fills its metrics from a stats object, even an empty one.
      return { ...doc, xray: { ...rest, metrics: next, stats: rest.stats ?? {} } };
    },
  },
  ...Object.fromEntries(
    ['connIdle', 'handshake', 'uplinkOnly', 'downlinkOnly', 'bufferSize'].map((key) => [
      `policy.${key}`,
      keyed(`xray.policy.levels.0.${key}`),
    ]),
  ),
};

export const LOGGING: Row[] = [
  ['log.level', 'pick', ['日志级别', 'Log level'], 'warning', null, LEVEL],
  ['log.access', 'sw', ['访问日志', 'Access log'], false],
  ['log.error', 'sw', ['错误日志单独存储', 'Separate error log'], false],
  ['log.dns', 'sw', ['DNS 日志', 'DNS log'], false],
  ['log.mask', 'pick', ['IP 脱敏', 'Mask IP addresses'], '', null, MASK],
];
export const LEAVING: Row[] = [
  [
    'freedom.strategy',
    'pick',
    ['直连域名解析策略', 'Domain strategy for direct traffic'],
    'AsIs',
    null,
    FREEDOM,
  ],
  [
    'freedom.happy',
    'sw',
    ['并行连接 IPv4 和 IPv6（Happy Eyeballs）', 'Try IPv4 and IPv6 in parallel (Happy Eyeballs)'],
    false,
  ],
  ['freedom.delay', 'num.ms', ['尝试间隔', 'Attempt delay'], 250, null, null, 'freedom.happy'],
  ['freedom.v6', 'sw', ['优先 IPv6', 'Prefer IPv6'], false, null, null, 'freedom.happy'],
  [
    'routing.strategy',
    'pick',
    ['路由域名解析策略', 'Domain strategy for routing'],
    'AsIs',
    null,
    DOMAIN,
  ],
  [
    'xrayOutboundTestUrl',
    'text',
    ['出站测试地址', 'Outbound test URL'],
    'https://www.google.com/generate_204',
  ],
];
const METRICS: Row = [
  'metrics.listen',
  'text',
  ['指标端点', 'Metrics endpoint'],
  '',
  ['用于查看 Xray 的内存和垃圾回收', 'Used to show Xray’s memory and garbage collection'],
  ['127.0.0.1:11111', '127.0.0.1:11111'],
];
export const STATISTICS: Row[] = [
  ['stats.inUp', 'sw', ['入站上传', 'Inbound upload'], false],
  ['stats.inDown', 'sw', ['入站下载', 'Inbound download'], false],
  ['stats.outUp', 'sw', ['出站上传', 'Outbound upload'], false],
  ['stats.outDown', 'sw', ['出站下载', 'Outbound download'], false],
  METRICS,
];
export const CONNECTIONS: Row[] = [
  ['policy.connIdle', 'num.sec', ['连接空闲超时', 'Idle timeout'], ''],
  ['policy.handshake', 'num.sec', ['握手超时', 'Handshake timeout'], ''],
  ['policy.uplinkOnly', 'num.sec', ['下行关闭后等待', 'Wait after downlink closes'], ''],
  ['policy.downlinkOnly', 'num.sec', ['上行关闭后等待', 'Wait after uplink closes'], ''],
  ['policy.bufferSize', 'num.kb', ['连接缓冲区大小', 'Buffer per connection'], ''],
];
export const coreSheet = (sheet: Sheet<CoreDoc>): Sheet => through(sheet, CORE_LENSES) as Sheet;
export const METRICS_ROW = { sheet: coreSheet, rows: [METRICS] };
