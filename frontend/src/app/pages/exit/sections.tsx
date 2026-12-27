import { useState } from 'react';

import { supportsTcpTlsCertProbe } from '@/lib/xray/protocol-capabilities';
import { masksFor } from '@/lib/xray/mask-settings';
import { Wireguard } from '@/utils';

import { act } from '../../api';
import { mergePins, pinsOnline } from '../../data/entry/keys';
import { SECURITIES } from '../../data/entry/model';
import type { Stream } from '../../data/entry/model';
import {
  carryOut,
  encryptOut,
  networksOut,
  securitiesOut,
  securityOut,
  viaOf,
} from '../../data/exit/model';
import type { ExitDoc } from '../../data/exit/model';
import { exitName, outName, protocolOf } from '../../data/exits';
import type { Exit, Net } from '../../data/exits';
import { NETWORKS } from '../../data/protocols';
import { Chips } from '../../ui/choose';
import { Form, Several } from '../../ui/form';
import type { Option, Rows } from '../../ui/form';
import { join, L, NB, T, zh } from '../../ui/lang';
import { fused, lines, shaped, words } from '../../ui/lens';
import type { Fusion, Shapes } from '../../ui/lens';
import { Act, Acts, Does, Note, Spec } from '../../ui/parts';
import { getIn, setIn } from '../../ui/path';
import type { Json } from '../../ui/path';
import { inside } from '../../ui/sheet';
import type { Sheet } from '../../ui/sheet';
import { tell } from '../../ui/view';
import { Block } from '../entry/block';
import { Masks } from '../entry/masks';
import { PublicKey, publicOf } from '../entry/protocol';
import { quic, xdrive } from '../entry/rows';
import { loose } from '../entry/scene';
import { Downlink } from '../entry/transport';
import { SocketOptions } from '../entry/wire';
import {
  DEALS,
  ECH_LOOKUP,
  finalRows,
  LOOKUP,
  networkPart,
  NOISE,
  NOISES,
  peerRows,
  protocolPart,
  RACE,
  REALITY_OUT,
  sniffAt,
  socketOut,
  strategies,
  tlsOut,
  together,
  TRUSTED,
  viaRow,
} from './rows';

const STREAM = 'v.streamSettings';
const TLS = `${STREAM}.tlsSettings`;

/** What every section of an exit's page is given. */
export interface Scene {
  sheet: Sheet<ExitDoc>;
  net: Net;
  /** Missing while the exit is still being made. */
  x?: Exit;
  /** Filled in by the provider, so none of the protocol's own rows are needed up front. */
  given?: boolean;
}
const settings = (sheet: Sheet<ExitDoc>) => inside(loose(sheet), 'v.settings') as unknown as Sheet;
const text = (value: unknown) => String(value ?? '');

/* ── What the protocol itself asks for ────────────── */
function Keys({ sheet }: Scene) {
  const at = 'v.settings.secretKey';
  return (
    <>
      <PublicKey value={publicOf(sheet.now.v.settings.secretKey)} />
      <Acts>
        <Act onPress={() => sheet.put(at, Wireguard.generateKeypair().privateKey)}>
          {L('重新生成密钥', 'Generate new keys')}
        </Act>
      </Acts>
    </>
  );
}

interface Peer {
  endpoint?: string;
  allowedIPs?: string[];
}
const PEER: Shapes = {
  allowedIPs: words(),
  keepAlive: { read: (v) => v || '', write: (v) => Number(v) || 0 },
};
const KEYED = ['wireguard', 'amneziawg'];
function PeerList({ sheet }: Scene) {
  const { protocol } = sheet.now.v;
  const secret = protocol === 'wireguard' ? 'psk' : 'presharedKey';
  const none = sheet.problem('v.settings.peers');
  return (
    <>
      <Several<Peer>
        sheet={settings(sheet)}
        at="peers"
        dress={(own) => shaped(own, PEER)}
        rows={() => peerRows(secret)}
        name={(p) => text(p.endpoint)}
        note={(p) => (p.allowedIPs ?? []).join(', ')}
        make={() => ({
          publicKey: '',
          [secret]: '',
          allowedIPs: ['0.0.0.0/0', '::/0'],
          endpoint: '',
          keepAlive: 0,
        })}
        add={L('添加对端', 'Add peer')}
      />
      {none && <Note bad>{none}</Note>}
    </>
  );
}
const Peers = (scene: Scene) =>
  KEYED.includes(scene.sheet.now.v.protocol) && !scene.given ? (
    <Spec title={L('对端', 'Peers')}>
      <PeerList {...scene} />
    </Spec>
  ) : null;

