import { NB } from '../../ui/lang';
import type { Pair } from '../../ui/lang';
import { OWN } from '../../ui/form';
import type { Option } from '../../ui/form';

/** For what an app is only told if asked to: leave it alone, or force it one way. */
export const TRI: Option[] = [
  ['', ['客户端默认', 'Client default']],
  ['1', ['开启', 'On']],
  ['0', ['关闭', 'Off']],
];
export const SESSION: Option[] = [
  [60, [`1${NB}小时`, '1 hour']],
  [360, [`6${NB}小时`, '6 hours']],
  [1440, [`1${NB}天`, '1 day']],
  [10080, [`7${NB}天`, '7 days']],
  [OWN, ['分钟数', 'Minutes'], 'min'],
];
export const HOURS: Option[] = [
  [1, [`1${NB}小时`, '1 hour']],
  [6, [`6${NB}小时`, '6 hours']],
  [12, [`12${NB}小时`, '12 hours']],
  [24, [`1${NB}天`, '1 day']],
  [OWN, ['小时数', 'Hours'], 'hour'],
];
export const EVERY: Record<string, Pair> = {
  '@hourly': ['每小时', 'Every hour'],
  '@daily': ['每天', 'Every day'],
  '@weekly': ['每周', 'Every week'],
  '@monthly': ['每月', 'Every month'],
};
export const REPORT: Option[] = [
  ...(['@daily', '@weekly', '@monthly', '@hourly'] as const).map((at): Option => [at, EVERY[at]]),
  [OWN, ['Cron 表达式，如 0 30 8 * * * 或 @every 6h', 'Cron, such as 0 30 8 * * * or @every 6h']],
];
export const SYNC: Option[] = [
  ['@every 1m', [`每 1${NB}分钟`, 'Every minute']],
  ['@every 10m', [`每 10${NB}分钟`, 'Every 10 minutes']],
  ['@hourly', EVERY['@hourly']],
  ['@daily', EVERY['@daily']],
  [OWN, ['Cron 表达式，如 0 30 8 * * * 或 @every 6h', 'Cron, such as 0 30 8 * * * or @every 6h']],
];
export const LANG: Option[] = [
  ['zh-CN', ['中文', 'Chinese']],
  ['en-US', ['English', 'English']],
];
export const NIC: Option[] = [
  ['legacy', ['全部网卡', 'All interfaces']],
  ['auto', ['默认路由网卡', 'Default-route interface']],
  ['manual', ['指定网卡', 'Specific interface']],
];
export const TLS: Option[] = [
  ['starttls', ['STARTTLS', 'STARTTLS']],
  ['tls', ['TLS', 'TLS']],
  ['none', ['无', 'None']],
];
export const WECHAT: Option[] = [
  ['wecom', ['企业微信群机器人', 'WeCom group bot']],
  ['webhook', ['自定义 Webhook', 'Custom webhook']],
];
export const PROFILE: Option[] = [
  ['none', ['不显示', 'Hidden']],
  ['builtin', ['内置订阅页面', 'Built-in page']],
  ['custom', ['自定义网站', 'Custom website']],
];
export const HOSTS: Option[] = [
  ['inbound-first', ['按入站', 'By inbound']],
  ['hosts-first', ['按对外地址', 'By public address']],
];
export const ORDER: Option[] = [
  ['id', ['按添加时间', 'By date added']],
  ['remark', ['按名称', 'By name']],
  ['port', ['按端口', 'By port']],
  ['protocol', ['按协议', 'By protocol']],
  ['subSortIndex', ['按订阅顺序', 'Subscription order']],
];
export const XUDP: Option[] = [
  ['reject', ['拦截', 'Block']],
  ['allow', ['允许', 'Allow']],
  ['skip', ['不使用 Mux', 'Skip Mux']],
];
export const CALENDAR: Option[] = [
  ['gregorian', ['公历', 'Gregorian']],
  ['jalalian', ['波斯历', 'Persian']],
];
export const APP_RULES = {
  color: [
    ['blue', ['蓝色', 'Blue']],
    ['green', ['绿色', 'Green']],
    ['red', ['红色', 'Red']],
  ],
  stack: [
    ['', ['默认', 'Default']],
    ['system', ['系统', 'System']],
    ['gvisor', ['gVisor', 'gVisor']],
  ],
  core: [
    ['', ['未设置', 'Not set']],
    ['default', ['Happ 默认', 'Happ default']],
    ['singbox', ['sing-box', 'sing-box']],
    ['tun2proxy', ['tun2proxy', 'tun2proxy']],
    ['xray', ['Xray', 'Xray']],
  ],
  ping: [
    ['', ['默认', 'Default']],
    ['proxy', ['GET（经代理）', 'GET via proxy']],
    ['proxy-head', ['HEAD（经代理）', 'HEAD via proxy']],
    ['tcp', ['TCP', 'TCP']],
    ['icmp', ['ICMP', 'ICMP']],
  ],
  auth: [
    ['auto', ['随机密码', 'Random password']],
    ['disable', ['无密码', 'No password']],
    ['', ['客户端默认', 'Client default']],
  ],
  connect: [
    ['lowestdelay', ['延迟最低', 'Lowest latency']],
    ['lastused', ['上次使用', 'Last used']],
    ['random', ['随机', 'Random']],
  ],
  apps: [
    ['off', ['关闭', 'Off']],
    ['on', ['仅代理列出的应用', 'Only listed apps']],
    ['bypass', ['不代理列出的应用', 'All except listed apps']],
  ],
  sort: [
    ['', ['客户端默认', 'Client default']],
    ['none', ['按订阅顺序', 'Subscription order']],
    ['ping', ['按延迟', 'By latency']],
    ['name', ['按名称', 'By name']],
  ],
  incyApps: [
    ['', ['客户端默认', 'Client default']],
    ['proxy', ['仅代理列出的应用', 'Only listed apps']],
    ['bypass', ['不代理列出的应用', 'All except listed apps']],
  ],
  packets: [
    ['', ['客户端默认', 'Client default']],
    ['tlshello', ['TLS 握手', 'TLS ClientHello']],
    ['1-3', [`前 3${NB}个包`, 'First 3 packets']],
    ['1', [`第 1${NB}个包`, 'First packet']],
    ['all', ['全部', 'All']],
  ],
  noise: [
    ['', ['客户端默认', 'Client default']],
    ['rand', ['随机', 'Random']],
    ['str', ['文字', 'Text']],
    ['hex', ['十六进制', 'Hex']],
  ],
} satisfies Record<string, Option[]>;

const NEAR: Option[] = [
  ['Asia/Shanghai', ['上海', 'Shanghai']],
  ['Asia/Tokyo', ['东京', 'Tokyo']],
  ['Asia/Singapore', ['新加坡', 'Singapore']],
  ['Europe/London', ['伦敦', 'London']],
  ['America/New_York', ['纽约', 'New York']],
  ['America/Los_Angeles', ['洛杉矶', 'Los Angeles']],
  ['UTC', ['UTC', 'UTC']],
];
/** The server's own zone, the one this browser is in, a few common ones, and any other. */
export const zones = (): Option[] => {
  const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return [
    ['Local', ['与服务器一致', 'Same as the server']],
    ...(here && !NEAR.some((o) => o[0] === here) ? [[here, [here, here]] as Option] : []),
    ...NEAR,
    [OWN, ['自定义，如 Europe/Berlin', 'Custom, such as Europe/Berlin']],
  ];
};
