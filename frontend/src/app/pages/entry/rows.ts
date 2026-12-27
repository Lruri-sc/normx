import {
  XHTTP_SESSION_ID_TABLES,
  XMUX_FRESH_DEFAULTS,
  isPacketUpOnlyPlacement,
} from '@/schemas/protocols/stream/xhttp';
import { HappyEyeballsSchema } from '@/schemas/protocols/stream/sockopt';
import { SSInboundMethodSchema } from '@/schemas/protocols/shared/shadowsocks';
import { DEFAULT_ECH_PAIR, DOH_ENDPOINT_GROUPS, ECH_DOMAIN_PRESETS } from '@/lib/xray/ech-presets';
import { int32RangeUpper } from '@/lib/xray/stream-wire-normalize';
import { RandomUtil, Wireguard } from '@/utils';

import { headers, jsonText, lines, numbers, pairs, place, words } from '../../ui/lens';
import type { Fusion, Shapes } from '../../ui/lens';
import { FREEDOM } from '../prefs/core';
import type { Part } from './block';
import { listed, OWN, usual } from '../../ui/form';
import type { Option, Rows, When } from '../../ui/form';
import type { Pair } from '../../ui/lang';
import type { Json } from '../../ui/path';

export const AUTO: Pair = ['自动', 'Automatic'];
export const USUAL: Pair = ['默认', 'Default'];
export const ANY: Pair = ['不限', 'Any'];
export const NO_LIMIT: Pair = ['不限', 'No limit'];
export const NONE: Pair = ['无', 'None'];
export const MUST: Pair = ['必填', 'Required'];
export const HEADERS: Pair = [
  '每行一个，如 Host: www.example.com',
  'One per line, such as Host: www.example.com',
];
const COMMAS: Pair = ['多个用逗号分隔', 'Separate several with commas'];
const plain = (all: readonly (readonly [string, string])[]): Option[] =>
  all.map(([v, t]) => [v, [t, t]]);
export const PRINTS: Option[] = [
  ...plain([
    ['chrome', 'Chrome'],
    ['firefox', 'Firefox'],
    ['safari', 'Safari'],
    ['ios', 'iOS'],
    ['android', 'Android'],
    ['edge', 'Edge'],
    ['360', '360'],
    ['qq', 'QQ'],
  ]),
  ['random', ['随机选择', 'Random']],
  ['randomized', ['随机生成', 'Randomized']],
  ['randomizednoalpn', ['随机生成，无 ALPN', 'Randomized, no ALPN']],
  ...plain([
    ['hellofirefox_148', 'Firefox 148'],
    ['hellochrome_131', 'Chrome 131'],
    ['hellochrome_133', 'Chrome 133'],
    ['hellochrome_155', 'Chrome 155'],
    ['hellosafari_26_3', 'Safari 26.3'],
  ]),
];
export const PRINTS_TLS: Option[] = [
  ['', ['未设置', 'Not set']],
  ...PRINTS,
  ['unsafe', ['无（unsafe）', 'None (unsafe)']],
];
export const ALPN = listed(['h3', 'h2', 'http/1.1']);
export const TCP_UDP: Option[] = [
  ['tcp,udp', ['TCP 和 UDP', 'TCP and UDP']],
  ['tcp', ['仅 TCP', 'TCP only']],
  ['udp', ['仅 UDP', 'UDP only']],
];
export const PROXY_PROTOCOL: Option[] = [
  [0, ['关闭', 'Off']],
  [1, ['v1', 'v1']],
  [2, ['v2', 'v2']],
];
const LEVEL: Rows = [['userLevel', 'num', ['用户等级', 'User level'], '', null, ['0', '0']]];

/* ── Transports ───────────────────────────────────── */
const is =
  (...all: string[]) =>
  (v: string) =>
    all.includes(v);
const PACKETS = ['mode', is('packet-up', 'auto')] as const;
const placed = (key: string, normal: string) =>
  [key, (v: string) => Boolean(v) && v !== normal] as const;
const PLACES = (v: string) => usual(v, ['path', 'header', 'cookie', 'query']);

/** Several streams over one connection, for XHTTP and XDRIVE alike. */
export const xmuxRows = (many: string, on: string): Rows => [
  [on, 'sw', ['连接复用（XMUX）', 'Connection reuse (XMUX)'], false],
  [
    'xmux.maxConcurrency',
    'text',
    ['单连接最大并发数', 'Max concurrency per connection'],
    '',
    ['不能与“最大连接数”同时设置', 'Can’t be combined with max connections'],
    NO_LIMIT,
    on,
  ],
  ['xmux.maxConnections', 'text', ['最大连接数', 'Max connections'], '', null, [many, many], on],
  [
    'xmux.cMaxReuseTimes',
    'text',
    ['单连接最大复用次数', 'Max reuses per connection'],
    '',
    null,
    NO_LIMIT,
    on,
  ],
  [
    'xmux.hMaxRequestTimes',
    'text',
    ['单连接最大请求数', 'Max requests per connection'],
    '',
    null,
    ['600-900', '600-900'],
    on,
  ],
  [
    'xmux.hMaxReusableSecs',
    'text',
    ['单连接最长存活时间（秒）', 'Max connection age (s)'],
    '',
    null,
    ['1800-3000', '1800-3000'],
    on,
  ],
  ['xmux.hKeepAlivePeriod', 'num.sec', ['保活间隔', 'Keepalive interval'], '', null, USUAL, on],
];
/** The two limits exclude each other: setting one clears the other. */
export const XMUX_FUSIONS: Record<string, Fusion> = {
  'xmux.maxConcurrency': {
    of: ['xmux.maxConcurrency'],
    read: (v: unknown) => (String(v) === '0' ? '' : v),
    write: (v: string) => ({
      'xmux.maxConcurrency': v,
      ...(int32RangeUpper(v) > 0 ? { 'xmux.maxConnections': 0 } : {}),
    }),
  },
  'xmux.maxConnections': {
    of: ['xmux.maxConnections'],
    read: (v: unknown) => (String(v) === '0' ? '' : v),
    write: (v: string) => ({
      'xmux.maxConnections': v,
      ...(int32RangeUpper(v) > 0 ? { 'xmux.maxConcurrency': '' } : {}),
    }),
  },
};
const switchXmux: Fusion = {
  of: ['enableXmux'],
  read: (on: unknown) => Boolean(on),
  write: (on: boolean, get) => ({
    enableXmux: on,
    ...(on && !get('xmux') ? { xmux: XMUX_FRESH_DEFAULTS } : {}),
  }),
};

const FRESH_HTTP = {
  type: 'http',
  request: { version: '1.1', method: 'GET', path: ['/'], headers: {} },
  response: { version: '1.1', status: '200', reason: 'OK', headers: {} },
};
export const RAW: Part = {
  at: 'v.streamSettings.tcpSettings',
  shapes: {
    http: {
      at: 'header',
      read: (v) => (v as Json | undefined)?.type === 'http',
      write: (on) => (on ? FRESH_HTTP : { type: 'none' }),
    },
    path: {
      at: 'header.request.path',
      read: words().read,
      write: (v, old) => {
        const all = words().write(v, old) as string[] | undefined;
        return all?.length ? all : ['/'];
      },
    },
    head: headers(true, 'header.request.headers'),
    back: headers(true, 'header.response.headers'),
  },
  first: [
    ['http', 'sw', ['HTTP 伪装', 'HTTP obfuscation'], false],
    ['path', 'text', ['请求路径', 'Request path'], '/', null, null, 'http'],
    ['head', 'long', ['请求头', 'Request headers'], '', HEADERS, null, 'http'],
  ],
  more: [
    [
      'header.request.method',
      'pick',
      ['请求方法', 'Request method'],
      'GET',
      null,
      listed(['GET', 'POST', 'HEAD', 'PUT', 'DELETE', 'OPTIONS', 'PATCH']),
      'http',
    ],
    [
      'header.request.version',
      'text',
      ['请求 HTTP 版本', 'Request HTTP version'],
      '1.1',
      null,
      null,
      'http',
    ],
    [
      'header.response.status',
      'text',
      ['响应状态码', 'Response status'],
      '200',
      null,
      null,
      'http',
    ],
    [
      'header.response.reason',
      'text',
      ['响应状态描述', 'Response reason'],
      'OK',
      null,
      null,
      'http',
    ],
    [
      'header.response.version',
      'text',
      ['响应 HTTP 版本', 'Response HTTP version'],
      '1.1',
      null,
      null,
      'http',
    ],
    ['back', 'long', ['响应头', 'Response headers'], '', null, null, 'http'],
  ],
};