interface Noise {
  type: string;
  packet: string;
  delay: string;
}
interface Final {
  action: string;
  ip?: string[];
  port?: string;
  network?: string;
  replyType?: string;
}
const nameIn = (options: readonly Option[], value: unknown) => {
  const hit = options.find(([v]) => v === value);
  return hit ? T(hit[1]) : text(value);
};
/** Straight from this server: how it leaves, and what is still checked on the way out. */
function Direct({ sheet }: Scene) {
  const own = loose(sheet);
  const part = protocolPart(sheet.now.v);
  return (
    <>
      <Spec title={L('连接选项', 'Connection options')}>
        <Block sheet={own} part={part}>
          <Block sheet={own} part={RACE} />
        </Block>
      </Spec>
      <Spec title={L('噪声（Noises）', 'Noise')}>
        <Several<Noise>
          sheet={settings(sheet)}
          at="noises"
          rows={() => NOISE}
          name={(n) => `${nameIn(NOISES, n.type)}${L('，', ', ')}${n.packet}`}
          note={(n) => L(`延迟 ${n.delay}${NB}ms`, `Delay ${n.delay}${NB}ms`)}
          make={() => ({ type: 'rand', packet: '10-20', delay: '10-16', applyTo: 'ip' })}
          add={L('添加噪声', 'Add noise')}
        />
      </Spec>
      <Spec title={L('最终规则（finalRules）', 'Final rules')}>
        <Several<Final>
          sheet={settings(sheet)}
          at="finalRules"
          dress={(at) => shaped(at, { ip: words() })}
          rows={(f) => finalRows(f.replyType)}
          name={(f) =>
            `${f.action === 'allow' ? L('允许', 'Allow') : L('拦截', 'Block')}${zh() ? '' : ' '}${
              f.ip?.join(', ') || L('任意 IP', 'any IP')
            }`
          }
          note={(f) =>
            join(f.port && L(`端口 ${f.port}`, `Port ${f.port}`), f.network?.toUpperCase())
          }
          make={() => ({ action: 'block', ip: [] })}
          add={L('添加规则', 'Add rule')}
          order
        />
      </Spec>
    </>
  );
}

interface Lookup {
  action: string;
  qType?: string;
  domain?: string[];
}
function Lookups({ sheet }: Scene) {
  if (sheet.now.v.protocol !== 'dns') return null;
  return (
    <Spec title={L('DNS 查询规则', 'DNS query rules')}>
      <Several<Lookup>
        sheet={settings(sheet)}
        at="rules"
        dress={(own) => shaped(own, { domain: lines() })}
        rows={() => LOOKUP}
        name={(r) => r.domain?.filter(Boolean).join(', ') || L('全部域名', 'All domains')}
        note={(r) => join(r.qType, nameIn(DEALS, r.action))}
        make={() => ({ action: 'direct', qType: '', domain: [], rCode: 0 })}
        add={L('添加规则', 'Add rule')}
        order
      />
    </Spec>
  );
}

function Protocol(scene: Scene) {
  const { sheet, given } = scene;
  const { v } = sheet.now;
  const { protocol } = v;
  // Its profile, its state and its sign-in are one thing, shown together elsewhere.
  if (protocol === 'openvpn') return null;
  const own = loose(sheet);
  const part = protocolPart(v);
  if (protocol === 'freedom') return <Direct {...scene} />;
  if (given) {
    // The provider hands all of this out, so none of it is anything the reader has chosen.
    const more = [...part.first, ...(part.more ?? [])];
    const quiet = more.flatMap((r) => (r ? [r[0]] : []));
    return (
      <Spec title={outName(protocol)}>
        <Block
          sheet={own}
          part={{ ...part, first: [], more, quiet }}
          rare={
            KEYED.includes(protocol) ? [{ count: 1, body: <PeerList {...scene} /> }] : undefined
          }
        />
      </Spec>
    );
  }
  return (
    <Spec title={protocol === 'blackhole' ? L('拦截方式', 'Blocking') : outName(protocol)}>
      <Block sheet={own} part={part}>
        {KEYED.includes(protocol) && <Keys {...scene} />}
      </Block>
      {protocol === 'vless' && Boolean(v.settings.reverseTag) && (
        <div className="inset">
          <p className="sub">{L('反向连接流量', 'Reverse traffic')}</p>
          <Block sheet={own} part={sniffAt('v.settings.reverseSniffing')} />
        </div>
      )}
      {protocol === 'loopback' && <Block sheet={own} part={sniffAt('v.settings.sniffing')} />}
    </Spec>
  );
}

