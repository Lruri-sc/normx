import { TCP_MASK_PRESETS } from '@/lib/xray/finalmask-presets';
import { masksFor, newMaskSettings, newProfile, newRelay } from '@/lib/xray/mask-settings';
import type { MaskScope } from '@/lib/xray/mask-settings';
import { XDNS_LEGACY_EDNS0 } from '@/lib/xray/xdns-mask';
import { RandomUtil } from '@/utils';

import { MASKS, maskName } from '../../data/masks';
import { Slot } from '../../ui/choose';
import { OWN, Several } from '../../ui/form';
import type { Option, Rows } from '../../ui/form';
import { count, L, list, NB, T } from '../../ui/lang';
import type { Pair } from '../../ui/lang';
import { jsonText, shaped, words } from '../../ui/lens';
import type { Fusion, Shapes } from '../../ui/lens';
import { Act, Acts, Note } from '../../ui/parts';
import type { Json } from '../../ui/path';
import { inside } from '../../ui/sheet';
import type { Sheet } from '../../ui/sheet';
import { dressed } from './block';
import { ALPN, AUTO, MUST, NONE, USUAL } from './rows';

const s = (key: string) => `settings.${key}`;
const MS: Pair = ['毫秒，支持范围，如 10-20', 'Milliseconds, or a range such as 10-20'];

/* ── Pieces of a packet ───────────────────────────── */
type Piece = Json;
interface PieceKind {
  noise?: boolean;
  /** How long to wait before it, where that can be said. */
  waits?: boolean;
}
const CLEARED = {
  type: undefined,
  packet: undefined,
  rand: undefined,
  randRange: undefined,
  reuse: undefined,
  transform: undefined,
};
const fresh = (noise?: boolean) => (noise ? '1-8192' : 0);
const pieceSheet =
  ({ noise }: PieceKind) =>
  (sheet: Sheet): Sheet =>
    dressed(sheet, {
      shapes: { transform: jsonText() },
      fusions: {
        how: {
          of: ['type', 'reuse', 'transform'],
          read: (_type: unknown, reuse: unknown, transform: unknown) =>
            reuse !== undefined ? 'reuse' : transform !== undefined ? 'transform' : 'bytes',
          write: (how: string) => ({
            ...CLEARED,
            ...(how === 'bytes'
              ? { type: 'array', rand: fresh(noise), randRange: '0-255' }
              : how === 'reuse'
                ? { reuse: '' }
                : { transform: {} }),
          }),
        },
        // The core takes random bytes or given ones, and refuses a piece that carries both.
        type: {
          of: ['type'],
          read: (type: unknown) => type,
          write: (type: string) =>
            type === 'array'
              ? { type, packet: undefined, rand: fresh(noise), randRange: '0-255' }
              : {
                  type,
                  packet: type === 'base64' ? RandomUtil.randomBase64() : '',
                  rand: undefined,
                  randRange: undefined,
                },
        },
      },
    });
const given = (p: Piece) => Array.isArray(p.packet) && p.packet.length > 0;
const pieceRows =
  ({ noise, waits }: PieceKind) =>
  (p: Piece): Rows => {
    const bytes = ['how', (v: string) => v === 'bytes'] as const;
    return [
      [
        'how',
        'pick',
        ['类型', 'Type'],
        'bytes',
        null,
        [
          ['bytes', ['字节', 'Bytes']],
          ['reuse', ['引用已捕获的数据', 'Captured data']],
          ['transform', ['转换（transform）', 'Transform']],
        ],
      ],
      !given(p) && [
        'type',
        'pick',
        ['格式', 'Format'],
        'array',
        null,
        [
          ['array', ['随机字节', 'Random bytes']],
          ['str', ['文本', 'Text']],
          ['hex', ['十六进制', 'Hex']],
          ['base64', ['Base64', 'Base64']],
          ...(noise ? [['exp', ['表达式', 'Expression']] as const] : []),
        ],
        bytes,
      ],
      ...((p.type ?? 'array') === 'array' && !given(p)
        ? ([
            noise
              ? [
                  'rand',
                  'text',
                  ['长度（字节）', 'Length (bytes)'],
                  '',
                  null,
                  ['1-8192', '1-8192'],
                  bytes,
                ]
              : ['rand', 'num.byte', ['长度（字节）', 'Length (bytes)'], 0, null, null, bytes],
            ['randRange', 'text', ['字节取值范围', 'Byte range'], '0-255', null, null, bytes],
          ] as Rows)
        : []),
      p.type !== 'array' &&
        p.type !== undefined && [
          'packet',
          'long',
          ['内容', 'Content'],
          '',
          p.type === 'exp'
            ? ['示例：<b 0d0a0d0a><t><rc 20-40>', 'Example: <b 0d0a0d0a><t><rc 20-40>']
            : null,
          null,
          bytes,
        ],
      [
        'reuse',
        'text',
        ['引用名称', 'Captured name'],
        '',
        null,
        MUST,
        ['how', (v) => v === 'reuse'],
      ],
      [
        'transform',
        'long',
        ['转换规则（JSON）', 'Transform (JSON)'],
        '',
        [
          '示例：{"op":"concat","args":[{"reuse":"nonce"}]}',
          'Example: {"op":"concat","args":[{"reuse":"nonce"}]}',
        ],
        null,
        ['how', (v) => v === 'transform'],
      ],
      [
        'capture',
        'text',
        ['捕获为', 'Capture as'],
        '',
        ['后续数据段可通过该名称引用', 'Later items can refer to it by this name'],
        ['不捕获', 'Not captured'],
        ['how', (v) => v !== 'reuse'],
      ],
      waits &&
        (noise
          ? ['delay', 'text', ['发送后延迟', 'Delay after'], '', MS, ['无', 'None']]
          : ['delay', 'num.ms', ['发送前延迟', 'Delay before'], '', null, ['无', 'None']]),
    ];
  };
