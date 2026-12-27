import { withHostPort } from '@/lib/hosts/host-port';
import { resolveShareHost } from '@/lib/xray/inbound-link';
import type { Inbound } from '@/schemas/api/inbound';
import { supportsTcpTlsCertProbe } from '@/lib/xray/protocol-capabilities';

import { act } from '../../api';
import { certTarget, mergePins, pinsOnline } from '../../data/entry/keys';
import { securityOf } from '../../data/entry/model';
import type { Address } from '../../data/entry/model';
import { nodeName, useNodes } from '../../data/nodes';
import { useSubscribing } from '../../data/people';
import { Folds, Form, Several } from '../../ui/form';
import type { Option, Rows } from '../../ui/form';
import { join, L, NB } from '../../ui/lang';
import type { Pair } from '../../ui/lang';
import { words, written } from '../../ui/lens';
import type { Shapes } from '../../ui/lens';
import { Act, Acts, Does, Note, Spec } from '../../ui/parts';
import { getIn } from '../../ui/path';
import { inside } from '../../ui/sheet';
import type { Sheet } from '../../ui/sheet';
import { view } from '../../ui/view';
import { dressed, partOf } from './block';
import { Masks } from './masks';
import { ALPN, ANY, dialing, NONE, PRINTS } from './rows';
import { bare } from './scene';
import type { Scene } from './scene';
import { SocketOptions } from './wire';

const LIKE: Pair = ['与入站相同', 'Same as the inbound'];
const FORMATS: Option[] = [
  ['raw', ['普通订阅', 'Plain']],
  ['json', ['JSON', 'JSON']],
  ['clash', ['Clash', 'Clash']],
];
const IPS: Option[] = [
  ['', ['双栈', 'Dual stack']],
  ['ipv4', ['仅 IPv4', 'IPv4 only']],
  ['ipv6', ['仅 IPv6', 'IPv6 only']],
  ['ipv4-prefer', ['优先 IPv4', 'Prefer IPv4']],
  ['ipv6-prefer', ['优先 IPv6', 'Prefer IPv6']],
];
const FIRST: Rows = [
  [
    'hosts',
    'text',
    ['地址', 'Address'],
    '',
    [
      '域名、IP 或网段，每个地址在订阅中生成一条线路',
      'A domain, an IP or a range. Each one becomes a link in the subscription.',
    ],
    LIKE,
  ],
  ['port', 'num', ['端口', 'Port'], '', null, LIKE],
  [
    'remark',
    'text',
    ['名称', 'Name'],
    '',
    ['对应名称模板中的 {{HOST}}', 'Used for {{HOST}} in the name template'],
    ['使用地址', 'Same as the address'],
  ],
  [
    'security',
    'pick',
    ['加密', 'Encryption'],
    'same',
    null,
    [
      ['same', LIKE],
      ['tls', ['TLS', 'TLS']],
      ['reality', ['REALITY', 'REALITY']],
      ['none', ['不加密', 'None']],
    ],
  ],
  [
    'snis',
    'text',
    ['SNI', 'SNI'],
    '',
    ['多个用逗号分隔，每次随机选择一个', 'Separate several with commas. One is picked at random.'],
    LIKE,
    ['security', (v) => v !== 'none'],
  ],
  ['on', 'sw', ['启用', 'On'], true],
];
const named = ['security', (v: string) => v !== 'none'] as const;
const tls = ['security', (v: string) => v === 'same' || v === 'tls'] as const;
const rest = (nodes: Option[]): Rows => [
  ['hostHeader', 'text', ['Host', 'Host'], '', null, LIKE],
  ['path', 'text', ['路径', 'Path'], '', null, LIKE],
  ['serverDescription', 'text', ['说明', 'Description'], ''],
  ['isHidden', 'sw', ['从订阅中隐藏', 'Hide from subscriptions'], false],
  [
    'excludeFromSubTypes',
    'many',
    ['从以下格式中隐藏', 'Hide from these formats'],
    [],
    null,
    FORMATS,
    null,
    ['无', 'None'],
  ],
  [
    'sniSharedRandom',
    'sw',
    ['同一订阅使用相同的随机 SNI', 'Same random SNI across a subscription'],
    false,
    null,
    null,
    ['snis', (v: string) => v.includes(',')],
  ],
  [
    'overrideSniFromAddress',
    'sw',
    ['使用地址作为 SNI', 'Use the address as SNI'],
    false,
    null,
    null,
    named,
  ],
  ['keepSniBlank', 'sw', ['SNI 留空', 'Leave the SNI empty'], false, null, null, named],
  ['alpn', 'many', ['ALPN', 'ALPN'], [], null, ALPN, tls, LIKE],
  [
    'fingerprint',
    'pick',
    ['浏览器指纹（uTLS）', 'Browser fingerprint (uTLS)'],
    '',
    null,
    [['', LIKE], ...PRINTS, ['unsafe', ['无（unsafe）', 'None (unsafe)']]],
    named,
  ],
  [
    'cipherSuites',
    'text',
    ['密码套件', 'Cipher suites'],
    '',
    null,
    LIKE,
    [tls, ['fingerprint', (v: string) => !v || v === 'unsafe']],
  ],
  [
    'pinnedPeerCertSha256',
    'text',
    ['证书指纹（SHA-256）', 'Pinned certificates (SHA-256)'],
    '',
    null,
    ANY,
    tls,
  ],
  [
    'verifyPeerCertByName',
    'text',
    ['证书验证名称', 'Certificate name to verify'],
    '',
    null,
    ['与 SNI 相同', 'Same as the SNI'],
    tls,
  ],
  [
    'allowInsecure',
    'sw',
    ['跳过证书验证', 'Skip certificate verification'],
    false,
    ['仅部分客户端支持，Xray 已移除此选项', 'Supported by some clients only. Xray has removed it.'],
    null,
    tls,
  ],
  ['echConfigList', 'text', ['ECH 配置', 'ECH config'], '', null, LIKE, tls],
  ['shuffleHost', 'sw', ['随机 Host 大小写', 'Randomize Host case'], false],
  [
    'randomCount',
    'num.each',
    ['随机选取的 IP 数量', 'Random IPs from the range'],
    1,
    null,
    null,
    ['hosts', (v: string) => v.includes('/')],
  ],
  [
    'vlessRoute',
    'text',
    ['VLESS 路由', 'VLESS route'],
    '',
    [
      '0 到 65535，写入 UUID，可在路由规则中匹配',
      '0 to 65535, written into the UUID for routing rules to match',
    ],
  ],
  [
    'tags',
    'text',
    ['标签', 'Tags'],
    '',
    ['仅限大写字母、数字、_ 和 :', 'Uppercase letters, digits, _ and : only'],
    NONE,
  ],
  nodes.length > 1 && [
    'nodeGuids',
    'many',
    ['所属服务器', 'Servers'],
    [],
    ['仅作标记', 'For reference only'],
    nodes,
    null,
    ['未设置', 'Not set'],
  ],
  ['mihomoIpVersion', 'pick', ['Mihomo IP 版本', 'Mihomo IP version'], '', null, IPS],
  ['mihomoX25519', 'sw', ['Mihomo 仅使用 X25519', 'X25519 only in Mihomo'], false],
];
const SHAPES: Shapes = {
  snis: words(),
  tags: words(),
  pinnedPeerCertSha256: words(),
  on: { at: 'isDisabled', read: (v) => !v, write: (v) => v === false },
  mihomoIpVersion: { read: (v) => (v === 'dual' ? '' : v), write: (v) => v ?? '' },
};