const XHTTP_MODES = ['auto', 'packet-up', 'stream-up', 'stream-one'];
// A separate download line cannot go together with stream-one.
const ONE_LINE: When = ['downloadSettings', (v: unknown) => !v];
const TWO_LINES: When = ['downloadSettings', Boolean];
export const XHTTP: Part = {
  at: 'v.streamSettings.xhttpSettings',
  shapes: { headers: headers(false) },
  fusions: {
    ...XMUX_FUSIONS,
    enableXmux: switchXmux,
    // Data in a header or a cookie, and GET or HEAD, only work packet by packet.
    mode: {
      of: ['mode'],
      read: (v: unknown) => v,
      write: (mode: string, get) => ({
        mode,
        ...(mode !== 'packet-up' && isPacketUpOnlyPlacement(get('uplinkDataPlacement'))
          ? { uplinkDataPlacement: '' }
          : {}),
        ...(mode !== 'packet-up' && ['GET', 'HEAD'].includes(String(get('uplinkHTTPMethod')))
          ? { uplinkHTTPMethod: '' }
          : {}),
      }),
    },
  },
  first: [
    ['path', 'text', ['路径', 'Path'], '/'],
    ['host', 'text', ['Host', 'Host'], '', null, ANY],
    ['mode', 'pick', ['模式', 'Mode'], 'auto', null, listed(XHTTP_MODES), ONE_LINE],
    ['mode', 'pick', ['模式', 'Mode'], 'auto', null, listed(XHTTP_MODES.slice(0, 3)), TWO_LINES],
  ],
  more: [
    ['headers', 'long', ['请求头', 'Headers'], '', HEADERS],
    [
      'uplinkHTTPMethod',
      'pick',
      ['上传方法', 'Upload method'],
      '',
      null,
      usual('POST', ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']),
      ['mode', (v: string) => v !== 'packet-up'],
    ],
    [
      'uplinkHTTPMethod',
      'pick',
      ['上传方法', 'Upload method'],
      '',
      null,
      usual('POST', ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'GET', 'HEAD']),
      ['mode', is('packet-up')],
    ],
    [
      'scMaxEachPostBytes',
      'text',
      ['单次上传最大字节数', 'Max bytes per upload'],
      '',
      null,
      ['1 MB', '1 MB'],
      PACKETS,
    ],
    [
      'scMinPostsIntervalMs',
      'text',
      ['最小上传间隔（毫秒）', 'Min upload interval (ms)'],
      '',
      null,
      ['30', '30'],
      PACKETS,
    ],
    [
      'scMaxBufferedPosts',
      'num.each',
      ['最大上传缓冲数', 'Max buffered uploads'],
      30,
      null,
      null,
      PACKETS,
    ],
    [
      'scStreamUpServerSecs',
      'text',
      ['stream-up 保活间隔（秒）', 'stream-up keepalive (s)'],
      '20-80',
      null,
      null,
      ['mode', is('stream-up', 'auto')],
    ],
    [
      'uplinkDataPlacement',
      'pick',
      ['上传数据位置', 'Upload data placement'],
      '',
      null,
      usual('auto', ['auto', 'body', 'header', 'cookie']),
      ['mode', is('packet-up')],
    ],
    [
      'uplinkDataKey',
      'text',
      ['上传数据字段名', 'Upload data key'],
      '',
      null,
      AUTO,
      [['mode', is('packet-up')], placed('uplinkDataPlacement', 'body')],
    ],
    [
      'uplinkChunkSize',
      'text',
      ['数据块大小', 'Chunk size'],
      '',
      ['字节，支持范围，如 512-1024', 'Bytes, or a range such as 512-1024'],
      AUTO,
      [['mode', is('packet-up')], placed('uplinkDataPlacement', 'body')],
    ],
    [
      'sessionIDPlacement',
      'pick',
      ['会话 ID 位置', 'Session ID placement'],
      '',
      null,
      PLACES('path'),
    ],
    [
      'sessionIDKey',
      'text',
      ['会话 ID 字段名', 'Session ID key'],
      '',
      null,
      AUTO,
      placed('sessionIDPlacement', 'path'),
    ],
    [
      'sessionIDTable',
      'pick',
      ['会话 ID 字符集', 'Session ID characters'],
      '',
      null,
      [['', USUAL], ...listed(XHTTP_SESSION_ID_TABLES), [OWN, ['自定义', 'Custom']]],
    ],
    [
      'sessionIDLength',
      'text',
      ['会话 ID 长度', 'Session ID length'],
      '',
      ['数值或范围，如 16-32', 'A number or a range, such as 16-32'],
      MUST,
      'sessionIDTable',
    ],
    ['seqPlacement', 'pick', ['序号位置', 'Sequence placement'], '', null, PLACES('path')],
    [
      'seqKey',
      'text',
      ['序号字段名', 'Sequence key'],
      '',
      null,
      AUTO,
      placed('seqPlacement', 'path'),
    ],
    ['xPaddingBytes', 'text', ['填充字节数', 'Padding bytes'], '100-1000'],
    ['xPaddingObfsMode', 'sw', ['填充混淆', 'Padding obfuscation'], false],
    [
      'xPaddingPlacement',
      'pick',
      ['填充位置', 'Padding placement'],
      '',
      null,
      usual('queryInHeader', ['queryInHeader', 'header', 'cookie', 'query']),
      'xPaddingObfsMode',
    ],
    [
      'xPaddingKey',
      'text',
      ['填充字段名', 'Padding key'],
      '',
      null,
      ['x_padding', 'x_padding'],
      'xPaddingObfsMode',
    ],
    [
      'xPaddingHeader',
      'text',
      ['填充请求头', 'Padding header'],
      '',
      null,
      ['X-Padding', 'X-Padding'],
      'xPaddingObfsMode',
    ],
    [
      'xPaddingMethod',
      'pick',
      ['填充方式', 'Padding method'],
      '',
      null,
      usual('repeat-x', ['repeat-x', 'tokenish']),
      'xPaddingObfsMode',
    ],
    ['noSSEHeader', 'sw', ['禁用 SSE 响应头', 'Disable the SSE header'], false],
    [
      'noGRPCHeader',
      'sw',
      ['禁用 gRPC 请求头', 'Disable the gRPC header'],
      false,
      null,
      null,
      ['mode', (v: string) => v !== 'packet-up'],
    ],
    ['serverMaxHeaderBytes', 'num.byte', ['最大请求头大小', 'Max header size'], '', null, USUAL],
    [
      'h2Params.MaxReadFrameSize',
      'num.byte',
      ['最大 HTTP/2 帧大小', 'Max HTTP/2 frame size'],
      '',
      ['范围：16384 到 16777215', '16384 to 16777215'],
      USUAL,
    ],
    ...xmuxRows('3', 'enableXmux'),
  ],
};

export const WS: Part = {
  at: 'v.streamSettings.wsSettings',
  shapes: { headers: headers(false) },
  first: [
    ['path', 'text', ['路径', 'Path'], '/'],
    ['host', 'text', ['Host', 'Host'], '', null, ANY],
    ['heartbeatPeriod', 'num.sec', ['心跳间隔', 'Heartbeat interval'], '', null, ['关闭', 'Off']],
  ],
  more: [['headers', 'long', ['请求头', 'Headers'], '', HEADERS]],
};
export const HTTPUPGRADE: Part = {
  at: 'v.streamSettings.httpupgradeSettings',
  shapes: { headers: headers(false) },
  first: [
    ['path', 'text', ['路径', 'Path'], '/'],
    ['host', 'text', ['Host', 'Host'], '', null, ANY],
  ],
  more: [['headers', 'long', ['请求头', 'Headers'], '', HEADERS]],
};
export const GRPC: Part = {
  at: 'v.streamSettings.grpcSettings',
  first: [
    ['serviceName', 'text', ['服务名称', 'Service name'], ''],
    ['authority', 'text', ['Authority', 'Authority'], ''],
    ['multiMode', 'sw', ['多路模式', 'Multi mode'], false],
  ],
};
export const KCP: Part = {
  at: 'v.streamSettings.kcpSettings',
  first: [
    ['mtu', 'num', ['MTU', 'MTU'], 1350],
    ['uplinkCapacity', 'num.mbps', ['上行容量', 'Uplink capacity'], 5],
    ['downlinkCapacity', 'num.mbps', ['下行容量', 'Downlink capacity'], 20],
  ],
  more: [
    ['tti', 'num.ms', ['TTI', 'TTI'], 20],
    ['cwndMultiplier', 'num.times', ['拥塞窗口倍数', 'Congestion window multiplier'], 1],
    ['maxSendingWindow', 'num.byte', ['最大发送窗口', 'Max send window'], 2097152],
  ],
};