function pieceName(p: Piece): string {
  if (p.reuse !== undefined) {
    return p.reuse ? L(`引用 ${String(p.reuse)}`, `Captured ${String(p.reuse)}`) : '';
  }
  if (p.transform !== undefined) return L('转换结果', 'Transformed data');
  if (given(p)) {
    const n = (p.packet as unknown[]).length;
    return L(`${n}${NB}字节固定数据`, count(n, 'fixed byte'));
  }
  if ((p.type ?? 'array') === 'array') {
    return L(`${String(p.rand ?? 0)}${NB}字节随机数据`, `${String(p.rand ?? 0)} random bytes`);
  }
  return String(p.packet ?? '').slice(0, 60);
}
function Pieces({
  sheet,
  at,
  add,
  ...kind
}: PieceKind & { sheet: Sheet; at: string; add: string }) {
  return (
    <Several<Piece>
      sheet={sheet}
      at={at}
      rows={pieceRows(kind)}
      dress={pieceSheet(kind)}
      name={pieceName}
      order
      make={() => ({
        type: 'array',
        rand: fresh(kind.noise),
        randRange: '0-255',
        ...(kind.waits ? { delay: kind.noise ? '10-20' : 0 } : {}),
      })}
      add={add}
    />
  );
}

/** Several packets in a row, each made of pieces. */
function Groups({
  sheet,
  at,
  title,
  add,
}: {
  sheet: Sheet;
  at: string;
  title: string;
  add: string;
}) {
  return (
    <>
      <p className="sub">{title}</p>
      <Several<Piece[]>
        sheet={sheet}
        at={at}
        rows={() => []}
        name={(_, i) => L(`第 ${i + 1}${NB}组`, `Group ${i + 1}`)}
        note={(group) => list(group.map(pieceName).filter(Boolean)) || L('空', 'Empty')}
        order
        make={() => []}
        add={add}
        below={(_, i) => (
          <Pieces sheet={sheet} at={`${at}.${i}`} waits add={L('添加数据段', 'Add item')} />
        )}
      />
    </>
  );
}

/* ── One mask ─────────────────────────────────────── */
type Mask = { type: string; settings?: Json };
const on = (key: string) => [s(key), Boolean] as const;
const gecko = ['mode', (v: string) => v === 'gecko'] as const;
const signed = [s('yggdrasil'), (v: boolean) => !v] as const;
const online = [s('yggdrasil'), (v: boolean) => v] as const;
const CHANNEL: Pair = [
  '格式：名称:路径，不能以 minecraft: 开头',
  'Format: name:path, not starting with minecraft:',
];

