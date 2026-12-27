import { loadHappRouting } from '@/lib/settings/happ-routing';

import { L, NB } from '../ui/lang';
import type { Problems } from '../ui/sheet';
import { portHolder } from './entry/model';
import type { Entry } from './entries';
import { beyond, isIp, isRange, whole } from './checks';
import type { Limits } from './checks';
import { jsonTrouble } from './json';
import { entryName } from './protocols';

export type Settings = Record<string, unknown>;

export const textOf = (s: Settings, key: string) => String(s[key] ?? '').trim();
const split = (text: string) =>
  text
    .split(/[\s,，、]+/)
    .map((one) => one.trim())
    .filter(Boolean);

const FIELDS = [
  [0, 59],
  [0, 59],
  [0, 23],
  [1, 31],
  [1, 12],
  [0, 7],
] as const;
const inField = (part: string, [from, to]: readonly [number, number]) =>
  part.split(',').every((one) => {
    const [range, step] = one.split('/');
    if (step !== undefined && !/^[1-9]\d*$/.test(step)) return false;
    if (range === '*' || range === '?') return true;
    // Months and weekdays may be named; the server knows the names.
    if (/^[a-z]{3}(-[a-z]{3})?$/i.test(range)) return true;
    const ends = range.split('-');
    return (
      ends.length <= 2 &&
      ends.every((n) => /^\d+$/.test(n) && Number(n) >= from && Number(n) <= to) &&
      Number(ends[0]) <= Number(ends.at(-1))
    );
  });
/** What the server's own parser takes: a name, a length of time, or five or six columns. */
export function isSchedule(text: string): boolean {
  const spec = text.trim();
  if (/^@(yearly|annually|monthly|weekly|daily|midnight|hourly)$/i.test(spec)) return true;
  if (spec.startsWith('@every ')) return /^@every (\d+(\.\d+)?(h|m|s|ms))+$/.test(spec);
  const parts = spec.split(/\s+/);
  if (parts.length !== 5 && parts.length !== 6) return false;
  const fields = parts.length === 5 ? FIELDS.slice(1) : FIELDS;
  return parts.every((part, i) => inField(part, fields[i]));
}

const isUrl = (text: string, schemes = /^https?:$/) => {
  try {
    const url = new URL(text);
    return schemes.test(url.protocol) && Boolean(url.hostname);
  } catch {
    return false;
  }
};
const isZone = (zone: string) => {
  if (zone === 'Local' || zone === '') return true;
  try {
    return Boolean(new Intl.DateTimeFormat('en', { timeZone: zone }));
  } catch {
    return false;
  }
};
const isEverywhere = (listen: string) => ['', '0.0.0.0', '::'].includes(listen);

const RANGES: Limits = {
  sessionMaxAge: whole(1, 525600),
  publicIpRefreshMinutes: whole(0, 10080),
  trafficDiff: whole(0, 100),
  expireDiff: whole(0, 100000),
  nodeTrafficFetchTimeout: whole(1, 30),
  subUpdates: whole(0, 525600),
  subRateLimit: whole(1, 1000),
  subLeakAlertMaxIPs: whole(2, 100),
  subLeakAlertWindowHours: whole(1, 168),
  clientTrafficAlertMB: whole(0, 104857600),
  clientTrafficAlertMinutes: whole(0, 1440),
  externalTrafficInformInterval: whole(5, 3600),
  outboundDownThreshold: whole(1, 100),
  nodeDownThreshold: whole(1, 100),
  tgCpu: whole(0, 100),
  tgMemory: whole(0, 100),
  ldapDefaultTotalGB: whole(0, 1e9),
  ldapDefaultExpiryDays: whole(0, 1e6),
  ldapDefaultLimitIP: whole(0, 1e6),
};
const PATHS = ['webBasePath', 'subPath', 'subJsonPath', 'subClashPath'];
const LIMITS: Record<string, number> = {
  serverName: 64,
  subHappSubInfoText: 200,
  subHappSubInfoButtonText: 25,
  externalSubUserAgent: 512,
};
/** What a channel cannot do without, once it is on. */
const NEEDS: Record<string, readonly string[]> = {
  tgBotEnable: ['tgBotToken', 'tgBotChatId'],
  smtpEnable: ['smtpHost', 'smtpTo'],
  discordBotEnable: ['discordBotToken', 'discordChannelId'],
  wechatEnable: ['wechatWebhookURL'],
  ldapEnable: ['ldapHost', 'ldapBaseDN'],
  externalTrafficInformEnable: ['externalTrafficInformURI'],
};
export const hasFlag = (key: string) => `has${key[0].toUpperCase()}${key.slice(1)}`;
export const clearFlag = (key: string) => `clear${key[0].toUpperCase()}${key.slice(1)}`;
const isFilled = (s: Settings, key: string) =>
  Boolean(textOf(s, key)) || (Boolean(s[hasFlag(key)]) && !s[clearFlag(key)]);