const through = (...all: string[]) => ['xdriveSettings.service', is(...all)] as const;
const remote = ['xdriveSettings.service', (v: string) => v !== 'local'] as const;
/** What the core uses when a tuning value is left out; Google Drive has its own numbers. */
const drives = (google: string, other: string): Pair => [google, other];
export const xdrive = (service: string): Part => {
  const google = service === 'google-drive';
  const hint = (g: string, o: string): Pair => {
    const v = google ? g : o;
    return drives(v, v);
  };
  const folder = { local: '/var/lib/xdrive', s3: 'xdrive' }[service] ?? 'xray-tunnel';
  const s = (key: string) => `xdriveSettings.${key}`;
  return {
    at: 'v.streamSettings',
    shapes: {
      id: place(s('secrets'), 0),
      secret: place(s('secrets'), 1),
      token: place(s('secrets'), 2),
      keys: words(s('secrets')),
      template: jsonText(s('template')),
      'xdriveSettings.xmux': {
        read: (v) => v !== undefined,
        write: (on) =>
          on ? { maxConnections: google ? 4 : 1, hMaxReusableSecs: '1800-3000' } : undefined,
      },
    },
    first: [
      [
        s('service'),
        'pick',
        ['存储服务', 'Storage service'],
        'google-drive',
        [
          '数据以文件形式存入网盘，由两端分别读取',
          'Traffic is stored as files that each side reads',
        ],
        [
          ['google-drive', ['Google Drive', 'Google Drive']],
          ['s3', ['S3 兼容存储', 'S3-compatible']],
          ['local', ['本地目录', 'A local folder']],
          ['template', ['自定义模板', 'Custom template']],
        ],
      ],
      [s('remoteFolder'), 'text', ['目录', 'Folder'], '', null, [folder, folder]],
      ['id', 'text', ['客户端 ID', 'Client ID'], '', null, MUST, through('google-drive')],
      [
        'secret',
        'secret',
        ['客户端密钥', 'Client secret'],
        '',
        null,
        MUST,
        through('google-drive'),
      ],
      ['token', 'secret', ['刷新令牌', 'Refresh token'], '', null, MUST, through('google-drive')],
      ['id', 'text', ['访问密钥 ID', 'Access key ID'], '', null, MUST, through('s3')],
      ['secret', 'secret', ['秘密访问密钥', 'Secret access key'], '', null, MUST, through('s3')],
      [
        s('s3.endpoint'),
        'text',
        ['端点', 'Endpoint'],
        '',
        null,
        ['https://s3.amazonaws.com', 'https://s3.amazonaws.com'],
        through('s3'),
      ],
      [s('s3.bucket'), 'text', ['存储桶', 'Bucket'], '', null, MUST, through('s3')],
      [
        'keys',
        'text',
        ['密钥', 'Secrets'],
        '',
        [
          '在模板中以 {secret0}、{secret1} 引用',
          'Referenced in the template as {secret0}, {secret1}',
        ],
        null,
        through('template'),
      ],
      [
        'template',
        'long',
        ['存储模板（JSON）', 'Storage template (JSON)'],
        '',
        null,
        MUST,
        through('template'),
      ],
    ],
    more: [
      ['token', 'secret', ['会话令牌', 'Session token'], '', null, null, through('s3')],
      [
        s('s3.region'),
        'text',
        ['区域', 'Region'],
        '',
        null,
        ['us-east-1', 'us-east-1'],
        through('s3'),
      ],
      [
        s('s3.pathStyle'),
        'sw',
        ['路径形式访问（Path-style）', 'Path-style URLs'],
        true,
        ['关闭时使用域名形式', 'When off, the bucket name goes in the host name'],
        null,
        through('s3'),
      ],
      ['address', 'text', ['连接地址', 'Connect address'], '', null, AUTO, remote],
      ['port', 'num', ['连接端口', 'Connect port'], '', null, ['443', '443'], remote],
      [
        s('segmentBytes'),
        'num.byte',
        ['分段大小', 'Segment size'],
        '',
        null,
        hint('524288', '524288'),
      ],
      [s('flushIntervalMs'), 'num.ms', ['发送间隔', 'Send interval'], '', null, hint('10', '20')],
      [s('pollIntervalMs'), 'num.ms', ['轮询间隔', 'Poll interval'], '', null, hint('50', '50')],
      [
        s('maxPollIntervalMs'),
        'num.ms',
        ['最大轮询间隔', 'Max poll interval'],
        '',
        null,
        hint('200', '500'),
      ],
      [s('eagerWindowMs'), 'num.ms', ['预发窗口', 'Eager window'], '', null, hint('2000', '2000')],
      [
        s('holeTimeoutMs'),
        'num.ms',
        ['缺失分段等待时间', 'Missing segment timeout'],
        '',
        null,
        hint('30000', '30000'),
      ],
      [
        s('sessionTtlSeconds'),
        'num.sec',
        ['会话保留时间', 'Session lifetime'],
        '',
        null,
        hint('300', '300'),
      ],
      [s('concurrency'), 'num.each', ['并发数', 'Concurrency'], '', null, hint('64', '8')],
      ...xmuxRows(google ? '4' : '1', 'xdriveSettings.xmux').map(
        (r) =>
          r &&
          ([
            r[0].startsWith('xmux.') ? s(r[0]) : r[0],
            r[1],
            r[2],
            r[3],
            r[4],
            r[5],
            r[6],
          ] as const),
      ),
    ],
  };
};
export const NETS: Record<string, Part> = {
  tcp: RAW,
  xhttp: XHTTP,
  ws: WS,
  grpc: GRPC,
  httpupgrade: HTTPUPGRADE,
  kcp: KCP,
};

