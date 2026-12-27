import { OutboundDomainStrategySchema } from '@/schemas/protocols/outbound';
import { SSMethodSchema } from '@/schemas/protocols/shared/shadowsocks';
import { USERS_SECURITY } from '@/schemas/primitives';

import type { ExitValues } from '../../data/exit/model';
import { togetherOf } from '../../data/exit/model';
import { listed, usual } from '../../ui/form';
import type { Option, Rows } from '../../ui/form';
import type { Pair } from '../../ui/lang';
import { headers, numbers, words } from '../../ui/lens';
import type { Json } from '../../ui/path';
import type { Part } from '../entry/block';
import {
  ALPN,
  ANY,
  AUTO,
  dialing,
  EYES,
  HEADERS,
  MUST,
  NETS,
  PRINTS,
  PRINTS_TLS,
  SNIFFING,
  USUAL,
  xmuxRows,
  XMUX_FUSIONS,
} from '../entry/rows';
import { FREEDOM } from '../prefs/core';

const same = (text: string): Pair => [text, text];
const LEVEL: Rows = [['userLevel', 'num', ['用户等级', 'User level'], 0]];
const THEIR_DNS = (hint: Pair): Rows => [
  ['remoteDNS', 'text', ['远程 DNS', 'Remote DNS'], '', null, hint],
];

/* ── Where it connects to ─────────────────────────── */
const target = (port: number): Rows => [
  ['address', 'text', ['地址', 'Address'], '', null, MUST],
  ['port', 'num', ['端口', 'Port'], port],
];
const SIGN_IN: Rows = [
  ['user', 'text', ['用户名', 'Username'], ''],
  ['pass', 'secret', ['密码', 'Password'], ''],
];
const FLOWS: Option[] = [
  ['', ['无', 'None']],
  ...listed(['xtls-rprx-vision', 'xtls-rprx-vision-udp443']),
];

/* ── What an exit does with a refused connection ──── */
export const REPLIES: Option[] = [
  ['', ['无响应', 'No response']],
  ['none', ['无响应（none）', 'No response (none)']],
  ['http', ['HTTP 403 响应', 'HTTP 403 response']],
  ['custom', ['自定义', 'Custom']],
];
const replies = (now: unknown) => REPLIES.filter(([v]) => v !== 'none' || now === 'none');

const cutting = 'fragment.on';
const FRESH_CUT = { packets: '1-3', length: '100-200', interval: '10-20', maxSplit: '' };

