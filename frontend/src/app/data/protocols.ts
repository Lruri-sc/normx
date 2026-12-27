import type { InboundOption } from '@/schemas/client';

/** The names people know the protocols by. Everything in the panel calls them this. */
export const PROTOCOLS: Record<string, string> = {
  vless: 'VLESS',
  vmess: 'VMess',
  trojan: 'Trojan',
  shadowsocks: 'Shadowsocks',
  hysteria: 'Hysteria2',
  tuic: 'TUIC',
  masque: 'MASQUE',
  wireguard: 'WireGuard',
  amneziawg: 'AmneziaWG',
  mtproto: 'MTProto',
  http: 'HTTP',
  mixed: 'Mixed',
  tunnel: 'Tunnel',
  tun: 'TUN',
};
export const protocolName = (protocol = '') => PROTOCOLS[protocol] ?? protocol;
/** And the transports. RAW, which is plain TCP, goes without saying next to a protocol. */
export const NETWORKS: Record<string, string> = {
  tcp: 'RAW',
  xhttp: 'XHTTP',
  ws: 'WebSocket',
  grpc: 'gRPC',
  httpupgrade: 'HTTPUpgrade',
  kcp: 'mKCP',
  xdrive: 'XDRIVE',
};

/** An entrance without a name goes by what it is and where it listens. */
export const entryName = (e: Pick<InboundOption, 'remark' | 'protocol' | 'port'>) =>
  e.remark?.trim() || [protocolName(e.protocol), e.port || ''].join(' ').trim();