/** The rows of each mask: the ones that matter, and the rare ones. */
function rowsOf({ type, settings = {} }: Mask, kind: 'tcp' | 'udp'): { first: Rows; more?: Rows } {
  switch (type) {
    case 'fragment':
      return {
        first: [
          [
            s('packets'),
            'pick',
            ['分片的数据包', 'Packets to fragment'],
            '',
            null,
            [
              ['tlshello', ['TLS 握手', 'TLS hello']],
              ['1-3', ['第 1-3 个', 'Packets 1-3']],
              ['1-5', ['第 1-5 个', 'Packets 1-5']],
              ['', ['全部', 'All']],
              [OWN, ['自定义范围', 'Custom range']],
            ],
          ],
          [
            s('lengths'),
            'text',
            ['分片长度', 'Fragment length'],
            '',
            ['单位为字节，填写多个时依次使用', 'In bytes. Multiple values are used in turn.'],
            ['100-200', '100-200'],
          ],
          [s('delays'), 'text', ['分片间隔', 'Fragment interval'], '', MS, ['无', 'None']],
          [s('maxSplit'), 'text', ['最大分片数', 'Max fragments'], '', null, ['不限', 'No limit']],
        ],
      };
    case 'sudoku':
      return {
        first: [
          [s('password'), 'text', ['密码', 'Password'], '', null, MUST],
          [
            s('ascii'),
            'pick',
            ['流量外观', 'Appearance'],
            '',
            null,
            [
              ['', ['随机数据', 'Random data']],
              ['prefer_ascii', ['ASCII 文本', 'ASCII text']],
            ],
          ],
        ],
        more: [
          [s('customTable'), 'text', ['自定义编码表', 'Custom table'], '', null, AUTO],
          [s('customTables'), 'text', ['轮换编码表', 'Rotating tables'], '', null, NONE],
          [s('paddingMin'), 'num', ['最小填充', 'Min padding'], 0],
          [s('paddingMax'), 'num', ['最大填充', 'Max padding'], 0],
        ],
      };
    case 'filter':
      return {
        first: [
          [
            s('allowedSourceIPs'),
            'text',
            ['允许的来源 IP', 'Allowed source IPs'],
            '',
            ['示例：10.0.0.0/8, geoip:ir', 'Example: 10.0.0.0/8, geoip:ir'],
            ['不限', 'Any'],
          ],
          [s('blockedSourceIPs'), 'text', ['拒绝的来源 IP', 'Blocked source IPs'], '', null, NONE],
        ],
      };
    case 'proxy-protocol':
      return {
        first: [
          [
            s('version'),
            'pick',
            ['版本', 'Version'],
            2,
            [
              '必须位于最后一层，缺少该头部的连接将被拒绝',
              'Must be the last layer. Connections without this header are rejected.',
            ],
            [
              [1, ['v1', 'v1']],
              [2, ['v2', 'v2']],
            ],
          ],
        ],
      };
    case 'header-custom':
      return {
        first:
          kind === 'tcp'
            ? []
            : [
                [
                  s('mode'),
                  'pick',
                  ['头部位置', 'Header position'],
                  '',
                  null,
                  [
                    ['', ['每个数据包前', 'Before every packet']],
                    ['standalone', ['连接开始时单独发送', 'Sent once, before the data']],
                  ],
                ],
              ],
      };
    case 'xmc':
      return {
        first: [
          [s('hostname'), 'text', ['服务器地址', 'Server address'], '', null, AUTO],
          [
            s('yggdrasil'),
            'sw',
            ['Yggdrasil 认证', 'Yggdrasil sign-in'],
            false,
            [
              '使用外置登录服务器的账号，而非 Mojang 账号',
              'Uses accounts from a third-party auth server instead of Mojang',
            ],
          ],
          [
            s('yggdrasil.api'),
            'text',
            ['认证服务器地址', 'Auth server address'],
            '',
            null,
            MUST,
            online,
          ],
          [s('yggdrasil.username'), 'text', ['账号', 'Account'], '', null, null, online],
          [s('yggdrasil.password'), 'text', ['密码', 'Password'], '', null, null, online],
          [s('yggdrasil.player'), 'text', ['玩家名称', 'Player name'], '', null, AUTO, online],
          [s('password'), 'text', ['密码', 'Password'], '', null, MUST, signed],
        ],
        more: [
          [
            'padding',
            'pick',
            ['握手填充', 'Handshake padding'],
            'preset',
            null,
            [
              ['preset', ['自动', 'Automatic']],
              ['custom', ['自定义', 'Custom']],
              ['off', ['无', 'None']],
            ],
          ],
          [
            s('dataChannel'),
            'text',
            ['数据频道', 'Data channel'],
            '',
            CHANNEL,
            ['xmc:data', 'xmc:data'],
          ],
          [
            s('paddingChannel'),
            'text',
            ['填充频道', 'Padding channel'],
            '',
            CHANNEL,
            ['xmc:pad', 'xmc:pad'],
          ],
          [
            s('protocolVersion'),
            'num',
            ['游戏协议版本', 'Game protocol version'],
            '',
            ['775 对应 26.1', '775 is version 26.1'],
            AUTO,
          ],
        ],
      };
    case 'salamander':
      return {
        first: [
          [
            'mode',
            'pick',
            ['混淆方式', 'Obfuscation'],
            'salamander',
            null,
            [
              ['salamander', ['仅混淆内容', 'Content only']],
              ['gecko', ['混淆内容和长度', 'Content and length']],
            ],
          ],
          [s('password'), 'text', ['密码', 'Password'], '', null, MUST],
          [
            s('packetSize'),
            'text',
            ['数据包大小', 'Packet size'],
            '',
            ['字节范围，最大 2048', 'Range in bytes, up to 2048'],
            ['512-1200', '512-1200'],
            gecko,
          ],
        ],
      };
    case 'mkcp-legacy':
      return {
        first: [
          [
            s('header'),
            'pick',
            ['伪装类型', 'Disguise as'],
            '',
            null,
            [
              ['', ['不伪装，仅加密', 'None, encryption only']],
              ['dns', ['DNS 查询', 'DNS query']],
              ['dtls', ['DTLS', 'DTLS']],
              ['srtp', ['视频通话（SRTP）', 'Video call (SRTP)']],
              ['utp', ['BT 下载（uTP）', 'BitTorrent (uTP)']],
              ['wechat', ['微信视频通话', 'WeChat video call']],
              ['wireguard', ['WireGuard', 'WireGuard']],
            ],
          ],
          [
            s('value'),
            'text',
            settings.header === 'dns' ? ['域名', 'Domain'] : ['密码', 'Password'],
            '',
            null,
            settings.header === 'dns' ? ['www.example.com', 'www.example.com'] : null,
          ],
        ],
      };
    case 'xdns':
      return {
        first: [],
        more: [
          [
            s('extraPoll'),
            'num',
            ['额外轮询次数', 'Extra polls'],
            '',
            [
              '范围：0 到 3，数值越大速度越快，特征也越明显',
              '0 to 3. Higher is faster but easier to detect.',
            ],
            ['0', '0'],
          ],
        ],
      };
    case 'xicmp':
      return {
        first: [
          [
            s('dgram'),
            'sw',
            ['免 root 模式', 'Rootless mode'],
            false,
            ['使用系统的 ping 套接字', 'Uses the system’s ping socket'],
          ],
          [s('ips'), 'text', ['允许的 IP', 'Allowed IPs'], '', null, ['不限', 'Any']],
        ],
      };
    case 'realm':
      return {
        first: [
          [
            s('url'),
            'text',
            ['会合服务器地址', 'Rendezvous address'],
            '',
            null,
            ['realm://token@example.com:443/id', 'realm://token@example.com:443/id'],
          ],
          [
            s('stunServers'),
            'text',
            ['STUN 服务器', 'STUN servers'],
            '',
            null,
            ['stun.l.google.com:19302', 'stun.l.google.com:19302'],
          ],
        ],
        more: [
          [
            s('ipMode'),
            'pick',
            ['IP 版本', 'IP version'],
            '',
            null,
            [
              ['', ['双栈', 'Dual stack']],
              ['v4', ['仅 IPv4', 'IPv4 only']],
              ['v6', ['仅 IPv6', 'IPv6 only']],
            ],
          ],
          [s('portMapping.enabled'), 'sw', ['端口映射', 'Port mapping'], false],
          [
            s('portMapping.timeout'),
            'num.sec',
            ['端口映射超时', 'Port mapping timeout'],
            10,
            null,
            null,
            on('portMapping.enabled'),
          ],
          [
            s('portMapping.lifetime'),
            'num.sec',
            ['端口映射有效期', 'Port mapping lifetime'],
            600,
            null,
            null,
            on('portMapping.enabled'),
          ],
          [
            s('tlsConfig.serverName'),
            'text',
            ['会合服务器 SNI', 'Rendezvous server SNI'],
            '',
            null,
            AUTO,
          ],
          [
            s('tlsConfig.alpn'),
            'many',
            ['会合服务器 ALPN', 'Rendezvous server ALPN'],
            [],
            null,
            ALPN,
            null,
            AUTO,
          ],
          [
            s('tlsConfig.pinnedPeerCertSha256'),
            'text',
            ['证书指纹（SHA-256）', 'Pinned certificates (SHA-256)'],
            '',
            null,
            ['未设置', 'Not set'],
          ],
          [
            s('tlsConfig.verifyPeerCertByName'),
            'text',
            ['证书验证名称', 'Certificate name to verify'],
            '',
            null,
            ['与 SNI 相同', 'Same as the SNI'],
          ],
        ],
      };
    case 'noise':
      return {
        first: [
          [
            s('reset'),
            'text',
            ['重发间隔', 'Repeat interval'],
            '',
            ['秒，支持范围', 'Seconds, or a range'],
            ['仅发送一次', 'Sent once'],
          ],
        ],
        more: [
          [
            s('script'),
            'text',
            ['Lua 脚本', 'Lua script'],
            '',
            [
              'Xray 资源目录中的文件名，设置后忽略上方的数据段',
              'A file in the Xray asset directory. Overrides the items above.',
            ],
            ['未设置', 'Not set'],
          ],
        ],
      };
    case 'udphop':
      return {
        first: [
          [
            'hops',
            'many',
            ['跳跃方式', 'Hopping mode'],
            [],
            null,
            [
              ['intervalRemote', ['定时更换远端端口', 'Change the remote port periodically']],
              ['perConnRemote', ['每个连接更换远端端口', 'Change the remote port per connection']],
              ['intervalLocal', ['定时更换本地端口', 'Change the local port periodically']],
            ],
            null,
            MUST,
          ],
          [s('interval'), 'text', ['跳跃间隔（秒）', 'Hop interval (s)'], '5-10'],
          [
            s('remotePorts'),
            'text',
            ['端口范围', 'Port range'],
            '',
            null,
            ['20000-50000', '20000-50000'],
          ],
          [s('remoteIPs'), 'text', ['备选 IP', 'Additional IPs'], '', null, NONE],
        ],
      };
    case 'turn':
      return {
        first: [],
        more: [
          [s('timeout'), 'num.ms', ['超时时间', 'Timeout'], '', null, ['5000', '5000']],
          [
            s('lifetime'),
            'num.sec',
            ['分配续期间隔', 'Allocation refresh interval'],
            '',
            null,
            ['600', '600'],
          ],
          [s('idle'), 'num.sec', ['空闲超时', 'Idle timeout'], '', null, ['300', '300']],
          [s('noChannelBind'), 'sw', ['禁用信道绑定', 'Disable channel binding'], false],
        ],
      };
    default:
      return { first: [['settings', 'long', ['设置（JSON）', 'Settings (JSON)'], '']] };
  }
}

