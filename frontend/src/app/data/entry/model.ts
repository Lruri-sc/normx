import { createDefaultInboundSettings } from '@/lib/xray/inbound-defaults';
import { rawInboundToFormValues, withoutClients } from '@/lib/xray/inbound-form-adapter';
import type { RawInboundRow } from '@/lib/xray/inbound-form-adapter';
import { composeInboundTag, isAutoInboundTag } from '@/lib/xray/inbound-tag';
import {
  createHysteriaTlsSettingsWithDefaultCert,
  createMasqueTlsSettingsWithDefaultCert,
  createTlsSettingsWithDefaultCert,
} from '@/lib/xray/inbound-tls-defaults';
import { upgradeMasks } from '@/lib/xray/mask-settings';
import { NODE_ELIGIBLE_PROTOCOLS } from '@/lib/xray/node-protocols';
import { canEnableReality, canEnableTls, isProxyInbound } from '@/lib/xray/protocol-capabilities';
import type { HostRecord } from '@/schemas/api/host';
import { SniffingSchema } from '@/schemas/primitives';
import { RealityStreamSettingsSchema } from '@/schemas/protocols/security/reality';
import {
  GrpcStreamSettingsSchema,
  HttpUpgradeStreamSettingsSchema,
  HysteriaStreamSettingsSchema,
  KcpStreamSettingsSchema,
  MASQUE_DEFAULT_PATH,
  TcpStreamSettingsSchema,
  WsStreamSettingsSchema,
  XDriveStreamSettingsSchema,
  XHttpStreamSettingsSchema,
} from '@/schemas/protocols/stream';
import { RandomUtil } from '@/utils';

import type { Pair } from '../../ui/lang';
import { getIn } from '../../ui/path';
import type { Json } from '../../ui/path';
import type { Entry } from '../entries';
import { NETWORKS, protocolName } from '../protocols';

export type Stream = Json & { network?: string; security?: string };
/** An entrance the way its page edits it. The users of it are kept apart, by number. */
export interface Values {
  protocol: string;
  remark: string;
  tag: string;
  listen: string;
  port: number;
  enable: boolean;
  nodeId?: number | null;
  total: number;
  expiryTime: number;
  trafficReset: string;
  trafficResetDay: number;
  preserveClientTraffic: boolean;
  shareAddrStrategy: string;
  shareAddr: string;
  subSortIndex: number;
  excludeFromSub: boolean;
  disableFlow: boolean;
  settings: Json;
  streamSettings?: Stream;
  sniffing: Json;
}
/** Where a connection goes that this entrance does not recognize. */
export interface Fall {
  childId: number | null;
  name: string;
  alpn: string;
  path: string;
  dest: string;
  xver: number;
}
/** An address users connect to. One record may serve several entrances. */
export type Address = HostRecord & {
  muxParams?: string;
  sockoptParams?: string;
};
export interface Watch {
  auto: boolean;
  spares: string[];
}
export const NOT_WATCHED: Watch = { auto: false, spares: [] };
export interface EntryDoc {
  v: Values;
  who: number[];
  falls: Fall[];
  hosts: Address[];
  watch: Watch;
}
export interface KeyPair {
  privateKey: string;
  publicKey: string;
}

/* ── What goes with what ──────────────────────────── */
export const SECURITIES: Record<string, Pair> = {
  reality: ['REALITY', 'REALITY'],
  tls: ['TLS', 'TLS'],
  none: ['不加密', 'None'],
};
const WEBLIKE = ['vless', 'vmess', 'trojan', 'shadowsocks'];
export const isWeblike = (protocol: string) => WEBLIKE.includes(protocol);
const WITH_USERS = [...WEBLIKE, 'hysteria', 'tuic', 'masque', 'wireguard', 'amneziawg', 'mtproto'];
/** The others let in whoever reaches them, or keep accounts of their own. */
export const takesUsers = (protocol: string) => WITH_USERS.includes(protocol);
export const sharesLinks = (protocol: string) =>
  takesUsers(protocol) || protocol === 'http' || protocol === 'mixed';