/** The settings only this protocol has. Paths start where `v.settings` is. */
export function protocolPart(v: ExitValues): Part {
  const at = 'v.settings';
  switch (v.protocol) {
    case 'vless':
      return {
        at,
        shapes: { testseed: numbers() },
        first: [
          ...target(443),
          ['id', 'text', ['UUID', 'UUID'], '', null, MUST],
          ['flow', 'pick', ['Flow', 'Flow'], '', null, FLOWS],
        ],
        more: [
          [
            'encryption',
            'text',
            ['VLESS 加密（Encryption）', 'VLESS Encryption'],
            'none',
            ['填写服务端提供的 encryption 值', 'The encryption value provided by the server'],
          ],
          [
            'testseed',
            'text',
            ['Vision 填充参数', 'Vision padding'],
            '',
            null,
            ['900, 500, 900, 256', '900, 500, 900, 256'],
            ['flow', Boolean],
          ],
          [
            'testpre',
            'num.each',
            ['Vision 预连接数', 'Vision pre-connections'],
            0,
            null,
            ['无', 'None'],
            ['flow', Boolean],
          ],
          [
            'reverseTag',
            'text',
            ['反向代理标签', 'Reverse proxy tag'],
            '',
            [
              '设置后，对端可通过该线路反向连接',
              'When set, the other side can connect back over this line',
            ],
          ],
        ],
      };
    case 'vmess':
      return {
        at,
        first: [
          ...target(443),
          ['id', 'text', ['UUID', 'UUID'], '', null, MUST],
          [
            'security',
            'pick',
            ['加密方式', 'Encryption method'],
            'auto',
            null,
            listed(Object.values(USERS_SECURITY)),
          ],
        ],
      };
    case 'trojan':
      return {
        at,
        first: [...target(443), ['password', 'secret', ['密码', 'Password'], '', null, MUST]],
      };
    case 'shadowsocks':
      return {
        at,
        first: [
          ...target(443),
          [
            'method',
            'pick',
            ['加密方式', 'Encryption method'],
            '2022-blake3-aes-128-gcm',
            null,
            listed(SSMethodSchema.options),
          ],
          ['password', 'secret', ['密码', 'Password'], '', null, MUST],
        ],
      };
    case 'hysteria':
      return {
        at: 'v',
        first: [
          ['settings.address', 'text', ['地址', 'Address'], '', null, MUST],
          ['settings.port', 'num', ['端口', 'Port'], 443],
          ['streamSettings.hysteriaSettings.auth', 'secret', ['密码', 'Password'], ''],
        ],
        more: [
          [
            'streamSettings.hysteriaSettings.udpIdleTimeout',
            'num.sec',
            ['UDP 空闲超时', 'UDP idle timeout'],
            60,
          ],
        ],
      };
    case 'wireguard':
      return {
        at,
        first: [
          [
            'address',
            'text',
            ['本地地址', 'Local address'],
            '',
            ['多个用逗号分隔', 'Separate several with commas'],
            same('10.0.0.2/32'),
          ],
          ['secretKey', 'secret', ['私钥', 'Private key'], '', null, MUST],
        ],
        more: [
          ['mtu', 'num', ['MTU', 'MTU'], '', null, same('1420')],
          ...THEIR_DNS(['未设置', 'Not set']),
          [
            'reserved',
            'text',
            ['Reserved', 'Reserved'],
            '',
            ['3 个字节，用逗号分隔', 'Three bytes, separated by commas'],
          ],
          ['noKernelTun', 'sw', ['禁用内核 TUN', 'Disable kernel TUN'], false],
        ],
      };
    case 'amneziawg':
      return amnezia(at);
    case 'masque':
      return masque(v);
    case 'socks':
      return { at, first: [...target(1080), ...SIGN_IN] };
    case 'http':
      return {
        at,
        shapes: { headers: headers(false) },
        first: [...target(8080), ...SIGN_IN],
        more: [['headers', 'long', ['请求头', 'Headers'], '', HEADERS]],
      };
    case 'freedom':
      return freedom(at);
    case 'blackhole':
      return {
        at,
        first: [
          ['type', 'pick', ['拦截响应', 'Response'], '', null, replies(v.settings.type)],
          [
            'customResponseData',
            'long',
            ['响应内容（Base64）', 'Response body (Base64)'],
            '',
            null,
            null,
            ['type', (t: string) => t === 'custom'],
          ],
        ],
      };
    case 'dns':
      return {
        at,
        first: [
          [
            'rewriteAddress',
            'text',
            ['DNS 服务器', 'DNS server'],
            '',
            null,
            ['保持不变', 'Unchanged'],
          ],
          ['rewritePort', 'num', ['端口', 'Port'], '', null, ['保持不变', 'Unchanged']],
          [
            'rewriteNetwork',
            'pick',
            ['网络', 'Network'],
            '',
            null,
            [['', ['保持不变', 'Unchanged']], ...listed(['tcp', 'udp']).map(upper)],
          ],
        ],
        more: LEVEL,
      };
    case 'loopback':
      return {
        at,
        first: [
          [
            'inboundTag',
            'text',
            ['入站标签', 'Inbound tag'],
            '',
            [
              '流量将以该入站标签重新匹配规则',
              'Traffic is matched against the rules again with this inbound tag',
            ],
            MUST,
          ],
        ],
      };
    default:
      return { at, first: [] };
  }
}
const upper = ([v, [name]]: Option): Option => [v, same(name.toUpperCase())];