const SHAPES: Record<string, Shapes> = {
  fragment: { [s('lengths')]: words(), [s('delays')]: words() },
  sudoku: {
    [s('customTables')]: words(),
    [s('ascii')]: {
      read: (v) => (/ascii$/i.test(String(v)) ? 'prefer_ascii' : ''),
      write: (v) => v,
    },
  },
  filter: { [s('allowedSourceIPs')]: words(), [s('blockedSourceIPs')]: words() },
  xicmp: { [s('ips')]: words() },
  'header-custom': {
    [s('mode')]: { read: (v) => (v === 'prefix' ? '' : v), write: (v) => v || undefined },
  },
  xmc: {
    [s('yggdrasil')]: {
      read: Boolean,
      write: (v) => (v ? { api: '' } : undefined),
    },
  },
  realm: {
    [s('stunServers')]: words(),
    [s('ipMode')]: { read: (v) => (v === 'dual' ? '' : v), write: (v) => v || undefined },
  },
  udphop: {
    [s('remoteIPs')]: words(),
    hops: {
      at: s('mode'),
      read: (v) => String(v).split(',').filter(Boolean),
      write: (v) => ((v as string[] | undefined) ?? []).join(','),
    },
  },
  salamander: {
    mode: {
      at: s('packetSize'),
      read: (v) => (v === undefined ? 'salamander' : 'gecko'),
      write: (v) => (v === 'gecko' ? '512-1200' : undefined),
    },
  },
  noise: {
    [s('script')]: { read: (v) => v, write: (v) => v || undefined },
    [s('reset')]: { read: (v) => (v === 0 ? '' : v), write: (v) => v || 0 },
  },
  unknown: { settings: jsonText() },
};
const XMC: Record<string, Fusion> = {
  padding: {
    of: [s('noPadding'), s('paddings')],
    read: (none: unknown, own: unknown) => (none ? 'off' : own ? 'custom' : 'preset'),
    write: (how: string) => ({
      [s('noPadding')]: how === 'off' ? true : undefined,
      [s('paddings')]: how === 'custom' ? [{ direction: 'c2s', length: '44' }] : undefined,
    }),
  },
};
const LEFTOVER = ['settings.tlsConfig'];