export const canMove = (protocol: string) => Boolean(NODE_ELIGIBLE_PROTOCOLS[protocol]);
export const networksOf = (protocol: string) =>
  isWeblike(protocol)
    ? Object.keys(NETWORKS).filter((n) => n !== 'xdrive' || protocol === 'vless')
    : [];

/** The encryptions this transport can carry; empty when the protocol brings its own. */
export function securitiesOf(v: Values, network = v.streamSettings?.network): string[] {
  if (isProxyInbound(v.protocol)) return ['none', 'tls'];
  if (v.protocol === 'hysteria' || v.protocol === 'masque') return ['tls'];
  if (!isWeblike(v.protocol)) return [];
  const at = {
    protocol: v.protocol,
    settings: { network: v.settings.network as string | undefined },
    streamSettings: { network },
  };
  return [canEnableReality(at) && 'reality', canEnableTls(at) && 'tls', 'none'].filter(
    (s): s is string => Boolean(s),
  );
}
export const securityOf = (v: Values) => v.streamSettings?.security || 'none';
/** Only VLESS and Trojan over RAW with TLS or REALITY can pass a stranger on to somewhere else. */
export const takesFalls = (v: Values) =>
  (v.protocol === 'trojan' ||
    (v.protocol === 'vless' && ['none', ''].includes(String(v.settings.decryption ?? '')))) &&
  v.streamSettings?.network === 'tcp' &&
  securityOf(v) !== 'none';

/* ── Reading ──────────────────────────────────────── */
export const tagInput = (v: Values) => ({
  port: v.port,
  nodeId: v.nodeId,
  protocol: v.protocol,
  streamSettings: v.streamSettings,
  settings: v.settings,
});
export const autoTag = (v: Values) => composeInboundTag(tagInput(v));

export function valuesOf(row: RawInboundRow): Values {
  const v = withoutClients(rawInboundToFormValues(structuredClone(row))) as unknown as Values;
  const sniffing = SniffingSchema.safeParse(v.sniffing);
  const mask = v.streamSettings?.finalmask;
  return {
    ...v,
    // A tag the panel made follows the port by itself, so only one written by hand is shown.
    tag: isAutoInboundTag(v.tag, tagInput(v)) ? '' : v.tag,
    sniffing: sniffing.success ? sniffing.data : v.sniffing,
    ...(mask && typeof mask === 'object'
      ? { streamSettings: { ...v.streamSettings, finalmask: upgradeMasks(mask as Json, 'server') } }
      : {}),
  };
}
const withoutPort = (host: string) => host.replace(/:\d+$/, '');
/** The site a REALITY entrance passes for. */
export const siteOf = (v: Values) =>
  securityOf(v) === 'reality'
    ? withoutPort(String(getIn(v, 'streamSettings.realitySettings.target') ?? ''))
    : '';
/** The domain its users connect to under TLS. */
export const domainOf = (v: Values) =>
  v.protocol === 'tuic'
    ? String(getIn(v, 'settings.server.sni') ?? '')
    : securityOf(v) === 'tls'
      ? String(getIn(v, 'streamSettings.tlsSettings.serverName') ?? '')
      : '';
/** What it is, in the words people use: `VLESS · XHTTP · TLS`. RAW goes without saying. */
export function kindOf(protocol: string, stream?: Stream): string {
  const parts = [protocolName(protocol)];
  if (isWeblike(protocol) || isProxyInbound(protocol)) {
    const network = stream?.network ?? 'tcp';
    if (network !== 'tcp') parts.push(NETWORKS[network] ?? network);
    const security = stream?.security;
    if (security === 'reality' || security === 'tls') parts.push(SECURITIES[security][0]);
  }
  return parts.join(' · ');
}