function amnezia(at: string): Part {
  const number = (key: string, normal: number): Rows => [
    [key.toLowerCase(), 'num', same(key), normal],
  ];
  const text = (key: string, name: string, hint: Pair): Rows => [
    [key, 'text', same(name), '', null, hint],
  ];
  return {
    at,
    shapes: { address: words() },
    first: [
      [
        'address',
        'text',
        ['本地地址', 'Local address'],
        '',
        ['多个用逗号分隔', 'Separate several with commas'],
        same('10.8.1.2/32'),
      ],
      ['secretKey', 'secret', ['私钥', 'Private key'], '', null, MUST],
    ],
    more: [
      ['mtu', 'num', ['MTU', 'MTU'], '', null, AUTO],
      ['dns', 'text', ['远程 DNS', 'Remote DNS'], '', null, ['未设置', 'Not set']],
      ['listenPort', 'num', ['本地端口', 'Local port'], '', null, AUTO],
      ...number('Jc', 0),
      ...number('Jmin', 40),
      ...number('Jmax', 100),
      ...number('S1', 15),
      ...number('S2', 80),
      ...number('S3', 12),
      ...number('S4', 12),
      ...['h1', 'h2', 'h3', 'h4'].flatMap((k, i) =>
        text(k, k.toUpperCase(), same(['100-800', '900-1600', '1700-2400', '2500-3200'][i])),
      ),
      ...['i1', 'i2', 'i3', 'i4', 'i5'].flatMap((k) => text(k, k.toUpperCase(), same('<r 64>'))),
      ...text('headerProtectionKey', 'HeaderProtectionKey', ['未设置', 'Not set']),
      ...text('contentPaddingAddition', 'ContentPaddingAddition', same('8-64')),
      ...text('rekeyAfterTime', 'RekeyAfterTime', USUAL),
      ...text('rekeyTimeout', 'RekeyTimeout', USUAL),
      ...text('rejectAfterTime', 'RejectAfterTime', USUAL),
      ...text('keepaliveTimeout', 'KeepaliveTimeout', USUAL),
      ...text('maxHandshakeAttempts', 'MaxHandshakeAttempts', USUAL),
      ['randomTrailers', 'sw', same('RandomTrailers'), false],
      ['disableCookies', 'sw', same('DisableCookies'), true],
    ],
  };
}

function masque(v: ExitValues): Part {
  const m = 'streamSettings.masqueSettings';
  const warp = `${m}.warp`;
  const plain = [warp, (x: unknown) => !x] as const;
  const keyed = [warp, Boolean] as const;
  return {
    at: 'v',
    shapes: {
      'settings.remoteDNS': words(),
      [`${m}.headers`]: headers(false),
      [`${warp}.address`]: words(),
      [`${warp}.on`]: {
        at: warp,
        read: Boolean,
        write: (on) => (on ? { privateKey: '', publicKey: '', address: [] } : undefined),
      },
      'xmux.on': {
        at: `${m}.xmux`,
        read: Boolean,
        write: (on) => (on ? { maxConnections: 1, hMaxReusableSecs: '1800-3000' } : undefined),
      },
      ...Object.fromEntries(
        ['cMaxReuseTimes', 'hMaxRequestTimes', 'hMaxReusableSecs', 'hKeepAlivePeriod'].map((k) => [
          `xmux.${k}`,
          {
            at: `${m}.xmux.${k}`,
            read: (x: unknown) => x,
            write: (x: unknown) => (x === '' ? undefined : x),
          },
        ]),
      ),
    },
    fusions: Object.fromEntries(
      ['xmux.maxConcurrency', 'xmux.maxConnections'].map((k) => [
        k,
        {
          of: [`${m}.${k}`],
          read: XMUX_FUSIONS[k].read,
          write: (value: never, get: (key: string) => unknown) =>
            Object.fromEntries(
              Object.entries(XMUX_FUSIONS[k].write(value, (x) => get(`${m}.${x}`))).map(
                ([x, next]) => [`${m}.${x}`, next],
              ),
            ),
        },
      ]),
    ),
    first: [
      ['settings.address', 'text', ['地址', 'Address'], '', null, MUST],
      ['settings.port', 'num', ['端口', 'Port'], 443],
      [`${warp}.on`, 'sw', ['使用 WARP 密钥认证', 'Authenticate with a WARP key'], false],
      [`${m}.user`, 'text', ['用户名', 'Username'], '', null, null, plain],
      [`${m}.pass`, 'secret', ['密码', 'Password'], '', null, null, plain],
      [
        `${warp}.privateKey`,
        'long',
        ['私钥', 'Private key'],
        '',
        null,
        same('-----BEGIN PRIVATE KEY-----'),
        keyed,
      ],
      [
        `${warp}.publicKey`,
        'long',
        ['端点公钥', 'Endpoint public key'],
        '',
        null,
        same('-----BEGIN PUBLIC KEY-----'),
        keyed,
      ],
      [
        `${warp}.address`,
        'text',
        ['隧道地址', 'Tunnel address'],
        '',
        null,
        same('172.16.0.2, 2606:4700:…'),
        keyed,
      ],
    ],
    more: [
      [
        `${m}.host`,
        'text',
        ['Host', 'Host'],
        '',
        null,
        (v.streamSettings?.masqueSettings as Json | undefined)?.warp
          ? USUAL
          : ['与地址相同', 'Same as the address'],
      ],
      [`${m}.path`, 'text', ['路径', 'Path'], '', null, same('/.well-known/masque/ip/*/*/')],
      [`${m}.headers`, 'long', ['请求头', 'Headers'], '', HEADERS],
      ['settings.remoteDNS', 'text', ['远程 DNS', 'Remote DNS'], '', null, same('1.1.1.1')],
      ...xmuxRows('1', 'xmux.on'),
    ],
  };
}