const isBroken = (text: string) => {
  const all = loadHappRouting(text);
  return !all.success && all.error === 'invalid';
};

/** What the server would refuse, or take and then not work with, said where it is. */
export function settingTroubles(s: Settings, base: Settings, entries: Entry[] = []): Problems {
  const bad: Problems = {};
  const mark = (key: string, text: string | false | undefined) => {
    if (text) bad[key] ??= text;
  };
  const moved = (...keys: string[]) => keys.some((key) => s[key] !== base[key]);

  for (const key of ['webPort', 'subPort', 'smtpPort', 'ldapPort']) {
    const port = Number(s[key]);
    mark(
      key,
      !(Number.isInteger(port) && port >= 1 && port <= 65535) &&
        L(`端口范围：1${NB}到 65535`, 'The port must be 1 to 65535'),
    );
  }
  for (const [key, text] of Object.entries(beyond(s, RANGES))) mark(key, text);
  for (const [key, most] of Object.entries(LIMITS)) {
    mark(
      key,
      [...textOf(s, key)].length > most &&
        L(`最多 ${most}${NB}个字符`, `At most ${most} characters`),
    );
  }

  const web = textOf(s, 'webListen');
  const sub = textOf(s, 'subListen');
  for (const key of ['webListen', 'subListen']) {
    const ip = textOf(s, key);
    mark(
      key,
      Boolean(ip) &&
        !isIp(ip) &&
        L(
          '请输入 IP，如 127.0.0.1，留空表示全部',
          'Enter an IP such as 127.0.0.1, or leave it empty for all',
        ),
    );
  }
  if (s.webPort === s.subPort && (web === sub || isEverywhere(web) || isEverywhere(sub))) {
    mark('webPort', L('该端口已被订阅服务使用', 'This port is used by the subscription service'));
    mark('subPort', L('该端口已被面板使用', 'This port is used by the panel'));
  }
  for (const [port, listen, on] of [
    ['webPort', 'webListen', true],
    ['subPort', 'subListen', s.subEnable !== false],
  ] as const) {
    if (!on || !moved(port, listen, 'subEnable')) continue;
    const holder = portHolder(
      {
        protocol: 'http',
        port: Number(s[port]),
        listen: textOf(s, listen),
        settings: {},
        streamSettings: {},
      },
      entries,
    );
    mark(
      port,
      holder &&
        L(
          `该端口已被入站“${entryName(holder)}”使用`,
          `This port is used by the inbound “${entryName(holder)}”`,
        ),
    );
  }
  for (const key of ['webDomain', 'subDomain']) {
    const domain = textOf(s, key);
    mark(
      key,
      Boolean(domain) &&
        !isIp(domain) &&
        /[:/@[\]?#\\\s]/.test(domain) &&
        L('请输入域名，不含 https:// 和端口', 'Enter a domain without https:// or a port'),
    );
  }
  for (const key of PATHS) {
    mark(
      key,
      /[\\\s:*]/.test(textOf(s, key)) &&
        L(
          '路径不能包含空格、冒号、星号和反斜杠',
          'The path can’t contain spaces, colons, asterisks or backslashes',
        ),
    );
  }
  if (s.subEnable !== false) {
    const bare = (key: string) => textOf(s, key).replace(/^\/+|\/+$/g, '');
    const served = [
      'subPath',
      ...(s.subJsonEnable ? ['subJsonPath'] : []),
      ...(s.subClashEnable ? ['subClashPath'] : []),
    ];
    const kept = ['assets', [bare('subPath'), 'assets'].filter(Boolean).join('/')];
    served.forEach((key, i) => {
      const path = bare(key);
      mark(
        key,
        kept.some((at) => path === at || path.startsWith(`${at}/`)) &&
          L('assets 为系统保留路径，请更换', '“assets” is reserved. Use another path.'),
      );
      mark(
        key,
        served.slice(0, i).some((other) => bare(other) === path) &&
          L('与其他格式的路径重复', 'Another format already uses this path'),
      );
    });
  }
  for (const [cert, key] of [
    ['webCertFile', 'webKeyFile'],
    ['subCertFile', 'subKeyFile'],
  ]) {
    const [a, b] = [textOf(s, cert), textOf(s, key)];
    if (a && !b)
      mark(key, L('填写证书后必须填写私钥', 'A private key is required with the certificate'));
    if (b && !a)
      mark(cert, L('填写私钥后必须填写证书', 'A certificate is required with the private key'));
  }

  for (const key of ['tgRunTime', 'discordRunTime', 'wechatRunTime', 'ldapSyncCron']) {
    const spec = textOf(s, key);
    mark(
      key,
      Boolean(spec) &&
        !isSchedule(spec) &&
        L(
          '时间格式错误，示例：@every 6h 或 0 30 8 * * *',
          'Invalid schedule. Example: @every 6h or 0 30 8 * * *',
        ),
    );
  }
  const [four, six] = [textOf(s, 'publicIpv4Override'), textOf(s, 'publicIpv6Override')];
  mark(
    'publicIpv4Override',
    Boolean(four) &&
      !(isIp(four) && !four.includes(':')) &&
      L('不是有效的 IPv4 地址', 'Not a valid IPv4 address'),
  );
  mark(
    'publicIpv6Override',
    Boolean(six) &&
      !(isIp(six) && six.includes(':')) &&
      L('不是有效的 IPv6 地址', 'Not a valid IPv6 address'),
  );
  for (const key of ['trustedProxyCIDRs', 'ipLimitAllowlist']) {
    const odd = split(textOf(s, key)).find((one) => !isRange(one));
    mark(
      key,
      odd !== undefined && L(`“${odd}”不是有效的 IP 或网段`, `“${odd}” is not a valid IP or range`),
    );
  }
  mark(
    'timeLocation',
    !isZone(textOf(s, 'timeLocation')) &&
      L('时区不存在，示例：Asia/Shanghai', 'Unknown time zone. Example: Asia/Shanghai'),
  );
  mark(
    'smtpFrom',
    Boolean(textOf(s, 'smtpFrom')) &&
      !/^[^\s@]+@[^\s@]+$|<[^\s@<>]+@[^\s@<>]+>$/.test(textOf(s, 'smtpFrom')) &&
      L('不是有效的邮箱地址', 'Not a valid email address'),
  );
  mark(
    'networkTrafficInterface',
    s.networkTrafficMode === 'manual' &&
      !textOf(s, 'networkTrafficInterface') &&
      L('请选择网卡', 'Select an interface'),
  );
  mark(
    'postgresAutoMaintenanceTime',
    Boolean(s.postgresAutoMaintenanceEnabled) &&
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(textOf(s, 'postgresAutoMaintenanceTime')) &&
      L('格式：04:00', 'Format: 04:00'),
  );

  for (const key of ['externalTrafficInformURI', 'tgBotAPIServer']) {
    const url = textOf(s, key);
    mark(
      key,
      Boolean(url) &&
        !isUrl(url) &&
        L('请输入以 https:// 开头的完整 URL', 'Enter a full URL, starting with https://'),
    );
  }
  for (const key of [
    'subRoutingRules',
    'subIncyRoutingRules',
    'subClashRules',
    'subJsonRoutingRules',
  ]) {
    mark(
      key === 'subRoutingRules' ? 'subRoutingRules.text' : key,
      /^http:\/\/\S+$/i.test(textOf(s, key)) &&
        L('该地址必须使用 https://', 'This address must use https://'),
    );
  }
  if (moved('subJsonMux')) {
    const mux = beyond(JSON.parse(textOf(s, 'subJsonMux') || '{}'), {
      concurrency: whole(-1, 1024),
      xudpConcurrency: whole(-1, 1024),
    });
    mark('subJsonMux.concurrency', mux.concurrency);
    mark('subJsonMux.xudp', mux.xudpConcurrency);
  }
  if (moved('subJsonObservatory')) {
    const probe = JSON.parse(textOf(s, 'subJsonObservatory') || '{}') as Record<string, unknown>;
    mark('subJsonObservatory.sampling', beyond(probe, { sampling: whole(1, 1000, 0) }).sampling);
    for (const [key, at] of [
      ['url', 'destination'],
      ['connectivity', 'connectivity'],
    ]) {
      const url = String(probe[at] ?? '');
      mark(
        `subJsonObservatory.${key}`,
        Boolean(url) &&
          !isUrl(url) &&
          L('请输入以 https:// 开头的完整 URL', 'Enter a full URL, starting with https://'),
      );
    }
  }
  mark(
    'subRoutingRules.text',
    moved('subRoutingRules') &&
      isBroken(textOf(s, 'subRoutingRules')) &&
      L(
        '无法识别，请输入 JSON、happ:// 链接或 https:// 地址',
        'Not recognized. Enter JSON, a happ:// link or an https:// address.',
      ),
  );
  const hook = textOf(s, 'wechatWebhookURL');
  if (hook) {
    const wecom = s.wechatMode !== 'webhook';
    const right = wecom
      ? /^https:\/\/qyapi\.weixin\.qq\.com(:443)?\/cgi-bin\/webhook\/send\?key=[^&\s]+$/.test(hook)
      : isUrl(hook, /^https:$/);
    mark(
      'wechatWebhookURL',
      !right &&
        (wecom
          ? L(
              '群机器人地址格式：https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=…',
              'Group bot address format: https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=…',
            )
          : L('必须以 https:// 开头', 'Must start with https://')),
    );
  }
  for (const [on, needed] of Object.entries(NEEDS)) {
    if (!s[on]) continue;
    for (const key of needed) {
      mark(
        key,
        moved(on, key, clearFlag(key)) &&
          !isFilled(s, key) &&
          L('启用后此项必填', 'Required while enabled'),
      );
    }
  }
  for (const key of ['subJsonUserAgentRegex', 'subClashUserAgentRegex']) {
    mark(key, textOf(s, key).length > 2048 && L('内容过长', 'Too long'));
  }
  const dns = textOf(s, 'subJsonDns');
  mark('subJsonDns', /^\s*[{[]/.test(dns) && jsonTrouble(dns));
  return bad;
}

/** Reasons that belong to one row are shown there; the rest come back as they are. */
export function pinned(reason: string, s: Settings): Problems | undefined {
  const pair = /cert file <([^>]*)> or key file <([^>]*)> invalid: ([\s\S]+)/.exec(reason);
  if (pair) {
    const [, cert, key, why] = pair;
    const web = cert === textOf(s, 'webCertFile') && key === textOf(s, 'webKeyFile');
    const [certRow, keyRow] = web ? ['webCertFile', 'webKeyFile'] : ['subCertFile', 'subKeyFile'];
    const row = key && why.includes(`open ${key}:`) ? keyRow : certRow;
    if (/no such file/.test(why)) {
      return { [row]: L('服务器上不存在该文件', 'The file doesn’t exist on the server') };
    }
    if (/permission denied/.test(why)) {
      return {
        [row]: L('面板没有读取该文件的权限', 'The panel doesn’t have permission to read this file'),
      };
    }
    if (/is a directory/.test(why)) {
      return { [row]: L('该路径是目录，不是文件', 'This is a folder, not a file') };
    }
    if (/does not match public key/.test(why)) {
      return { [keyRow]: L('私钥与证书不匹配', 'The key doesn’t match the certificate') };
    }
    if (/PEM data in certificate/.test(why)) {
      return { [certRow]: L('不是有效的证书文件', 'Not a valid certificate file') };
    }
    return { [keyRow]: L('不是有效的私钥文件', 'Not a valid key file') };
  }
  const listen = /cannot listen on (\S+):/.exec(reason);
  if (listen) {
    return {
      [listen[1] === textOf(s, 'webListen') ? 'webListen' : 'subListen']: L(
        '本机没有该 IP',
        'This server doesn’t have this IP',
      ),
    };
  }
  const port = /the panel's (\w+) listener cannot (?:use|open) port \d+: ([\s\S]+)/.exec(reason);
  if (port) {
    const [, whose, why] = port;
    const by = /used by inbound '(.+?)'/.exec(why)?.[1];
    return {
      [whose === 'web' ? 'webPort' : 'subPort']:
        (by && L(`该端口已被入站“${by}”使用`, `This port is used by the inbound “${by}”`)) ||
        (/permission denied/.test(why)
          ? L(
              '面板没有使用 1024 以下端口的权限',
              'The panel doesn’t have permission to use ports below 1024',
            )
          : L('该端口已被其他程序占用', 'This port is used by another program')),
    };
  }
  const regex = /^(Xray JSON|Clash\/Mihomo) User-Agent regex/.exec(reason);
  if (regex) {
    return {
      [regex[1] === 'Xray JSON' ? 'subJsonUserAgentRegex' : 'subClashUserAgentRegex']: L(
        '不是有效的正则表达式',
        'Not a valid regular expression',
      ),
    };
  }
  if (/^JSON subscription DNS is invalid/.test(reason)) {
    return {
      subJsonDns: L('Xray 无法解析该 DNS 配置', 'Xray can’t parse this DNS configuration'),
    };
  }
  if (/^network traffic interface .* is unavailable/.test(reason)) {
    return { networkTrafficInterface: L('该网卡已不存在', 'This interface no longer exists') };
  }
  return undefined;
}