const maskSheet =
  (kind: 'tcp' | 'udp', chosen?: (type: string) => void) =>
  (sheet: Sheet): Sheet => {
    const type = String(sheet.get('type') ?? '');
    const base = dressed(sheet, {
      shapes: SHAPES[type] ?? (MASKS[type] ? {} : SHAPES.unknown),
      fusions: type === 'xmc' ? XMC : undefined,
    });
    return {
      ...base,
      put(key, value) {
        if (key === 'type') {
          const next = String(value);
          sheet.putAll('type', { type: next, settings: newMaskSettings(kind, next) });
          chosen?.(next);
          return;
        }
        // An optional block that ends up empty is left out, not sent as an empty one.
        const block = LEFTOVER.find((k) => key.startsWith(`${k}.`));
        const gone = value === '' || (Array.isArray(value) && !value.length);
        if (block && gone) {
          const { [key.slice(block.length + 1)]: _gone, ...left } = (sheet.get(block) ??
            {}) as Json;
          sheet.put(block, Object.keys(left).length ? left : undefined);
          return;
        }
        base.put(key, value);
      },
    };
  };

function Below({
  mask,
  sheet,
  kind,
  side,
}: { mask: Mask; sheet: Sheet; kind: 'tcp' | 'udp' } & Pick<MaskScope, 'side'>) {
  const settings = mask.settings ?? {};
  switch (mask.type) {
    case 'salamander':
    case 'sudoku':
      return (
        <Acts>
          <Act onPress={() => sheet.put(s('password'), RandomUtil.randomLowerAndNum(16))}>
            {settings.password
              ? L('重新生成密码', 'Generate new password')
              : L('随机生成密码', 'Random password')}
          </Act>
        </Acts>
      );
    case 'header-custom':
      return kind === 'tcp' ? (
        <>
          <Groups
            sheet={sheet}
            at={s('clients')}
            title={L('客户端发送', 'Client sends')}
            add={L('添加分组', 'Add group')}
          />
          <Groups
            sheet={sheet}
            at={s('servers')}
            title={L('服务端响应', 'Server responds')}
            add={L('添加分组', 'Add group')}
          />
          <Groups
            sheet={sheet}
            at={s('errors')}
            title={L('不匹配时的响应', 'Response on mismatch')}
            add={L('添加分组', 'Add group')}
          />
        </>
      ) : (
        <>
          <p className="sub">{L('客户端发送', 'Client sends')}</p>
          <Pieces sheet={sheet} at={s('client')} add={L('添加数据段', 'Add item')} />
          <p className="sub">{L('服务端响应', 'Server responds')}</p>
          <Pieces sheet={sheet} at={s('server')} add={L('添加数据段', 'Add item')} />
        </>
      );
    case 'noise':
      return settings.script ? null : (
        <Pieces sheet={sheet} at={s('noise')} noise waits add={L('添加噪声', 'Add noise')} />
      );
    case 'xmc':
      return <Players sheet={sheet} settings={settings} side={side} />;
    case 'xdns':
      return <Domains sheet={sheet} client={side === 'client'} />;
    case 'turn':
      return (
        <Several<Json>
          sheet={sheet}
          at={s('servers')}
          rows={() => [
            [
              'server',
              'text',
              ['地址', 'Address'],
              '',
              null,
              ['turn.example.com:3478', 'turn.example.com:3478'],
            ],
            ['username', 'text', ['用户名', 'Username'], '', null, MUST],
            ['password', 'text', ['密码', 'Password'], '', null, MUST],
          ]}
          name={(one) => String(one.server ?? '')}
          make={newRelay}
          add={L('添加 TURN 服务器', 'Add TURN server')}
        />
      );
    default:
      return null;
  }
}