const MUX = { enabled: true, concurrency: 8, xudpConcurrency: 16, xudpProxyUDP443: 'reject' };
function Mux({ sheet }: { sheet: Sheet }) {
  const own = written(sheet, 'muxParams');
  return (
    <Form
      sheet={{
        ...own,
        put: (key, value) =>
          key === 'enabled' ? own.put('', value ? MUX : {}) : own.put(key, value),
      }}
      rows={[
        ['enabled', 'sw', ['多路复用（Mux）', 'Multiplexing (Mux)'], false],
        ['concurrency', 'num.each', ['并发数', 'Concurrency'], 8, null, null, 'enabled'],
        [
          'xudpConcurrency',
          'num.each',
          ['XUDP 并发数', 'XUDP concurrency'],
          16,
          null,
          null,
          'enabled',
        ],
        [
          'xudpProxyUDP443',
          'pick',
          ['UDP 443（QUIC）', 'UDP 443 (QUIC)'],
          'reject',
          null,
          [
            ['reject', ['拒绝，使浏览器回退到 TCP', 'Reject, so browsers fall back to TCP']],
            ['allow', ['允许', 'Allow']],
            ['skip', ['跳过 Mux', 'Skip Mux']],
          ],
          'enabled',
        ],
      ]}
    />
  );
}