/* ── Encryptions ──────────────────────────────────── */
const throttle = (key: string, name: Pair): Rows => [
  [
    `${key}.afterBytes`,
    'num.byte',
    [`${name[0]}：限速阈值`, `${name[1]}: throttle after`],
    '',
    null,
    NO_LIMIT,
  ],
  [
    `${key}.bytesPerSec`,
    'num.byte',
    [`${name[0]}：每秒上限`, `${name[1]}: max per second`],
    '',
    null,
    NO_LIMIT,
  ],
  [
    `${key}.burstBytesPerSec`,
    'num.byte',
    [`${name[0]}：突发上限`, `${name[1]}: max burst`],
    '',
    null,
    NO_LIMIT,
  ],
];
export const REALITY: Part = {
  at: 'v.streamSettings.realitySettings',
  shapes: { serverNames: words(), shortIds: words() },
  quiet: ['settings.spiderX'],
  fusions: {
    mldsa: {
      of: ['mldsa65Seed'],
      read: Boolean,
      write: () => ({ mldsa65Seed: '', 'settings.mldsa65Verify': '' }),
    },
  },
  first: [
    [
      'target',
      'text',
      ['目标网站', 'Target'],
      '',
      ['未通过认证的连接将转发至该网站', 'Unauthenticated connections are forwarded to it'],
      ['www.example.com:443', 'www.example.com:443'],
    ],
    ['serverNames', 'text', ['SNI', 'SNI'], '', COMMAS, MUST],
    [
      'settings.fingerprint',
      'pick',
      ['浏览器指纹（uTLS）', 'Browser fingerprint (uTLS)'],
      'chrome',
      null,
      PRINTS,
    ],
    ['shortIds', 'text', ['Short ID', 'Short ID'], '', COMMAS],
    [
      'privateKey',
      'text',
      ['私钥', 'Private key'],
      '',
      ['更换后，所有用户需更新订阅', 'After a change, every user must refresh their subscription'],
      MUST,
    ],
  ],
  more: [
    ['settings.spiderX', 'text', ['SpiderX', 'SpiderX'], '/'],
    [
      'xver',
      'pick',
      ['向目标网站发送 PROXY protocol', 'Send PROXY protocol to the target'],
      0,
      null,
      PROXY_PROTOCOL,
    ],
    [
      'minClientVer',
      'text',
      ['客户端最低 Xray 版本', 'Min client Xray version'],
      '',
      ['格式：26.10.21', 'Format: 26.10.21'],
      ANY,
    ],
    ['maxClientVer', 'text', ['客户端最高 Xray 版本', 'Max client Xray version'], '', null, ANY],
    ['maxTimediff', 'num.ms', ['最大时间差', 'Max time difference'], '', null, ANY],
    [
      'mldsa',
      'sw',
      ['后量子签名（ML-DSA-65）', 'Post-quantum signature (ML-DSA-65)'],
      false,
      [
        '要求目标网站的证书链足够长，用户需更新订阅',
        'The target needs a long enough certificate chain, and users must refresh their subscription',
      ],
    ],
    ['mldsa65Seed', 'text', ['签名种子', 'Signature seed'], '', null, MUST, 'mldsa'],
    [
      'settings.mldsa65Verify',
      'text',
      ['客户端验证值', 'Client verification value'],
      '',
      null,
      MUST,
      'mldsa',
    ],
    ...throttle('limitFallbackUpload', ['回落上传限速', 'Fallback upload limit']),
    ...throttle('limitFallbackDownload', ['回落下载限速', 'Fallback download limit']),
    ['masterKeyLog', 'text', ['主密钥日志', 'Master key log'], '', null, ['关闭', 'Off']],
    ['show', 'sw', ['调试日志', 'Debug output'], false],
  ],
};
const LIST = 'settings.echConfigList';
/** `name+https://dns` tells clients to look the config up each time they connect. */
const looked = (list: unknown): [name: string, dns: string] | null => {
  const text = String(list ?? '');
  const cut = text.indexOf('+');
  return cut > 0 && text.includes('://', cut) ? [text.slice(0, cut), text.slice(cut + 1)] : null;
};
const ECH: Record<string, Fusion> = {
  ech: {
    of: [LIST, 'echServerKeys'],
    read: (list: unknown, own: unknown) => (looked(list) ? 'dns' : list || own ? 'own' : 'none'),
    write: (how: string) => ({
      [LIST]: how === 'dns' ? DEFAULT_ECH_PAIR : '',
      // Whoever ends TLS decides the key, so a key of our own would only get in the way.
      echServerKeys: '',
    }),
  },
  'ech.name': {
    of: [LIST],
    read: (list: unknown) => looked(list)?.[0] ?? '',
    write: (name: string, get) => ({ [LIST]: `${name}+${looked(get(LIST))?.[1] ?? ''}` }),
  },
  'ech.dns': {
    of: [LIST],
    read: (list: unknown) => looked(list)?.[1] ?? '',
    write: (dns: string, get) => ({ [LIST]: `${looked(get(LIST))?.[0] ?? ''}+${dns}` }),
  },
};
const VERSIONS = listed(['1.0', '1.1', '1.2', '1.3']);
const CURVES = listed(['X25519MLKEM768', 'X25519', 'P-256', 'P-384', 'P-521']);
export const tls = (quic: boolean, imitates: boolean): Part => ({
  at: 'v.streamSettings.tlsSettings',
  shapes: { 'settings.pinnedPeerCertSha256': words() },
  fusions: ECH,
  first: [
    [
      'serverName',
      'text',
      ['SNI', 'SNI'],
      '',
      [
        '证书对应的域名，客户端使用该域名连接',
        'The domain on the certificate, which clients connect with',
      ],
    ],
    [
      'alpn',
      'many',
      ['ALPN', 'ALPN'],
      quic ? ['h3'] : ['h2', 'http/1.1'],
      null,
      ALPN,
      null,
      ['未设置', 'Not set'],
    ],
    !quic && [
      'settings.fingerprint',
      'pick',
      ['浏览器指纹（uTLS）', 'Browser fingerprint (uTLS)'],
      '',
      null,
      PRINTS_TLS,
    ],
  ],
  more: [
    ['minVersion', 'pick', ['TLS 最低版本', 'Min TLS version'], '1.2', null, VERSIONS],
    ['maxVersion', 'pick', ['TLS 最高版本', 'Max TLS version'], '1.3', null, VERSIONS],
    [
      'cipherSuites',
      'text',
      ['密码套件', 'Cipher suites'],
      '',
      imitates
        ? ['客户端启用浏览器指纹时忽略此项', 'Ignored by clients that use a browser fingerprint']
        : null,
      AUTO,
    ],
    ['curvePreferences', 'many', ['密钥交换算法', 'Key exchange'], [], null, CURVES, null, AUTO],
    ['rejectUnknownSni', 'sw', ['拒绝未知 SNI', 'Reject unknown SNI'], false],
    ['enableSessionResumption', 'sw', ['会话恢复', 'Session resumption'], false],
    ['disableSystemRoot', 'sw', ['禁用系统根证书', 'Disable system root certificates'], false],
    [
      'settings.pinnedPeerCertSha256',
      'text',
      ['证书指纹（SHA-256）', 'Pinned certificates (SHA-256)'],
      '',
      null,
      ANY,
    ],
    [
      'settings.verifyPeerCertByName',
      'text',
      ['证书验证名称', 'Certificate name to verify'],
      '',
      null,
      ['与 SNI 相同', 'Same as the SNI'],
    ],
    [
      'ech',
      'pick',
      ['ECH', 'ECH'],
      'none',
      [
        '加密 SNI。使用 CDN 时，只能从 DNS 获取配置。',
        'Encrypts the SNI. Behind a CDN, the config must come from DNS.',
      ],
      [
        ['none', ['关闭', 'Off']],
        ['own', ['本地密钥', 'Local key']],
        ['dns', ['从 DNS 获取', 'From DNS']],
      ],
    ],
    ['echServerKeys', 'text', ['ECH 密钥', 'ECH key'], '', null, null, ['ech', is('own')]],
    [
      'settings.echConfigList',
      'text',
      ['客户端 ECH 配置', 'Client ECH config'],
      '',
      null,
      null,
      ['ech', is('own')],
    ],
    [
      'ech.name',
      'pick',
      ['查询域名', 'Domain to query'],
      '',
      ['必须是已发布 ECH 记录的域名', 'Must be a domain that publishes an ECH record'],
      [
        ...ECH_DOMAIN_PRESETS.map((d): Option => [d.value, [d.value, d.value]]),
        [OWN, ['其他域名', 'Another domain']],
      ],
      ['ech', is('dns')],
    ],
    [
      'ech.dns',
      'pick',
      ['DNS 服务器', 'DNS server'],
      '',
      null,
      [
        ...DOH_ENDPOINT_GROUPS.flatMap((g) =>
          g.endpoints.map((e): Option => [e.value, [e.brand, e.brand]]),
        ),
        [OWN, ['其他地址', 'Another address']],
      ],
      ['ech', is('dns')],
    ],
    ['masterKeyLog', 'text', ['主密钥日志', 'Master key log'], '', null, ['关闭', 'Off']],
  ],
});
const inline = ['useFile', (v: boolean) => !v] as const;
export const CERT_SHAPES: Shapes = {
  from: { at: 'useFile', read: (v) => (v ? 'file' : 'text'), write: (v) => v === 'file' },
  certificate: lines(),
  key: lines(),
};
const signs = ['usage', (v: string) => v !== 'verify'] as const;
export const CERT_FROM: Option[] = [
  ['file', ['文件路径', 'File path']],
  ['text', ['粘贴内容', 'Pasted content']],
];
export const CERT: { first: Rows; more: Rows } = {
  first: [
    ['from', 'pick', ['来源', 'Source'], 'file', null, CERT_FROM],
    [
      'certificateFile',
      'text',
      ['证书文件', 'Certificate file'],
      '',
      null,
      ['/root/cert/fullchain.pem', '/root/cert/fullchain.pem'],
      'useFile',
    ],
    [
      'keyFile',
      'text',
      ['私钥文件', 'Private key file'],
      '',
      null,
      ['/root/cert/privkey.pem', '/root/cert/privkey.pem'],
      ['useFile', signs],
    ],
    [
      'certificate',
      'long',
      ['证书', 'Certificate'],
      '',
      null,
      ['-----BEGIN CERTIFICATE-----', '-----BEGIN CERTIFICATE-----'],
      inline,
    ],
    [
      'key',
      'long',
      ['私钥', 'Private key'],
      '',
      null,
      ['-----BEGIN PRIVATE KEY-----', '-----BEGIN PRIVATE KEY-----'],
      [inline, signs],
    ],
  ],
  more: [
    [
      'usage',
      'pick',
      ['用途', 'Usage'],
      'encipherment',
      null,
      [
        ['encipherment', ['加密', 'Encryption']],
        ['verify', ['验证', 'Verification']],
        ['issue', ['签发', 'Issuing']],
      ],
    ],
    [
      'buildChain',
      'sw',
      ['构建完整证书链', 'Build the full chain'],
      false,
      null,
      null,
      ['usage', is('issue')],
    ],
    ['oneTimeLoading', 'sw', ['仅启动时加载', 'Load only at startup'], false],
    [
      'ocspStapling',
      'num.sec',
      ['OCSP 更新间隔', 'OCSP refresh interval'],
      '',
      null,
      ['关闭', 'Off'],
    ],
  ],
};