function Players({
  sheet,
  settings,
  side,
}: {
  sheet: Sheet;
  settings: Json;
  side: MaskScope['side'];
}) {
  return (
    <>
      {settings.yggdrasil ? (
        side === 'server' && (
          <Several<Json>
            sheet={sheet}
            at={s('yggdrasil.allow')}
            rows={() => [
              ['name', 'text', ['玩家名称', 'Player name'], '', null, MUST],
              ['uuid', 'text', ['UUID', 'UUID'], '', null, MUST],
            ]}
            name={(p) => String(p.name ?? '')}
            make={() => ({ uuid: '', name: '' })}
            add={L('添加允许的玩家', 'Add allowed player')}
            empty={<Note>{L('允许所有已登录的玩家', 'All signed-in players are allowed')}</Note>}
          />
        )
      ) : (
        <>
          <Several<Json>
            sheet={sheet}
            at={s('profiles')}
            rows={() => [
              ['username', 'text', ['玩家名称', 'Player name'], '', null, MUST],
              ['uuid', 'text', ['UUID', 'UUID'], '', null, MUST],
              [
                'texturesValue',
                'long',
                ['皮肤数据', 'Textures'],
                '',
                [
                  '从 Mojang 会话接口获取，需与签名匹配',
                  'From Mojang’s session server. Must match the signature.',
                ],
                MUST,
              ],
              ['texturesSignature', 'long', ['皮肤签名', 'Textures signature'], '', null, MUST],
            ]}
            name={(p) => String(p.username ?? '')}
            make={newProfile}
            add={L('添加玩家', 'Add player')}
          />
          <Acts>
            <Act onPress={() => sheet.put(s('password'), RandomUtil.randomLowerAndNum(16))}>
              {L('重新生成密码', 'Generate new password')}
            </Act>
          </Acts>
        </>
      )}
      {Array.isArray(settings.paddings) && (
        <Several<Json>
          sheet={sheet}
          at={s('paddings')}
          rows={() => [
            [
              'direction',
              'pick',
              ['发送方', 'Sender'],
              'c2s',
              null,
              [
                ['c2s', ['客户端', 'Client']],
                ['s2c', ['服务端', 'Server']],
              ],
            ],
            [
              'length',
              'text',
              ['长度（字节）', 'Length (bytes)'],
              '',
              ['数值或范围', 'A number or a range'],
              MUST,
            ],
            ['delay', 'text', ['发送前延迟', 'Delay before'], '', MS, ['无', 'None']],
          ]}
          name={(p) =>
            p.direction === 's2c'
              ? L(
                  `服务端发送 ${String(p.length)}${NB}字节`,
                  `Server sends ${String(p.length)} bytes`,
                )
              : L(
                  `客户端发送 ${String(p.length)}${NB}字节`,
                  `Client sends ${String(p.length)} bytes`,
                )
          }
          order
          make={() => ({ direction: 'c2s', length: '44' })}
          add={L('添加填充', 'Add padding')}
        />
      )}
    </>
  );
}