function freedom(at: string): Part {
  return {
    at,
    shapes: {
      domainStrategy: { read: (v) => v || 'AsIs', write: (v) => (v === 'AsIs' ? '' : v) },
      [cutting]: {
        at: 'fragment',
        read: (f) => {
          const now = (f ?? {}) as Partial<typeof FRESH_CUT>;
          return Boolean(now.length || now.interval || now.maxSplit);
        },
        write: (on) =>
          on ? FRESH_CUT : { packets: '1-3', length: '', interval: '', maxSplit: '' },
      },
    },
    first: [
      [
        'domainStrategy',
        'pick',
        ['目标域名解析策略', 'Target domain strategy'],
        'AsIs',
        null,
        FREEDOM,
      ],
    ],
    more: [
      ['redirect', 'text', ['重定向到', 'Redirect to'], '', null, ['保持不变', 'Unchanged']],
      [
        'proxyProtocol',
        'pick',
        ['发送 PROXY protocol', 'Send PROXY protocol'],
        0,
        null,
        [
          [0, ['关闭', 'Off']],
          [1, ['v1', 'v1']],
          [2, ['v2', 'v2']],
        ],
      ],
      [cutting, 'sw', ['分片（Fragment）', 'Fragment'], false],
      [
        'fragment.packets',
        'text',
        ['分片的数据包', 'Packets to fragment'],
        '1-3',
        ['也可填写 tlshello', 'tlshello is also accepted'],
        null,
        cutting,
      ],
      [
        'fragment.length',
        'text',
        ['分片长度', 'Fragment length'],
        '',
        null,
        same('100-200'),
        cutting,
      ],
      [
        'fragment.interval',
        'text',
        ['分片间隔（毫秒）', 'Fragment interval (ms)'],
        '',
        null,
        same('10-20'),
        cutting,
      ],
      [
        'fragment.maxSplit',
        'text',
        ['最大分片数', 'Max fragments'],
        '',
        null,
        ['不限', 'No limit'],
        cutting,
      ],
      ...LEVEL,
    ],
  };
}