/* ── Protocols ────────────────────────────────────── */
/** `10.0.0.0/24` is kept as an address and a number of bits. */
const subnet: Fusion = {
  of: ['subnetIp', 'subnetCidr'],
  read: (ip: unknown, bits: unknown) => {
    const at = String(ip ?? '');
    return at && bits !== undefined ? `${at}/${String(bits)}` : at;
  },
  write: (value: string) => {
    const [ip, bits] = String(value ?? '')
      .trim()
      .split('/');
    return { subnetIp: ip ?? '', subnetCidr: /^\d+$/.test(bits ?? '') ? Number(bits) : undefined };
  },
};
const publicKeyOf = (secret: string) => {
  try {
    return Wireguard.generateKeypair(secret).publicKey;
  } catch {
    return '';
  }
};
const REKEY: Pair = [
  '更换后，所有用户需重新导入配置',
  'After a change, every user must import the configuration again',
];
const FULL: Pair = ['0.0.0.0/0, ::/0', '0.0.0.0/0, ::/0'];
const tuned = (key: string, name: string, def: unknown = ''): Rows => [
  [key, typeof def === 'number' ? 'num' : 'text', [name, name], def],
];

export const PROTOS: Record<string, Part> = {
  vless: {
    at: 'v',
    shapes: { 'settings.testseed': numbers() },
    first: [],
    more: [
      [
        'settings.testseed',
        'text',
        ['Vision 填充参数', 'Vision padding'],
        '',
        null,
        ['900, 500, 900, 256', '900, 500, 900, 256'],
      ],
      ['disableFlow', 'sw', ['禁用 XTLS Flow', 'Disable XTLS Flow'], false],
    ],
  },
  shadowsocks: {
    at: 'v.settings',
    fusions: {
      method: {
        of: ['method'],
        read: (v: unknown) => v,
        // Every cipher wants a password of its own length.
        write: (method: string) => ({
          method,
          password: RandomUtil.randomShadowsocksPassword(method),
        }),
      },
    },
    first: [
      [
        'method',
        'pick',
        ['加密方式', 'Encryption method'],
        '2022-blake3-aes-256-gcm',
        null,
        listed(SSInboundMethodSchema.options),
      ],
      [
        'password',
        'text',
        ['密码', 'Password'],
        '',
        REKEY,
        MUST,
        ['method', (v: string) => v.startsWith('2022')],
      ],
      ['network', 'pick', ['网络', 'Network'], 'tcp,udp', null, TCP_UDP],
    ],
  },
  hysteria: {
    at: 'v.streamSettings.hysteriaSettings',
    shapes: {
      mask: {
        at: 'masquerade',
        read: (v) => (v as Json | undefined)?.type ?? '',
        write: (type, old) =>
          type
            ? {
                dir: '',
                url: '',
                rewriteHost: false,
                insecure: false,
                content: '',
                headers: {},
                statusCode: 0,
                ...(old as Json | undefined),
                type,
              }
            : undefined,
      },
      'masquerade.headers': headers(false),
    },
    first: [
      [
        'mask',
        'pick',
        ['伪装（Masquerade）', 'Masquerade'],
        '',
        null,
        [
          ['', ['404 页面', 'A 404 page']],
          ['proxy', ['反向代理', 'Reverse proxy']],
          ['file', ['静态文件', 'Static files']],
          ['string', ['固定内容', 'Fixed content']],
        ],
      ],
      [
        'masquerade.url',
        'text',
        ['上游地址', 'Upstream URL'],
        '',
        null,
        ['https://www.example.com', 'https://www.example.com'],
        ['mask', is('proxy')],
      ],
      [
        'masquerade.rewriteHost',
        'sw',
        ['改写 Host', 'Rewrite Host'],
        false,
        null,
        null,
        ['mask', is('proxy')],
      ],
      [
        'masquerade.xForwarded',
        'sw',
        ['发送 X-Forwarded 请求头', 'Send X-Forwarded headers'],
        false,
        null,
        null,
        ['mask', is('proxy')],
      ],
      [
        'masquerade.insecure',
        'sw',
        ['跳过上游证书验证', 'Skip upstream certificate verification'],
        false,
        null,
        null,
        ['mask', is('proxy')],
      ],
      [
        'masquerade.dir',
        'text',
        ['目录', 'Folder'],
        '',
        null,
        ['/var/www/html', '/var/www/html'],
        ['mask', is('file')],
      ],
      [
        'masquerade.statusCode',
        'num',
        ['状态码', 'Status code'],
        '',
        null,
        ['200', '200'],
        ['mask', is('string')],
      ],
      ['masquerade.content', 'long', ['内容', 'Content'], '', null, null, ['mask', is('string')]],
      [
        'masquerade.headers',
        'long',
        ['请求头', 'Headers'],
        '',
        HEADERS,
        null,
        ['mask', is('string')],
      ],
    ],
    more: [['udpIdleTimeout', 'num.sec', ['UDP 空闲超时', 'UDP idle timeout'], 60]],
  },
  tuic: {
    at: 'v.settings.server',
    first: [['sni', 'text', ['SNI', 'SNI'], '', null, MUST]],
    more: [
      [
        'congestion_control',
        'pick',
        ['拥塞控制', 'Congestion control'],
        'bbr',
        null,
        listed(['bbr', 'cubic', 'new_reno']),
      ],
      [
        'alpn',
        'many',
        ['ALPN', 'ALPN'],
        ['h3', 'spdy/3.1'],
        null,
        listed(['h3', 'spdy/3.1']),
        null,
        ['未设置', 'Not set'],
      ],
      [
        'udp_relay_mode',
        'pick',
        ['UDP 转发模式', 'UDP relay mode'],
        'native',
        null,
        listed(['native', 'quic']),
      ],
      ['zero_rtt_handshake', 'sw', ['0-RTT 握手', '0-RTT handshake'], true],
      ['max_idle_time', 'num.sec', ['空闲超时', 'Idle timeout'], 15],
      ['authentication_timeout', 'num.sec', ['认证超时', 'Authentication timeout'], 3],
      ['max_udp_relay_packet_size', 'num.byte', ['最大 UDP 包大小', 'Max UDP packet size'], 1500],
      [
        'log_level',
        'pick',
        ['日志级别', 'Log level'],
        'info',
        null,
        listed(['info', 'warn', 'error', 'debug']),
      ],
    ],
  },
  wireguard: {
    at: 'v.settings',
    fusions: { net: subnet },
    first: [
      ['secretKey', 'text', ['私钥', 'Private key'], '', REKEY, MUST],
      ['net', 'text', ['地址池', 'Address pool'], '', null, ['10.0.0.0/24', '10.0.0.0/24']],
      [
        'dns',
        'text',
        ['客户端 DNS', 'Client DNS'],
        '',
        null,
        ['1.1.1.1, 1.0.0.1', '1.1.1.1, 1.0.0.1'],
      ],
    ],
    more: [
      ['mtu', 'num', ['MTU', 'MTU'], 1420],
      ['clientAllowedIPs', 'text', ['客户端 AllowedIPs', 'Client AllowedIPs'], '', null, FULL],
    ],
  },
  amneziawg: {
    at: 'v.settings.server',
    fusions: {
      net: subnet,
      // The panel hands out the public half as stored, so it has to follow the private one.
      privateKey: {
        of: ['privateKey'],
        read: (v: unknown) => v,
        write: (privateKey: string) => ({ privateKey, publicKey: publicKeyOf(privateKey) }),
      },
      dns: {
        of: ['primaryDns', 'secondaryDns'],
        read: (a: unknown, b: unknown) => [a, b].filter(Boolean).join(', '),
        write: (value: string) => {
          const [a = '', b = ''] = words().write(value, undefined) as string[];
          return { primaryDns: a, secondaryDns: b };
        },
      },
    },
    first: [
      ['privateKey', 'text', ['私钥', 'Private key'], '', REKEY, MUST],
      ['net', 'text', ['地址池', 'Address pool'], '', null, ['10.8.1.0/24', '10.8.1.0/24']],
      ['dns', 'text', ['客户端 DNS', 'Client DNS'], ''],
    ],
    more: [
      ['mtu', 'num', ['MTU', 'MTU'], '', null, AUTO],
      ['clientAllowedIPs', 'text', ['客户端 AllowedIPs', 'Client AllowedIPs'], '', null, FULL],
      ['externalInterface', 'text', ['出口网卡', 'Outgoing interface'], '', null, AUTO],
      ['ipv6Enabled', 'sw', ['分配 IPv6 地址', 'Assign IPv6 addresses'], false],
      [
        'ipv6Subnet',
        'text',
        ['IPv6 地址池', 'IPv6 address pool'],
        '',
        null,
        ['fd86:ea04:1115::/64', 'fd86:ea04:1115::/64'],
        'ipv6Enabled',
      ],
      [
        'ipv6ExternalInterface',
        'text',
        ['IPv6 出口网卡', 'IPv6 outgoing interface'],
        '',
        null,
        AUTO,
        'ipv6Enabled',
      ],
      ...tuned('jc', 'Jc', 5),
      ...tuned('jmin', 'Jmin', 10),
      ...tuned('jmax', 'Jmax', 50),
      ...tuned('s1', 'S1', 30),
      ...tuned('s2', 'S2', 45),
      ...tuned('s3', 'S3', 10),
      ...tuned('s4', 'S4', 5),
      ...['h1', 'h2', 'h3', 'h4', 'i1', 'i2', 'i3', 'i4', 'i5'].flatMap((k) =>
        tuned(k, k.toUpperCase()),
      ),
      ...tuned('headerProtectionKey', 'HeaderProtectionKey'),
      ...tuned('contentPaddingAddition', 'ContentPaddingAddition'),
      ...tuned('rekeyAfterTime', 'RekeyAfterTime'),
      ...tuned('rekeyTimeout', 'RekeyTimeout'),
      ...tuned('rejectAfterTime', 'RejectAfterTime'),
      ...tuned('keepaliveTimeout', 'KeepaliveTimeout'),
      ...tuned('maxHandshakeAttempts', 'MaxHandshakeAttempts'),
      ['randomTrailers', 'sw', ['RandomTrailers', 'RandomTrailers'], false],
      ['disableCookies', 'sw', ['DisableCookies', 'DisableCookies'], false],
    ],
  },
  mtproto: {
    at: 'v.settings',
    first: [
      [
        'fakeTlsDomain',
        'text',
        ['FakeTLS 域名', 'FakeTLS domain'],
        'www.cloudflare.com',
        ['更换后，所有用户需重新打开链接', 'After a change, every user must open their link again'],
      ],
    ],
    more: [
      [
        'preferIp',
        'pick',
        ['连接 Telegram 的 IP 版本', 'IP version for Telegram'],
        'prefer-ipv6',
        null,
        [
          ['prefer-ipv6', ['优先 IPv6', 'Prefer IPv6']],
          ['prefer-ipv4', ['优先 IPv4', 'Prefer IPv4']],
          ['only-ipv6', ['仅 IPv6', 'IPv6 only']],
          ['only-ipv4', ['仅 IPv4', 'IPv4 only']],
        ],
      ],
      [
        'publicIpv4',
        'text',
        ['公网 IPv4', 'Public IPv4'],
        '',
        ['仅在设置推广频道后生效', 'Only used with a promoted channel'],
        AUTO,
      ],
      ['publicIpv6', 'text', ['公网 IPv6', 'Public IPv6'], '', null, AUTO],
      [
        'domainFronting.ip',
        'text',
        ['回落地址', 'Fallback address'],
        '',
        null,
        ['与 FakeTLS 域名相同', 'Same as the FakeTLS domain'],
      ],
      ['domainFronting.port', 'num', ['回落端口', 'Fallback port'], '', null, ['443', '443']],
      [
        'domainFronting.proxyProtocol',
        'sw',
        ['回落时发送 PROXY protocol', 'Send PROXY protocol to the fallback'],
        false,
      ],
      ['proxyProtocolListener', 'sw', ['接受 PROXY protocol', 'Accept PROXY protocol'], false],
      ['throttleMaxConnections', 'num.each', ['最大连接数', 'Max connections'], '', null, NO_LIMIT],
      [
        'pendingHandshakesMaxPerIp',
        'num.each',
        ['单 IP 最大未完成握手数', 'Max pending handshakes per IP'],
        '',
        null,
        NO_LIMIT,
      ],
      ['debug', 'sw', ['调试日志', 'Debug logs'], false],
    ],
  },
  masque: {
    at: 'v',
    shapes: { 'settings.address': words() },
    first: [
      [
        'streamSettings.masqueSettings.path',
        'text',
        ['路径', 'Path'],
        '/.well-known/masque/ip/*/*/',
      ],
      [
        'settings.address',
        'text',
        ['地址池', 'Address pool'],
        '10.14.0.1/24, fd14::1/64',
        ['最多各一个 IPv4 和 IPv6 网段', 'At most one IPv4 and one IPv6 range'],
      ],
    ],
    more: [['settings.mtu', 'num', ['MTU', 'MTU'], '', null, ['1280', '1280']]],
  },
  http: {
    at: 'v.settings',
    first: [],
    more: [
      ['allowTransparent', 'sw', ['允许透明代理请求', 'Allow transparent proxy requests'], false],
      ...LEVEL,
    ],
  },
  mixed: {
    at: 'v.settings',
    first: [
      [
        'auth',
        'pick',
        ['认证方式', 'Authentication'],
        'password',
        null,
        [
          ['password', ['用户名和密码', 'Username and password']],
          ['noauth', ['无', 'None']],
        ],
      ],
      ['udp', 'sw', ['UDP', 'UDP'], false],
      [
        'ip',
        'text',
        ['UDP 地址', 'UDP address'],
        '',
        ['必须是本机的 IP', 'Must be an IP address of this server'],
        ['127.0.0.1', '127.0.0.1'],
        'udp',
      ],
    ],
    more: LEVEL,
  },
  tunnel: {
    at: 'v.settings',
    shapes: { portMap: pairs() },
    first: [
      [
        'rewriteAddress',
        'text',
        ['目标地址', 'Destination address'],
        '',
        null,
        ['原始地址', 'Original address'],
      ],
      [
        'rewritePort',
        'num',
        ['目标端口', 'Destination port'],
        '',
        null,
        ['原始端口', 'Original port'],
      ],
      ['allowedNetwork', 'pick', ['网络', 'Network'], 'tcp,udp', null, TCP_UDP],
    ],
    more: [
      [
        'portMap',
        'long',
        ['端口映射', 'Port mapping'],
        '',
        ['每行一个，如 5555 = 1.1.1.1:7777', 'One per line, such as 5555 = 1.1.1.1:7777'],
      ],
      ['followRedirect', 'sw', ['跟随重定向', 'Follow redirect'], false],
      ...LEVEL,
    ],
  },
  tun: {
    at: 'v.settings',
    shapes: {
      gateway: words(),
      dns: words(),
      autoSystemRoutingTable: words(),
      autoSystemWfpBlockLeak: words(),
    },
    first: [
      ['name', 'text', ['接口名称', 'Interface name'], 'xray0'],
      [
        'gateway',
        'text',
        ['网关', 'Gateway'],
        '',
        null,
        ['10.0.0.1/16, fc00::1/64', '10.0.0.1/16, fc00::1/64'],
      ],
      ['dns', 'text', ['DNS', 'DNS'], '', null, ['1.1.1.1, 8.8.8.8', '1.1.1.1, 8.8.8.8']],
    ],
    more: [
      ['mtu', 'num', ['MTU', 'MTU'], 1500],
      ['autoSystemRoutingTable', 'text', ['系统路由网段', 'System routes'], '', null, FULL],
      ['autoOutboundsInterface', 'text', ['出口网卡', 'Outgoing interface'], 'auto'],
      [
        'autoSystemDnsToGateway',
        'sw',
        ['使用网关作为系统 DNS', 'Use the gateway as system DNS'],
        false,
        ['仅支持 Linux', 'Linux only'],
      ],
      [
        'autoSystemWfpBlockLeak',
        'text',
        ['Windows 防泄漏', 'Windows leak protection'],
        '',
        ['如 all、dns、tcp/25', 'Such as all, dns or tcp/25'],
        ['关闭', 'Off'],
      ],
      [
        'desc',
        'text',
        ['Windows 适配器类型', 'Windows adapter type'],
        '',
        null,
        ['Wintun', 'Wintun'],
      ],
      ['guid', 'text', ['Windows 适配器 GUID', 'Windows adapter GUID'], '', null, AUTO],
      ...LEVEL,
    ],
  },
};
export const ACCOUNT: Rows = [
  ['user', 'text', ['用户名', 'Username'], '', null, MUST],
  ['pass', 'text', ['密码', 'Password'], '', null, MUST],
];