const RECORDS: Option[] = [
  [16, ['TXT', 'TXT']],
  [1, ['A', 'A']],
  [28, ['AAAA', 'AAAA']],
  [5, ['CNAME', 'CNAME']],
];
function Domains({ sheet, client }: { sheet: Sheet; client: boolean }) {
  return (
    <>
      <Several<Json>
        sheet={sheet}
        at={s('domains')}
        dress={(own) => shaped(own, { names: words() })}
        rows={() => [
          ['names', 'text', ['域名', 'Domains'], '', null, ['t.example.com', 't.example.com']],
          ['types', 'many', ['记录类型', 'Record types'], [], null, RECORDS, null, AUTO],
          [
            'edns0',
            'num.byte',
            ['最大响应大小', 'Max response size'],
            '',
            ['范围：512 到 4096', '512 to 4096'],
            USUAL,
          ],
        ]}
        rest={() => [
          [
            'lenLimit',
            'num',
            ['最大域名长度', 'Max name length'],
            '',
            ['最大 255', 'Max 255'],
            USUAL,
          ],
          [
            'labelLimit',
            'num',
            ['最大标签长度', 'Max label length'],
            '',
            ['最大 63', 'Max 63'],
            USUAL,
          ],
          [
            'alphabet',
            'text',
            ['编码字符集（32 个字符）', 'Encoding alphabet (32 characters)'],
            '',
            ['小写字母和数字，不能重复', 'Lowercase letters and digits, no repeats'],
            USUAL,
          ],
        ]}
        name={(d) => list((d.names as string[] | undefined) ?? [])}
        make={() => ({ names: [], edns0: XDNS_LEGACY_EDNS0 })}
        add={L('添加域名', 'Add domain')}
      />
      {client && (
        <Several<Json>
          sheet={sheet}
          at={s('resolvers')}
          dress={(own) =>
            shaped(own, { addrs: words(), tlsConfig: jsonText(), quicConfig: jsonText() })
          }
          rows={() => [
            [
              'addrs',
              'text',
              ['地址', 'Addresses'],
              '',
              null,
              ['udp://1.1.1.1:53', 'udp://1.1.1.1:53'],
            ],
          ]}
          rest={() => [
            ['worker', 'num', ['并发查询数', 'Concurrent queries'], '', null, ['32', '32']],
            ['tlsConfig', 'long', ['TLS（JSON）', 'TLS (JSON)'], ''],
            ['quicConfig', 'long', ['QUIC（JSON）', 'QUIC (JSON)'], ''],
          ]}
          name={(r) => list((r.addrs as string[] | undefined) ?? [])}
          make={() => ({ addrs: [] })}
          add={L('添加 DNS 服务器', 'Add DNS server')}
        />
      )}
    </>
  );
}