/* ── Transport and encryption ─────────────────────── */
function Transport({ sheet }: Scene) {
  const { v } = sheet.now;
  const all = networksOut(v.protocol);
  if (!all.length) return null;
  const network = v.streamSettings?.network ?? 'tcp';
  const pick = (next: string) => {
    if (next === network) return;
    const was = sheet.was(STREAM) as Stream | undefined;
    const quic = 'v.multiplex.xudpProxyUDP443';
    sheet.edit(
      `${STREAM}.network`,
      (doc: ExitDoc) => {
        const moved = setIn(doc, STREAM, carryOut(doc.v, next, was));
        // A storage service has no UDP of its own to leave these to.
        const alone = next === 'xdrive' && getIn(doc, quic) === 'skip';
        return alone ? setIn(moved, quic, 'reject') : moved;
      },
      [STREAM],
    );
  };
  const service = text(getIn(v, 'streamSettings.xdriveSettings.service')) || 'google-drive';
  const part = network === 'xdrive' ? xdrive(service) : networkPart(network);
  const own = loose(sheet);
  const title = L('传输', 'Transport');
  return (
    <Spec title={title}>
      <Chips
        label={title}
        now={network}
        options={all.map((n) => [n, [NETWORKS[n], NETWORKS[n]]])}
        pick={pick}
      />
      {part && (
        <Block key={network} sheet={own} part={part}>
          {network === 'xhttp' && <Downlink sheet={inside(own, `${STREAM}.xhttpSettings`)} />}
        </Block>
      )}
    </Spec>
  );
}

interface Trusted {
  certificateFile?: string;
  certificate?: string[];
}
const FROM: Record<string, Fusion> = {
  from: {
    of: ['certificate', 'certificateFile'],
    read: (inline: unknown) => (inline === undefined ? 'file' : 'text'),
    write: (from: string) =>
      from === 'text'
        ? { certificate: [], certificateFile: undefined }
        : { certificate: undefined, certificateFile: '' },
  },
};
/** Certificates nobody else vouches for, such as those of a company's own CA. */
const Authorities = ({ sheet }: Scene) => (
  <Several<Trusted>
    sheet={inside(loose(sheet), TLS) as unknown as Sheet}
    at="certificates"
    dress={(own) => fused(shaped(own, { certificate: lines() }), FROM, own)}
    rows={() => TRUSTED}
    name={(c) => c.certificateFile || (c.certificate ? L('粘贴的证书', 'Pasted certificate') : '')}
    make={() => ({ usage: 'verify', certificateFile: '' })}
    add={L('添加受信任的 CA 证书', 'Add trusted CA certificate')}
  />
);

/** Reads what the other end shows right now, so that nobody can pass for it later. */
function Fingerprint({ sheet }: Scene) {
  const { v } = sheet.now;
  const [inner, setInner] = useState(false);
  const address = text(v.settings.address).trim();
  const alpn = (getIn(v, 'streamSettings.tlsSettings.alpn') as string[] | undefined) ?? [];
  if (!address || !supportsTcpTlsCertProbe(v.protocol, v.streamSettings?.network, alpn)) {
    return null;
  }
  const at = `${TLS}.pinnedPeerCertSha256`;
  const host = address.includes(':') && !address.startsWith('[') ? `[${address}]` : address;
  const read = (allow = false) =>
    act('pins', async () => {
      const sni = text(getIn(v, 'streamSettings.tlsSettings.serverName')) || address;
      const found = await pinsOnline(`${host}:${text(v.settings.port)}`, sni, allow);
      setInner('inside' in found);
      if ('inside' in found) return;
      const had = text(sheet.get(at)).split(',').filter(Boolean);
      sheet.put(at, mergePins(had, found.pins).join(','));
      tell(L('已获取证书指纹', 'Certificate fingerprint fetched'));
    });
  return inner ? (
    <Does
      name={L('该地址为内网地址', 'This is a private address')}
      note={L('请确认该地址可信后再连接', 'Connect only if you trust this address')}
    >
      <Act onPress={() => void read(true)}>{L('继续连接', 'Connect anyway')}</Act>
    </Does>
  ) : (
    <Acts>
      <Act onPress={() => void read()}>
        {L('从服务器获取证书指纹', 'Fetch the certificate fingerprint from the server')}
      </Act>
    </Acts>
  );
}