/* ── Ports ────────────────────────────────────────── */
/** Listening on a file instead of a port. */
export const bySocket = (listen: string) => /^[/@]/.test(listen.trim());
export const parsedJson = (text: unknown): Json => {
  if (typeof text !== 'string') return (text as Json | undefined) ?? {};
  try {
    return (JSON.parse(text) as Json | null) ?? {};
  } catch {
    return {};
  }
};
type PortUser = Pick<Entry, 'port' | 'protocol' | 'listen'> & {
  nodeId?: number | null;
  settings: unknown;
  streamSettings?: unknown;
};
/** `tcp`, `udp` or `tcpudp`: a port can be used once over each. */
export const carriers = (e: PortUser) =>
  composeInboundTag({
    port: e.port,
    nodeId: null,
    protocol: e.protocol,
    streamSettings: parsedJson(e.streamSettings),
    settings: parsedJson(e.settings),
  })
    .split('-')
    .pop() ?? '';
const isAny = (listen: string) => ['', '0.0.0.0', '::', '::0', '*'].includes(listen.trim());

/** The entrance already on this port of the same server, if the two would really collide. */
export function portHolder(v: PortUser, entries: Entry[], id?: number): Entry | undefined {
  if (bySocket(v.listen)) return undefined;
  const mine = carriers(v);
  return entries.find((e) => {
    if (e.id === id || e.port !== v.port || (e.nodeId || null) !== (v.nodeId || null)) return false;
    const theirs = carriers(e);
    const meets = mine.includes(theirs) || theirs.includes(mine);
    return meets && (isAny(e.listen) || isAny(v.listen) || e.listen === v.listen);
  });
}

/* ── Changing the big things ──────────────────────── */
const NET_BLOCKS: Record<string, [key: string, fresh: () => unknown]> = {
  tcp: ['tcpSettings', () => TcpStreamSettingsSchema.parse({ header: { type: 'none' } })],
  kcp: ['kcpSettings', () => KcpStreamSettingsSchema.parse({})],
  ws: ['wsSettings', () => WsStreamSettingsSchema.parse({})],
  grpc: ['grpcSettings', () => GrpcStreamSettingsSchema.parse({})],
  httpupgrade: ['httpupgradeSettings', () => HttpUpgradeStreamSettingsSchema.parse({})],
  xhttp: ['xhttpSettings', () => XHttpStreamSettingsSchema.parse({})],
  xdrive: ['xdriveSettings', () => XDriveStreamSettingsSchema.parse({})],
};
const BLOCKS = Object.values(NET_BLOCKS).map(([key]) => key);
const without = (stream: Stream, ...gone: string[]): Stream =>
  Object.fromEntries(Object.entries(stream).filter(([key]) => !gone.includes(key)));
const only = (stream: Stream, ...kept: string[]): Stream =>
  Object.fromEntries(Object.entries(stream).filter(([key]) => kept.includes(key)));

const LEGACY_KCP = { type: 'mkcp-legacy', settings: { header: '', value: '' } };
// Old mKCP peers expect this wrapper, and nothing else can speak it.
function maskFor(mask: unknown, network: string): Json | undefined {
  const now = (mask as Json | undefined) ?? {};
  const udp = ((now.udp as Json[] | undefined) ?? []).filter((m) => m.type !== 'mkcp-legacy');
  if (network === 'kcp') udp.push(LEGACY_KCP);
  const next: Json & { tcp: Json[] } = { ...now, tcp: (now.tcp as Json[] | undefined) ?? [], udp };
  const empty = !next.tcp.length && !udp.length && !next.quicParams;
  return empty ? undefined : next;
}

/** The same entrance over another transport. Back on the server's own, its blocks return
 *  untouched, so nothing counts as changed. */
export function carry(v: Values, network: string, was?: Stream): Stream {
  const now = v.streamSettings ?? {};
  const security = ['security', 'tlsSettings', 'realitySettings'];
  const front = now.network === 'xdrive' || was?.network === 'xdrive' ? ['address', 'port'] : [];
  if (was && was.network === network) {
    const kept = [...BLOCKS, ...security, 'network', 'finalmask', ...front];
    return { ...without(now, ...kept), ...only(was, ...kept) };
  }
  const keeps = securitiesOf(v, network).includes(securityOf(v));
  const next = without(now, ...BLOCKS, ...front, 'finalmask', ...(keeps ? [] : security));
  const [block, fresh] = NET_BLOCKS[network];
  const mask = maskFor(now.finalmask, network);
  const tls = next.tlsSettings as Json | undefined;
  return {
    ...next,
    network,
    security: keeps ? securityOf(v) : 'none',
    [block]: fresh(),
    ...(mask ? { finalmask: mask } : {}),
    // WebSocket speaks HTTP/1.1 only; with h2 offered the server would negotiate that instead.
    ...(tls && network === 'ws' ? { tlsSettings: { ...tls, alpn: ['http/1.1'] } } : {}),
  };
}