/* ── Short lists inside ───────────────────────────── */
export const NOISES: Option[] = [
  ['rand', ['随机', 'Random']],
  ['str', ['文本', 'Text']],
  ['base64', ['Base64', 'Base64']],
  ['hex', ['十六进制', 'Hex']],
];
export const NOISE: Rows = [
  ['type', 'pick', ['类型', 'Type'], 'rand', null, NOISES],
  [
    'packet',
    'text',
    ['内容', 'Payload'],
    '10-20',
    ['类型为随机时填写长度', 'For random data, enter the length'],
  ],
  ['delay', 'text', ['发送延迟（毫秒）', 'Delay (ms)'], '10-16'],
  [
    'applyTo',
    'pick',
    ['适用的 IP 版本', 'Applies to'],
    'ip',
    null,
    [
      ['ip', ['IPv4 和 IPv6', 'IPv4 and IPv6']],
      ['ipv4', ['仅 IPv4', 'IPv4 only']],
      ['ipv6', ['仅 IPv6', 'IPv6 only']],
    ],
  ],
];
const blocks = ['action', (v: string) => v === 'block'] as const;
export const finalRows = (reply: unknown): Rows => [
  [
    'action',
    'pick',
    ['动作', 'Action'],
    'block',
    null,
    [
      ['block', ['拦截', 'Block']],
      ['allow', ['允许', 'Allow']],
    ],
  ],
  ['ip', 'text', ['IP', 'IP'], '', null, ['任意 IP', 'Any IP']],
  ['port', 'text', ['端口', 'Ports'], '', null, ['全部', 'All']],
  [
    'network',
    'pick',
    ['网络', 'Network'],
    '',
    null,
    [
      ['', ['TCP 和 UDP', 'TCP and UDP']],
      ['tcp', ['仅 TCP', 'TCP only']],
      ['udp', ['仅 UDP', 'UDP only']],
    ],
  ],
  [
    'delay',
    'text',
    ['断开延迟（秒）', 'Disconnect delay (s)'],
    '',
    ['支持范围，如 30-90', 'Ranges are supported, such as 30-90'],
    ['立即', 'Immediately'],
    blocks,
  ],
  [
    'logLevel',
    'pick',
    ['日志级别', 'Log level'],
    '',
    null,
    usual('info', ['debug', 'info', 'warning', 'error', 'none']),
    blocks,
  ],
  ['replyType', 'pick', ['拦截响应', 'Response'], '', null, replies(reply), blocks],
  [
    'customResponseData',
    'long',
    ['响应内容（Base64）', 'Response body (Base64)'],
    '',
    null,
    null,
    [blocks, ['replyType', (v: string) => v === 'custom']],
  ],
];
export const peerRows = (secret: string): Rows => [
  [
    'endpoint',
    'text',
    ['对端地址（Endpoint）', 'Peer endpoint'],
    '',
    ['需包含端口，如 203.0.113.7:51820', 'Include the port, such as 203.0.113.7:51820'],
    MUST,
  ],
  ['publicKey', 'text', ['对端公钥', 'Peer public key'], '', null, MUST],
  [secret, 'secret', ['预共享密钥', 'Pre-shared key'], ''],
  ['allowedIPs', 'text', ['AllowedIPs', 'AllowedIPs'], '', null, same('0.0.0.0/0, ::/0')],
  ['keepAlive', 'num.sec', ['保活间隔', 'Keepalive interval'], '', null, ['关闭', 'Off']],
];
export const DEALS: Option[] = [
  ['direct', ['直接转发', 'Forward as is']],
  ['hijack', ['由内置 DNS 处理', 'Handled by the built-in DNS']],
  ['drop', ['丢弃', 'Drop']],
  ['return', ['返回状态码', 'Return a code']],
];
export const LOOKUP: Rows = [
  ['action', 'pick', ['动作', 'Action'], 'direct', null, DEALS],
  [
    'qType',
    'text',
    ['查询类型', 'Query type'],
    '',
    [
      '填写数字编号，如 1 为 A，28 为 AAAA，多个用逗号分隔',
      'Numeric types: 1 is A, 28 is AAAA. Separate several with commas.',
    ],
    ['全部', 'All'],
  ],
  ['domain', 'long', ['域名', 'Domains'], '', ['每行一个', 'One per line'], ['全部', 'All']],
  [
    'rCode',
    'num',
    ['状态码', 'Response code'],
    0,
    null,
    null,
    ['action', (v: string) => v === 'return'],
  ],
];

/* ── Transports, as the side that dials ───────────── */
const SERVER_ONLY = [
  'scMaxBufferedPosts',
  'scStreamUpServerSecs',
  'noSSEHeader',
  'serverMaxHeaderBytes',
];
export function networkPart(network: string): Part | undefined {
  const part = NETS[network];
  if (network !== 'xhttp' || !part) return part;
  return { ...part, more: part.more?.filter((r) => r && !SERVER_ONLY.includes(r[0])) };
}