function Tls(scene: Scene) {
  const { sheet } = scene;
  const { v } = sheet.now;
  const own = loose(sheet);
  const trusts = ((getIn(v, 'streamSettings.tlsSettings.certificates') ?? []) as Json[]).length > 0;
  const looks =
    text(getIn(v, 'streamSettings.tlsSettings.echConfigList')).includes('://') ||
    getIn(v, 'streamSettings.tlsSettings.echSockopt') !== undefined;
  return (
    <Block
      sheet={own}
      part={tlsOut(['hysteria', 'masque'].includes(v.protocol))}
      rare={[
        { count: 1, on: trusts, body: <Authorities {...scene} /> },
        { count: 0, body: <Fingerprint {...scene} /> },
      ]}
    >
      {looks && (
        <div className="inset">
          <p className="sub">{L('ECH 的 DNS 查询', 'DNS lookup for ECH')}</p>
          <Form sheet={inside(own, `${TLS}.echSockopt`) as unknown as Sheet} rows={ECH_LOOKUP} />
        </div>
      )}
    </Block>
  );
}

function Security(scene: Scene) {
  const { sheet } = scene;
  const { v } = sheet.now;
  const can = securitiesOut(v);
  if (!can.length) return null;
  const title = L('加密', 'Encryption');
  const now = securityOut(v);
  if (can.length === 1 && can[0] === 'none') {
    const net = NETWORKS[v.streamSettings?.network ?? 'tcp'];
    return (
      <Spec title={title}>
        <Note>{L(`${net} 不支持 TLS 和 REALITY`, `${net} doesn’t support TLS or REALITY`)}</Note>
      </Spec>
    );
  }
  const pick = (next: string) => {
    if (next === now) return;
    const was = sheet.was(STREAM) as Stream | undefined;
    sheet.edit(
      `${STREAM}.security`,
      (doc: ExitDoc) => setIn(doc, STREAM, encryptOut(doc.v, next, was)),
      [TLS, `${STREAM}.realitySettings`],
    );
  };
  return (
    <Spec title={title}>
      {can.length > 1 && (
        <Chips label={title} now={now} options={can.map((k) => [k, SECURITIES[k]])} pick={pick} />
      )}
      {now === 'reality' && <Block sheet={loose(sheet)} part={REALITY_OUT} />}
      {now === 'tls' && <Tls {...scene} />}
    </Spec>
  );
}

/* ── The connection underneath ────────────────────── */
/** These run on their own, or never connect to anything. */
const APART = ['openvpn', 'blackhole', 'loopback'];

function Quic({ sheet }: Scene) {
  const { v } = sheet.now;
  const network = v.streamSettings?.network ?? 'tcp';
  const set = getIn(v, 'streamSettings.finalmask.quicParams') !== undefined;
  // XHTTP only runs over QUIC as HTTP/3, which needs TLS.
  const can =
    masksFor({ protocol: v.protocol, network, side: 'client' }).quic &&
    !(network === 'xhttp' && securityOut(v) !== 'tls');
  if (APART.includes(v.protocol) || (!can && !set)) return null;
  return (
    <Spec title="QUIC">
      <Block
        sheet={loose(sheet)}
        part={quic({
          at: `${STREAM}.finalmask.quicParams`,
          hops: network !== 'xdrive',
          hysteria: v.protocol === 'hysteria',
          drive: network === 'xdrive',
          dials: true,
        })}
      />
    </Spec>
  );
}