/* ── Connection and QUIC ──────────────────────────── */
const CARRIERS = ['tcpSettings', 'wsSettings', 'httpupgradeSettings'];
const CDN_HEADER = 'CF-Connecting-IP';
/** Where the address of a user comes from: two settings that must never disagree. */
const realIp: Fusion = {
  of: [
    'sockopt.trustedXForwardedFor',
    'sockopt.acceptProxyProtocol',
    ...CARRIERS.map((c) => `${c}.acceptProxyProtocol`),
  ],
  read: (trusted: unknown, ...proxy: unknown[]) =>
    proxy.some(Boolean)
      ? 'proxy'
      : ((trusted as string[] | undefined) ?? []).some(
            (h) => h.toLowerCase() === CDN_HEADER.toLowerCase(),
          )
        ? 'cloudflare'
        : 'off',
  write: (value: string, get) => {
    const trusted = (get('sockopt.trustedXForwardedFor') as string[] | undefined) ?? [];
    return {
      'sockopt.trustedXForwardedFor':
        value === 'cloudflare' ? [...new Set([...trusted, CDN_HEADER])] : [],
      'sockopt.acceptProxyProtocol': value === 'proxy',
      ...Object.fromEntries(
        CARRIERS.filter((c) => get(c) !== undefined).map((c) => [
          `${c}.acceptProxyProtocol`,
          value === 'proxy',
        ]),
      ),
    };
  },
};
const WITH_HEADERS = ['ws', 'httpupgrade', 'xhttp', 'grpc'];
/** `network` decides who can tell the real address: headers need HTTP, PROXY needs TCP. */
export const socket = (network: string, protocol: string): Part => {
  const tproxy: Rows = [
    [
      'sockopt.tproxy',
      'pick',
      ['透明代理', 'Transparent proxy'],
      'off',
      null,
      [
        ['off', ['关闭', 'Off']],
        ['redirect', ['Redirect', 'Redirect']],
        ['tproxy', ['TProxy', 'TProxy']],
      ],
    ],
  ];
  const asks: Option[] = [
    ['off', ['连接来源 IP', 'Connection source']],
    ...(WITH_HEADERS.includes(network)
      ? [['cloudflare', ['CDN 请求头', 'CDN header']] as const]
      : []),
    ...(network === 'kcp'
      ? []
      : [['proxy', ['PROXY protocol（中转）', 'PROXY protocol (relay)']] as const]),
  ];
  const tunnel = protocol === 'tunnel';
  const web = !tunnel && !['wireguard', 'hysteria', 'masque'].includes(protocol);
  return {
    at: 'v.streamSettings',
    shapes: {
      'sockopt.trustedXForwardedFor': words(),
      'sockopt.tcpFastOpen': { read: Boolean, write: (v) => v },
    },
    fusions: { real: realIp },
    first: tunnel
      ? tproxy
      : web && asks.length > 1
        ? [
            [
              'real',
              'pick',
              ['客户端真实 IP', 'Real client IP'],
              'off',
              [
                '使用 CDN 或中转时，需指定获取方式',
                'Choose how to get it when behind a CDN or relay',
              ],
              asks,
            ],
          ]
        : [],
    more: [
      WITH_HEADERS.includes(network) && [
        'sockopt.trustedXForwardedFor',
        'text',
        ['可信的 IP 请求头', 'Trusted IP headers'],
        '',
        null,
        ['CF-Connecting-IP, X-Real-IP', 'CF-Connecting-IP, X-Real-IP'],
      ],
      [
        'sockopt.tcpcongestion',
        'pick',
        ['拥塞控制', 'Congestion control'],
        '',
        null,
        [
          ['', ['系统默认', 'System default']],
          ...listed(['bbr', 'cubic', 'reno']),
          [OWN, ['其他', 'Other']],
        ],
      ],
      ['sockopt.tcpFastOpen', 'sw', ['TCP Fast Open', 'TCP Fast Open'], false],
      ['sockopt.tcpMptcp', 'sw', ['Multipath TCP', 'Multipath TCP'], false],
      ['sockopt.penetrate', 'sw', ['Penetrate', 'Penetrate'], false],
      ['sockopt.V6Only', 'sw', ['仅监听 IPv6', 'IPv6 only'], false],
      ...(tunnel ? [] : tproxy),
      ['sockopt.mark', 'num', ['路由标记', 'Routing mark'], '', null, ['未设置', 'Not set']],
      [
        'sockopt.tcpKeepAliveIdle',
        'num.sec',
        ['保活空闲时间', 'Keepalive idle time'],
        '',
        null,
        USUAL,
      ],
      [
        'sockopt.tcpKeepAliveInterval',
        'num.sec',
        ['保活间隔', 'Keepalive interval'],
        '',
        null,
        USUAL,
      ],
      ['sockopt.tcpUserTimeout', 'num.ms', ['TCP 用户超时', 'TCP user timeout'], '', null, USUAL],
      [
        'sockopt.tcpMaxSeg',
        'num.byte',
        ['TCP 最大分段大小（MSS）', 'TCP max segment size (MSS)'],
        '',
        null,
        USUAL,
      ],
      ['sockopt.tcpWindowClamp', 'num.byte', ['TCP 最大窗口', 'TCP max window'], '', null, USUAL],
      ['sockopt.interface', 'text', ['绑定网卡', 'Bind to interface'], '', null, AUTO],
    ],
  };
};
export const EYES = 'sockopt.happyEyeballs';
const eyes = 'sockopt.happyEyeballs.on';
/** The same socket options on the side that dials: an exit, or a client told by an address. */
export const dialing: Part = {
  at: '',
  shapes: {
    [eyes]: {
      at: EYES,
      read: Boolean,
      write: (on) => (on ? HappyEyeballsSchema.parse({}) : undefined),
    },
    'sockopt.tcpFastOpen': { read: Boolean, write: (v) => v },
  },
  first: [],
  more: [
    ['sockopt.domainStrategy', 'pick', ['域名解析策略', 'Domain strategy'], 'AsIs', null, FREEDOM],
    [
      'sockopt.addressPortStrategy',
      'pick',
      ['从 DNS 记录获取地址和端口', 'Address and port from DNS'],
      'none',
      null,
      [
        ['none', ['关闭', 'Off']],
        ['SrvPortOnly', ['SRV，仅端口', 'SRV, port only']],
        ['SrvAddressOnly', ['SRV，仅地址', 'SRV, address only']],
        ['SrvPortAndAddress', ['SRV，端口和地址', 'SRV, port and address']],
        ['TxtPortOnly', ['TXT，仅端口', 'TXT, port only']],
        ['TxtAddressOnly', ['TXT，仅地址', 'TXT, address only']],
        ['TxtPortAndAddress', ['TXT，端口和地址', 'TXT, port and address']],
      ],
    ],
    [
      eyes,
      'sw',
      ['并行连接 IPv4 和 IPv6（Happy Eyeballs）', 'Try IPv4 and IPv6 in parallel (Happy Eyeballs)'],
      false,
    ],
    [`${EYES}.tryDelayMs`, 'num.ms', ['尝试间隔', 'Delay between attempts'], 250, null, null, eyes],
    [`${EYES}.prioritizeIPv6`, 'sw', ['优先 IPv6', 'Prefer IPv6'], false, null, null, eyes],
    [`${EYES}.interleave`, 'num.each', ['地址族交错数', 'Interleave count'], 1, null, null, eyes],
    [
      `${EYES}.maxConcurrentTry`,
      'num.each',
      ['最大并发尝试数', 'Max concurrent attempts'],
      4,
      null,
      null,
      eyes,
    ],
    ...(socket('tcp', '').more ?? []).filter(
      (r) => r && !['sockopt.trustedXForwardedFor', 'sockopt.V6Only'].includes(r[0]),
    ),
  ],
};
export const SOCKOPT_ROWS: Rows = [
  ['opt', 'text', ['选项', 'Option'], '', ['选项编号', 'The option’s number'], MUST],
  ['value', 'text', ['值', 'Value'], '', null, MUST],
  [
    'type',
    'pick',
    ['值类型', 'Value type'],
    'int',
    null,
    [
      ['int', ['数字', 'Number']],
      ['str', ['字符串', 'String']],
    ],
  ],
  ['level', 'text', ['层级', 'Level'], '6'],
  [
    'system',
    'pick',
    ['适用系统', 'Applies to system'],
    '',
    null,
    [
      ['', ['全部', 'All']],
      ...plain([
        ['linux', 'Linux'],
        ['windows', 'Windows'],
        ['darwin', 'macOS'],
      ]),
    ],
  ],
  [
    'network',
    'pick',
    ['适用网络', 'Applies to network'],
    '',
    null,
    [['', ['全部', 'All']], ...listed(['tcp', 'tcp4', 'tcp6', 'udp', 'udp4', 'udp6'])],
  ],
];
const BRUTAL = ['congestion', (v: string) => v.endsWith('brutal')] as const;
/** What a QUIC stream may tune. Only an entrance says which ports a client may hop between. */
export const quic = ({
  at,
  hops,
  hysteria,
  drive,
  dials = false,
}: {
  at: string;
  hops: boolean;
  hysteria: boolean;
  drive: boolean;
  /** The side that connects, rather than the one that waits. */
  dials?: boolean;
}): Part => ({
  at,
  fusions: {
    'udpHop.ports': {
      of: ['udpHop.ports'],
      read: (v: unknown) => v,
      write: (ports: string, get) =>
        ports
          ? { 'udpHop.ports': ports, 'udpHop.interval': get('udpHop.interval') ?? '5-10' }
          : { udpHop: undefined },
    },
  },
  first: hops
    ? [
        [
          'udpHop.ports',
          'text',
          ['端口跳跃', 'Port hopping'],
          '',
          dials
            ? [
                '对端必须在这些端口上都可连接',
                'The other side must accept connections on all of them',
              ]
            : [
                '下发给客户端的端口范围，需先在防火墙中转发到该入站',
                'The port range sent to clients. Forward it to this inbound in the firewall first.',
              ],
          ['关闭', 'Off'],
        ],
        [
          'udpHop.interval',
          'text',
          ['跳跃间隔（秒）', 'Hop interval (s)'],
          '5-10',
          null,
          null,
          'udpHop.ports',
        ],
      ]
    : [],
  more: [
    [
      'congestion',
      'pick',
      ['拥塞控制', 'Congestion control'],
      '',
      null,
      [
        ['', AUTO],
        ...listed([
          'bbr',
          'reno',
          ...(hysteria ? ['brutal'] : []),
          ...(drive ? [] : ['force-brutal']),
        ]),
      ],
    ],
    [
      'bbrProfile',
      'pick',
      ['BBR 模式', 'BBR profile'],
      '',
      null,
      [
        ['', USUAL],
        ['conservative', ['保守', 'Conservative']],
        ['standard', ['标准', 'Standard']],
        ['aggressive', ['激进', 'Aggressive']],
      ],
      ['congestion', is('', 'bbr')],
    ],
    [
      'brutalUp',
      'text',
      ['Brutal 上传带宽', 'Brutal upload bandwidth'],
      '',
      null,
      ['100 mbps', '100 mbps'],
      BRUTAL,
    ],
    [
      'brutalDown',
      'text',
      ['Brutal 下载带宽', 'Brutal download bandwidth'],
      '',
      null,
      ['100 mbps', '100 mbps'],
      BRUTAL,
    ],
    [
      'brutalDisableLossCompensation',
      'sw',
      ['Brutal 不补偿丢包', 'Brutal without loss compensation'],
      false,
      null,
      null,
      BRUTAL,
    ],
    ['maxIdleTimeout', 'num.sec', ['空闲超时', 'Idle timeout'], '', null, USUAL],
    ['keepAlivePeriod', 'num.sec', ['保活间隔', 'Keepalive interval'], '', null, USUAL],
    ['maxIncomingStreams', 'num.each', ['最大并发流', 'Max concurrent streams'], '', null, USUAL],
    [
      'initStreamReceiveWindow',
      'num.byte',
      ['流初始窗口', 'Initial stream window'],
      '',
      null,
      USUAL,
    ],
    ['maxStreamReceiveWindow', 'num.byte', ['流最大窗口', 'Max stream window'], '', null, USUAL],
    [
      'initConnectionReceiveWindow',
      'num.byte',
      ['连接初始窗口', 'Initial connection window'],
      '',
      null,
      USUAL,
    ],
    [
      'maxConnectionReceiveWindow',
      'num.byte',
      ['连接最大窗口', 'Max connection window'],
      '',
      null,
      USUAL,
    ],
    ['disablePathMTUDiscovery', 'sw', ['禁用 MTU 探测', 'Disable MTU discovery'], false],
    [
      'disableChromeParrot',
      'sw',
      ['禁用 Chrome QUIC 指纹', 'Disable Chrome QUIC fingerprint'],
      false,
    ],
    ['disableGSO', 'sw', ['禁用 GSO', 'Disable GSO'], false],
    ['disableStatelessReset', 'sw', ['禁用 Stateless Reset', 'Disable stateless reset'], false],
    ['debug', 'sw', ['调试日志', 'Debug output'], false],
  ],
});