/* ── Encryptions ──────────────────────────────────── */
export const REALITY_OUT: Part = {
  at: 'v.streamSettings.realitySettings',
  first: [
    ['serverName', 'text', ['SNI', 'SNI'], '', null, ['与地址相同', 'Same as the address']],
    ['publicKey', 'text', ['公钥', 'Public key'], '', null, MUST],
    ['shortId', 'text', ['Short ID', 'Short ID'], ''],
    [
      'fingerprint',
      'pick',
      ['浏览器指纹（uTLS）', 'Browser fingerprint (uTLS)'],
      'chrome',
      null,
      PRINTS,
    ],
  ],
  more: [
    ['spiderX', 'text', ['SpiderX', 'SpiderX'], '', null, same('/')],
    [
      'mldsa65Verify',
      'text',
      ['ML-DSA-65 验证值', 'ML-DSA-65 verify'],
      '',
      null,
      ['未设置', 'Not set'],
    ],
  ],
};
const VERSIONS = (normal: string) => usual(normal, ['1.0', '1.1', '1.2', '1.3']);
const CURVES = listed(['X25519MLKEM768', 'X25519', 'P-256', 'P-384', 'P-521']);
const absent = { read: (v: unknown) => v, write: (v: unknown) => v || undefined };
export const tlsOut = (quic: boolean): Part => ({
  at: 'v.streamSettings.tlsSettings',
  shapes: {
    minVersion: absent,
    maxVersion: absent,
    cipherSuites: absent,
    pinnedPeerCertSha256: {
      read: (v) => v,
      write: (v) =>
        String(v ?? '')
          .split(/[\s,，]+/)
          .filter(Boolean)
          .join(','),
    },
  },
  first: [
    ['serverName', 'text', ['SNI', 'SNI'], '', null, ['与地址相同', 'Same as the address']],
    ['alpn', 'many', ['ALPN', 'ALPN'], quic ? ['h3'] : [], null, ALPN, null, ['未设置', 'Not set']],
    !quic && [
      'fingerprint',
      'pick',
      ['浏览器指纹（uTLS）', 'Browser fingerprint (uTLS)'],
      '',
      null,
      PRINTS_TLS,
    ],
  ],
  more: [
    [
      'verifyPeerCertByName',
      'text',
      ['证书验证名称', 'Certificate name to verify'],
      '',
      null,
      ['与 SNI 相同', 'Same as the SNI'],
    ],
    [
      'pinnedPeerCertSha256',
      'text',
      ['证书指纹（SHA-256）', 'Pinned certificates (SHA-256)'],
      '',
      null,
      ANY,
    ],
    [
      'echConfigList',
      'text',
      ['ECH 配置', 'ECH config'],
      '',
      [
        '填写服务端提供的 ECH 配置，或“域名+https://DNS 地址”以自动查询',
        'The ECH config from the server, or “domain+https://DNS” to look it up automatically',
      ],
    ],
    ['minVersion', 'pick', ['TLS 最低版本', 'Min TLS version'], '', null, VERSIONS('1.2')],
    ['maxVersion', 'pick', ['TLS 最高版本', 'Max TLS version'], '', null, VERSIONS('1.3')],
    ['cipherSuites', 'text', ['密码套件', 'Cipher suites'], '', null, AUTO],
    ['curvePreferences', 'many', ['密钥交换算法', 'Key exchange'], [], null, CURVES, null, AUTO],
    ['enableSessionResumption', 'sw', ['会话恢复', 'Session resumption'], false],
    ['useSystemCA', 'sw', ['信任系统 CA', 'Trust system CAs'], false],
    ['disableSystemRoot', 'sw', ['禁用内置根证书', 'Disable built-in root certificates'], false],
  ],
});
export const TRUSTED: Rows = [
  [
    'from',
    'pick',
    ['证书来源', 'Certificate source'],
    'file',
    null,
    [
      ['file', ['文件路径', 'File path']],
      ['text', ['粘贴内容', 'Pasted content']],
    ],
  ],
  [
    'certificateFile',
    'text',
    ['文件', 'File'],
    '',
    null,
    same('/etc/ssl/private-ca.pem'),
    ['from', (v: string) => v === 'file'],
  ],
  [
    'certificate',
    'long',
    ['证书', 'Certificate'],
    '',
    null,
    same('-----BEGIN CERTIFICATE-----'),
    ['from', (v: string) => v === 'text'],
  ],
];
/** How the core reaches the DNS that publishes the ECH config. */
export const ECH_LOOKUP: Rows = [
  [
    'dialerProxy',
    'text',
    ['查询使用的出站', 'Outbound for the lookup'],
    '',
    null,
    ['直连', 'Direct'],
  ],
  [
    'domainStrategy',
    'pick',
    ['服务器域名解析策略', 'Server domain strategy'],
    'AsIs',
    null,
    FREEDOM,
  ],
  ['tcpFastOpen', 'sw', ['TCP Fast Open', 'TCP Fast Open'], false],
  ['tcpMptcp', 'sw', ['Multipath TCP', 'Multipath TCP'], false],
];