function Connection({ sheet, net, x }: Scene) {
  const { v } = sheet.now;
  if (APART.includes(v.protocol)) return null;
  const own = loose(sheet);
  const at = `${STREAM}.sockopt`;
  const now = text(getIn(v, 'streamSettings.sockopt.dialerProxy'));
  const others = net.exits.filter(
    (o) =>
      (o.from === 'own' || o.from === 'feed') &&
      o.tag &&
      o.tag !== x?.tag &&
      !['freedom', 'blackhole', 'dns', 'loopback'].includes(protocolOf(o.raw)) &&
      // Two that go through each other never get anywhere.
      (!x?.tag || viaOf(o.raw) !== x.tag),
  );
  const listed = others.map((o): Option => [o.tag, [exitName(o), exitName(o)]]);
  if (now && !others.some((o) => o.tag === now)) {
    listed.push([now, [`${now}（已删除）`, `${now} (deleted)`]]);
  }
  const rows = together(v);
  return (
    <Spec title={L('连接', 'Connection')}>
      <Form sheet={inside(own, at) as unknown as Sheet} rows={viaRow(listed)} />
      {rows.length > 0 && (
        <Form sheet={inside(own, 'v.multiplex') as unknown as Sheet} rows={rows} />
      )}
      <Block
        sheet={own}
        part={socketOut(v.protocol === 'freedom')}
        below
        rare={[
          {
            count: 1,
            on: Boolean(getIn(v, 'streamSettings.sockopt.customSockopt')),
            body: <SocketOptions sheet={inside(own, at) as unknown as Sheet} />,
          },
        ]}
      />
    </Spec>
  );
}

const MASKLESS = [...APART, 'amneziawg', 'dns'];
function Disguise({ sheet }: Scene) {
  const { v } = sheet.now;
  const network = v.streamSettings?.network ?? 'tcp';
  const scope = { protocol: v.protocol, network, side: 'client' as const };
  const can = masksFor(scope);
  if (MASKLESS.includes(v.protocol) || !(can.tcp.length || can.udp.length)) return null;
  return (
    <Spec title={L('伪装（FinalMask）', 'Masks (FinalMask)')}>
      <Masks
        sheet={inside(loose(sheet), `${STREAM}.finalmask`) as unknown as Sheet}
        scope={scope}
        onType={(type) => {
          // Answers from a DNS server are small, so the packets have to fit in them.
          if (type === 'xdns' && network === 'kcp') sheet.put(`${STREAM}.kcpSettings.mtu`, 900);
        }}
      />
    </Spec>
  );
}

/** Everything about reaching the other side. */
export const Reach = (scene: Scene) => (
  <>
    <Protocol {...scene} />
    <Peers {...scene} />
    <Lookups {...scene} />
    <Transport {...scene} />
    <Security {...scene} />
    <Quic {...scene} />
    <Connection {...scene} />
    <Disguise {...scene} />
  </>
);

const AS_IS = { read: (v: unknown) => (v === 'AsIs' ? '' : v), write: (v: unknown) => v ?? '' };
export function Rest({ sheet, making }: Scene & { making?: boolean }) {
  const { protocol } = sheet.now.v;
  const rows: Rows = [
    [
      'tag',
      'text',
      ['名称', 'Name'],
      '',
      ['规则通过名称引用该出站', 'Rules refer to the outbound by its name'],
      making ? ['自动', 'Automatic'] : ['必填', 'Required'],
    ],
    !['blackhole', 'openvpn'].includes(protocol) && [
      'sendThrough',
      'text',
      ['源 IP（sendThrough）', 'Source IP (sendThrough)'],
      '',
      null,
      ['自动', 'Automatic'],
    ],
    !['blackhole', 'openvpn', 'freedom'].includes(protocol) && [
      'targetStrategy',
      'pick',
      ['目标域名解析策略', 'Target domain strategy'],
      '',
      null,
      strategies.map(([value, name]): Option => [value === 'AsIs' ? '' : value, name]),
    ],
  ];
  const own = shaped(inside(loose(sheet), 'v') as unknown as Sheet, { targetStrategy: AS_IS });
  return (
    <Spec title={L('其他', 'More')}>
      <Form sheet={own} rows={rows} />
    </Spec>
  );
}