/* ── The rest of the page ─────────────────────────── */
export const LIMITS: Part = {
  at: 'v',
  shapes: {
    total: {
      read: (v) => Math.round((Number(v) / 2 ** 30) * 100) / 100 || 0,
      write: (v) => Math.round(Number(v ?? 0) * 2 ** 30),
    },
  },
  first: [
    ['total', 'num.gb', ['流量上限', 'Traffic limit'], '', null, NO_LIMIT],
    ['expiryTime', 'day', ['到期时间', 'Expires'], 0, null, ['永久', 'Never']],
    [
      'trafficReset',
      'pick',
      ['流量重置', 'Traffic reset'],
      'never',
      null,
      [
        ['never', ['不重置', 'Never']],
        ['hourly', ['每小时', 'Hourly']],
        ['daily', ['每天', 'Daily']],
        ['weekly', ['每周', 'Weekly']],
        ['monthly', ['每月', 'Monthly']],
      ],
    ],
    [
      'trafficResetDay',
      'num.date',
      ['每月重置日', 'Reset day'],
      1,
      null,
      null,
      ['trafficReset', is('monthly')],
    ],
    [
      'preserveClientTraffic',
      'sw',
      ['重置时保留用户流量', 'Keep user traffic when resetting'],
      false,
      null,
      null,
      ['trafficReset', (v: string) => v !== 'never'],
    ],
  ],
};
export const SNIFFING: Part = {
  at: 'v.sniffing',
  shapes: { domainsExcluded: words(), ipsExcluded: words() },
  first: [
    [
      'enabled',
      'sw',
      ['流量嗅探', 'Sniffing'],
      false,
      ['域名规则依赖此项', 'Required by domain rules'],
    ],
  ],
  more: [
    [
      'destOverride',
      'many',
      ['嗅探协议', 'Protocols to sniff'],
      ['http', 'tls', 'quic', 'fakedns'],
      null,
      [
        ['http', ['HTTP', 'HTTP']],
        ['tls', ['TLS', 'TLS']],
        ['quic', ['QUIC', 'QUIC']],
        ['fakedns', ['假 DNS', 'FakeDNS']],
      ],
      'enabled',
      ['未选择', 'None'],
    ],
    ['routeOnly', 'sw', ['仅用于路由', 'Use for routing only'], false, null, null, 'enabled'],
    ['metadataOnly', 'sw', ['仅使用元数据', 'Metadata only'], false, null, null, 'enabled'],
    ['domainsExcluded', 'text', ['排除的域名', 'Excluded domains'], '', null, NONE, 'enabled'],
    ['ipsExcluded', 'text', ['排除的 IP', 'Excluded IPs'], '', null, NONE, 'enabled'],
  ],
};