/* ── The connection itself ────────────────────────── */
export const viaRow = (others: Option[]): Rows => [
  [
    'dialerProxy',
    'pick',
    ['前置出站（链式代理）', 'Chained through outbound'],
    '',
    null,
    [['', ['无', 'None']], ...others],
  ],
];
/** Vision and XHTTP carry TCP by themselves, so only the UDP half is left to combine. */
export function together(v: ExitValues): Rows {
  const scope = togetherOf(v);
  if (!scope) return [];
  const only = scope === 'xudp';
  return [
    [
      'enabled',
      'sw',
      ['多路复用（Multiplex）', 'Multiplexing (Multiplex)'],
      false,
      ['需要 Xray 26.12.22 或更高版本', 'Requires Xray 26.12.22 or later'],
    ],
    ...(only
      ? []
      : ([
          [
            'maxInnerConns',
            'num.each',
            ['并发数', 'Concurrency'],
            8,
            ['0 表示不复用 TCP', '0 turns it off for TCP'],
            null,
            'enabled',
          ],
          [
            'maxReuseTimes',
            'num.times',
            ['单连接最大复用次数', 'Max reuses per connection'],
            '',
            null,
            same('1024'),
            'enabled',
          ],
        ] satisfies Rows)),
    [
      'xudpMaxInnerConns',
      'num.each',
      ['XUDP 并发数', 'XUDP concurrency'],
      16,
      only ? null : ['0 表示与 TCP 共用连接', '0 shares connections with TCP'],
      null,
      'enabled',
    ],
    [
      'xudpMaxReuseTimes',
      'num.times',
      ['XUDP 单连接最大复用次数', 'Max reuses per XUDP connection'],
      '',
      null,
      same('1024'),
      'enabled',
    ],
    [
      'xudpProxyUDP443',
      'pick',
      ['UDP 443', 'UDP 443'],
      'reject',
      null,
      [
        ['reject', ['拒绝，使其回退到 TCP', 'Reject, so it falls back to TCP']],
        ['allow', ['允许', 'Allow']],
        ...(v.streamSettings?.network === 'xdrive' ? [] : [['skip', ['跳过', 'Skip']] as const]),
      ],
      'enabled',
    ],
  ];
}
const isRace = (key: string) => key.startsWith(EYES);
/** Going direct asks for these up front, where it says how it leaves. */
const isLeaving = (key: string) => isRace(key) || key === 'sockopt.domainStrategy';
export const socketOut = (direct: boolean): Part => ({
  ...dialing,
  at: 'v.streamSettings',
  more: dialing.more?.filter((r) => r && !(direct && isLeaving(r[0]))),
});
export const RACE: Part = {
  ...dialing,
  at: 'v.streamSettings',
  first: (dialing.more ?? []).filter((r) => r && isRace(r[0])),
  more: undefined,
};

/* ── The rest ─────────────────────────────────────── */
const STRATEGIES = OutboundDomainStrategySchema.options;
export const strategies = FREEDOM.filter(([v]) =>
  (STRATEGIES as readonly string[]).includes(String(v)),
);
export const sniffAt = (at: string): Part => ({
  ...SNIFFING,
  at,
  first: [
    [
      'enabled',
      'sw',
      ['流量嗅探', 'Sniffing'],
      false,
      ['域名规则依赖此项', 'Required by domain rules'],
    ],
  ],
});
export const OPENVPN: Rows = [
  ['username', 'text', ['用户名', 'Username'], ''],
  ['password', 'secret', ['密码', 'Password'], ''],
];
export const OPENVPN_MORE: Rows = [
  [
    'serverName',
    'text',
    ['服务器证书名称', 'Server certificate name'],
    '',
    [
      '仅当配置中只有 IP 且证书未包含名称时需要填写',
      'Needed only when the profile has just an IP and the certificate has no name',
    ],
    AUTO,
  ],
];