export function PublicAddresses({ sheet, id }: Scene) {
  const { v } = sheet.now;
  const { nodes, all } = useNodes();
  const { publicHost } = useSubscribing();
  const labels = nodes
    .filter((n) => n.guid)
    .map((n): Option => [n.guid as string, [nodeName(n), nodeName(n)]]);
  const network = v.streamSettings?.network;
  const node = all.find((n) => n.id === v.nodeId);
  const own = resolveShareHost(v as unknown as Inbound, node?.address ?? '', publicHost);
  const security = (h: Address) =>
    h.security && h.security !== 'same' ? h.security : securityOf(v);
  const probe = (h: Address) => {
    const alpn = h.alpn?.length
      ? h.alpn
      : ((getIn(v, 'streamSettings.tlsSettings.alpn') as string[] | undefined) ?? []);
    if (h.inboundIds.length > 1 || security(h) !== 'tls') return null;
    if (!supportsTcpTlsCertProbe(v.protocol, network, alpn)) return null;
    return certTarget(h, own, v.port);
  };
  return (
    <Spec title={L('对外地址', 'Public addresses')}>
      <Several<Address>
        sheet={bare(sheet)}
        at="hosts"
        dress={(item) =>
          dressed(item, {
            shapes: SHAPES,
            fusions: {
              // The port is written into every address as well, so both change together.
              hosts: {
                of: ['hosts'],
                read: (list: unknown) =>
                  ((list as string[] | undefined) ?? []).filter(Boolean).join(', '),
                write: (text: string, get) => ({
                  hosts: withHostPort(
                    text.split(/[\s,，、]+/).filter(Boolean),
                    Number(get('port')) || 0,
                  ),
                }),
              },
              port: {
                of: ['port'],
                read: (port: unknown) => port,
                write: (port: number | undefined, get) => ({
                  port: port ?? 0,
                  hosts: withHostPort((get('hosts') as string[] | undefined) ?? [], port ?? 0),
                }),
              },
            },
          })
        }
        rows={() => FIRST}
        rest={() => rest(labels)}
        name={(h) =>
          h.remark ||
          h.hosts.filter(Boolean).join(', ') ||
          own ||
          L('入站地址', 'The inbound’s address')
        }
        note={(h) =>
          join(
            h.remark && h.hosts.filter(Boolean).join(', '),
            L(`端口 ${h.port || v.port}`, `Port ${h.port || v.port}`),
            h.isDisabled
              ? L('已停用', 'disabled')
              : h.isHidden && L('已从订阅中隐藏', 'hidden from subscriptions'),
          )
        }
        below={(h, i) => {
          const item = inside(bare(sheet), `hosts.${i}`);
          const at = probe(h);
          return (
            <>
              {at && <Pins sheet={item} at={at} />}
              {h.inboundIds.filter((x) => x !== id).length > 0 && (
                <Note>
                  {L(
                    `另有 ${h.inboundIds.length - 1}${NB}个入站使用该地址，将同步修改`,
                    `${h.inboundIds.length - 1} other inbounds use this address and change with it`,
                  )}
                </Note>
              )}
              <p className="sub">{L('客户端选项', 'Client options')}</p>
              <Mux sheet={item} />
              <Dialing sheet={item} />
              <p className="sub">{L('伪装（FinalMask）', 'Masks (FinalMask)')}</p>
              <Masks
                sheet={written(item, 'finalMask')}
                scope={{
                  protocol: v.protocol,
                  network: network ?? '',
                  side: 'client',
                  every: true,
                }}
              />
            </>
          );
        }}
        order
        make={() => ({
          groupId: '',
          inboundIds: id ? [id] : [],
          hosts: [],
          port: 0,
          security: 'same',
        })}
        add={L('添加地址', 'Add address')}
        empty={
          <Note>
            {L(
              '未添加时使用服务器地址。使用 CDN 或中转时，请在此添加其地址。',
              'Without one, the server’s address is used. Add the address of a CDN or relay here.',
            )}
          </Note>
        }
      />
    </Spec>
  );
}

function Dialing({ sheet }: { sheet: Sheet }) {
  // These rows are written for a whole stream, where the block is called `sockopt`.
  const text = written(sheet, 'sockoptParams');
  const strip = (key: string) => key.replace(/^sockopt\.?/, '');
  const stream: Sheet = {
    ...text,
    get: (key) => text.get(strip(key)),
    was: (key) => text.was(strip(key)),
    put: (key, value) => text.put(strip(key), value),
    putAll: (key, values) =>
      text.putAll(
        strip(key),
        Object.fromEntries(Object.entries(values).map(([k, value]) => [strip(k), value])),
      ),
    problem: (key) => text.problem(strip(key)),
  };
  const own = partOf(stream as Sheet<never>, dialing);
  const more = dialing.more ?? [];
  return (
    <>
      <Folds sheet={own} rows={more} all={more} />
      <SocketOptions sheet={text} />
    </>
  );
}

function Pins({ sheet, at }: { sheet: Sheet; at: { server: string; sni: string } }) {
  const inner = view.use((now) => now.open === `${sheet.id}/inside`);
  const read = (allow = false) =>
    act('pins', async () => {
      const found = await pinsOnline(at.server, at.sni, allow);
      if ('inside' in found) {
        view.set({ open: `${sheet.id}/inside` });
        return;
      }
      view.set({ open: '' });
      const had = (sheet.get('pinnedPeerCertSha256') as string[] | undefined) ?? [];
      sheet.put('pinnedPeerCertSha256', mergePins(had, found.pins));
    });
  return inner ? (
    <Does
      name={L(`${at.server} 是内网地址`, `${at.server} is a private address`)}
      note={L('请确认该地址可信后再连接', 'Connect only if you trust this address')}
    >
      <Act onPress={() => void read(true)}>{L('继续连接', 'Connect anyway')}</Act>
    </Does>
  ) : (
    <Acts>
      <Act onPress={() => void read()}>
        {L(`从 ${at.server} 获取证书指纹`, `Fetch the certificate fingerprint from ${at.server}`)}
      </Act>
    </Acts>
  );
}