export const USUAL_SITE = 'www.microsoft.com';
/** The same entrance under another encryption. */
export function encrypt(v: Values, security: string, was?: Stream, pair?: KeyPair): Stream {
  const now = v.streamSettings ?? {};
  const blocks = ['security', 'tlsSettings', 'realitySettings'];
  const rest = without(now, ...blocks);
  if (was && was.network === now.network && (was.security || 'none') === security) {
    return { ...rest, ...only(was, ...blocks) };
  }
  if (security === 'tls') {
    return {
      ...rest,
      security,
      tlsSettings: createTlsSettingsWithDefaultCert(now.network, v.protocol),
    };
  }
  if (security === 'reality') {
    const fresh = RealityStreamSettingsSchema.parse({});
    return {
      ...rest,
      security,
      realitySettings: {
        ...fresh,
        target: `${USUAL_SITE}:443`,
        serverNames: [USUAL_SITE],
        shortIds: RandomUtil.randomShortIds(),
        privateKey: pair?.privateKey ?? '',
        settings: {
          ...fresh.settings,
          publicKey: pair?.publicKey ?? '',
          spiderX: `/${RandomUtil.randomSeq(15)}`,
        },
      },
    };
  }
  return { ...rest, security: 'none' };
}

const plain = (): Stream => ({
  network: 'tcp',
  security: 'none',
  tcpSettings: NET_BLOCKS.tcp[1](),
});
/** Starts the settings over for another protocol. Only something not opened yet can do that. */
export function turnInto(v: Values, protocol: string): Values {
  const { clients: _clients, ...settings } = createDefaultInboundSettings(protocol) as Json;
  const streams: Record<string, () => Stream | undefined> = {
    hysteria: () => ({
      network: 'hysteria',
      security: 'tls',
      hysteriaSettings: HysteriaStreamSettingsSchema.parse({}),
      tlsSettings: createHysteriaTlsSettingsWithDefaultCert(),
      finalmask: {
        tcp: [],
        udp: [{ type: 'salamander', settings: { password: RandomUtil.randomLowerAndNum(16) } }],
      },
    }),
    masque: () => ({
      network: 'masque',
      security: 'tls',
      masqueSettings: { path: MASQUE_DEFAULT_PATH },
      tlsSettings: createMasqueTlsSettingsWithDefaultCert(),
    }),
    wireguard: () => ({ security: 'none' }),
    tunnel: () => ({ security: 'none' }),
    http: () => ({ network: 'tcp', security: 'none', tcpSettings: {} }),
    mixed: () => ({ network: 'tcp', security: 'none', tcpSettings: {} }),
    tuic: () => undefined,
    amneziawg: () => undefined,
    mtproto: () => undefined,
    tun: () => undefined,
  };
  return {
    ...v,
    protocol,
    settings,
    streamSettings: (streams[protocol] ?? plain)(),
    nodeId: canMove(protocol) ? v.nodeId : null,
    disableFlow: protocol === 'vless' && v.disableFlow,
  };
}
export const newValues = (protocol: string, port: number): Values =>
  turnInto(
    {
      protocol,
      remark: '',
      tag: '',
      listen: '',
      port,
      enable: true,
      nodeId: null,
      total: 0,
      expiryTime: 0,
      trafficReset: 'never',
      trafficResetDay: 1,
      preserveClientTraffic: false,
      shareAddrStrategy: 'node',
      shareAddr: '',
      subSortIndex: 1,
      excludeFromSub: false,
      disableFlow: false,
      settings: {},
      sniffing: { ...SniffingSchema.parse({}), enabled: true },
    },
    protocol,
  );