/* ── The whole list ───────────────────────────────── */
function noteOf({ type, settings = {} }: Mask): string {
  switch (type) {
    case 'fragment':
      return settings.packets === 'tlshello'
        ? L('TLS 握手包分片', 'Fragment the TLS hello')
        : L(
            `第 ${String(settings.packets)}${NB}个包分片`,
            `Fragment packets ${String(settings.packets)}`,
          );
    case 'filter':
      return list((settings.allowedSourceIPs as string[] | undefined) ?? []);
    case 'xdns':
      return list(
        ((settings.domains as { names?: string[] }[] | undefined) ?? []).flatMap(
          (d) => d.names ?? [],
        ),
      );
    case 'realm':
      return String(settings.url ?? '').replace(/^realm:\/\/[^@]*@/, '');
    case 'udphop':
      return String(settings.remotePorts ?? '');
    case 'turn':
      return list(
        ((settings.servers as { server?: string }[] | undefined) ?? [])
          .map((x) => x.server ?? '')
          .filter(Boolean),
      );
    default:
      return '';
  }
}

const PRESETS: [id: string, name: Pair][] = [
  ['tlshello-0-len', ['TLS 握手分片，首段为空', 'Fragment the TLS hello, first piece empty']],
  [
    'tlshello-6-98',
    [`TLS 握手分片，首段 6${NB}字节`, 'Fragment the TLS hello, first piece 6 bytes'],
  ],
];

/** `sheet` stands where `finalmask` is, so `tcp` and `udp` are its two lists. */
export function Masks({
  sheet,
  scope,
  onType,
}: {
  sheet: Sheet;
  scope: MaskScope;
  onType?: (type: string) => void;
}) {
  const can = masksFor(scope);
  const kinds = (['tcp', 'udp'] as const).filter(
    (kind) => can[kind].length > 0 || ((sheet.get(kind) as Mask[] | undefined) ?? []).length > 0,
  );
  return kinds.map((kind) => {
    const types = can[kind];
    const first = kind === 'tcp' ? 'fragment' : can.firstUdp;
    const items = (sheet.get(kind) as Mask[] | undefined) ?? [];
    const presets = scope.side === 'client' && kind === 'tcp' ? PRESETS : [];
    const opens = `${sheet.id}/${kind}/presets`;
    return (
      <div key={kind}>
        {kinds.length > 1 && (
          <p className="sub">{kind === 'tcp' ? L('TCP', 'TCP') : L('UDP', 'UDP')}</p>
        )}
        <Several<Mask>
          sheet={sheet}
          at={kind}
          dress={maskSheet(kind, onType)}
          rows={(mask) => [
            [
              'type',
              'pick',
              ['伪装类型', 'Mask type'],
              first,
              null,
              [...new Set([...types, mask.type])].map((t) => [t, MASKS[t] ?? [t, t]]),
            ],
            ...rowsOf(mask, kind).first,
          ]}
          rest={(mask) => rowsOf(mask, kind).more ?? []}
          name={(mask) => maskName(mask.type)}
          note={noteOf}
          below={(mask, i) => (
            <Below
              mask={mask}
              sheet={inside(sheet, `${kind}.${i}`)}
              kind={kind}
              side={scope.side}
            />
          )}
          order
          make={() => ({ type: first, settings: newMaskSettings(kind, first) })}
          add={items.length ? L('添加伪装层', 'Add layer') : L('添加伪装层', 'Add layer')}
          also={presets.length > 0 && <Act opens={opens}>{L('使用预设', 'Use a preset')}</Act>}
        />
        {presets.length > 0 && (
          <Slot
            of={opens}
            choices={presets.map(([id, name]) => ({
              label: T(name),
              run: () => sheet.put(kind, structuredClone(TCP_MASK_PRESETS[id])),
            }))}
          />
        )}
      </div>
    );
  });
}
