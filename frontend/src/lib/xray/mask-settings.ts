import { upgradeLegacyUdpHop } from '@/lib/xray/udphop-mask';
import { upgradeLegacyXdnsMasks } from '@/lib/xray/xdns-mask';
import { RandomUtil } from '@/utils';

type Raw = Record<string, unknown>;
export type MaskSide = 'server' | 'client';

const isRaw = (value: unknown): value is Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const TCP_NETWORKS = ['raw', 'tcp', 'httpupgrade', 'ws', 'grpc', 'xhttp', 'xdrive', 'masque'];
// These carry the stream over QUIC, always or once h3 is negotiated.
const QUIC_NETWORKS = ['xhttp', 'masque', 'xdrive'];

const TCP_MASKS = ['fragment', 'header-custom', 'sudoku', 'xmc', 'proxy-protocol'] as const;
const UDP_MASKS = [
  'salamander',
  'noise',
  'header-custom',
  'mkcp-legacy',
  'xdns',
  'xicmp',
  'sudoku',
  'realm',
] as const;

export interface MaskScope {
  protocol: string;
  network: string;
  side: MaskSide;
  /** For masks that go on every stream, whatever it turns out to be. */
  every?: boolean;
}
/** Which masks the core can put on this stream, and the one to start with. */
export function masksFor({ protocol, network, side, every }: MaskScope) {
  const freedom = protocol === 'freedom';
  const quic = protocol === 'hysteria' || (!freedom && QUIC_NETWORKS.includes(network));
  const tcp =
    every || freedom || (protocol !== 'wireguard' && TCP_NETWORKS.includes(network))
      ? [...TCP_MASKS, ...(side === 'server' ? ['filter'] : [])]
      : [];
  const udp =
    every ||
    quic ||
    freedom ||
    protocol === 'wireguard' ||
    network === 'kcp' ||
    protocol === 'shadowsocks'
      ? udpMasks(protocol, network, side)
      : { types: [], first: '' };
  return { tcp, udp: udp.types, firstUdp: udp.first, quic: every || quic };
}

// What each carrier was seen to work with on core 26.12.22: QUIC packets overflow xDNS answers, a
// Shadowsocks listener takes noise for a client, and a storage API undoes no mask at all.
function udpMasks(protocol: string, network: string, side: MaskSide) {
  const all: string[] = [...UDP_MASKS, ...(side === 'client' ? ['udphop', 'turn'] : ['filter'])];
  const without = (...no: string[]) => all.filter((type) => !no.includes(type));
  if (protocol === 'freedom') return { types: all, first: 'turn' };
  if (protocol === 'wireguard') return { types: all, first: 'salamander' };
  if (protocol === 'hysteria' || protocol === 'masque') {
    return { types: without('xdns', 'xicmp'), first: 'salamander' };
  }
  if (network === 'xdrive') return { types: ['noise'], first: 'noise' };
  if (protocol === 'shadowsocks' && network !== 'kcp' && network !== 'xhttp') {
    return { types: without('xdns', 'xicmp', 'realm', 'noise'), first: 'salamander' };
  }
  return { types: all, first: 'mkcp-legacy' };
}

const sudoku = () => ({
  password: '',
  ascii: '',
  customTable: '',
  customTables: [],
  paddingMin: 0,
  paddingMax: 0,
});
export const newProfile = (): Raw => ({
  username: '',
  uuid: '',
  texturesValue: '',
  texturesSignature: '',
});
export const newRelay = (): Raw => ({ server: '', username: '', password: '' });

/** What a mask starts with. Switching to another kind starts over from here. */
export function newMaskSettings(kind: 'tcp' | 'udp', type: string): Raw {
  switch (type) {
    case 'fragment':
      return { packets: '1-3', lengths: ['100-200'], delays: [], maxSplit: '' };
    case 'sudoku':
      return sudoku();
    case 'header-custom':
      return kind === 'tcp' ? { clients: [], servers: [] } : { client: [], server: [] };
    case 'xmc':
      return { hostname: '', profiles: [newProfile()], password: RandomUtil.randomLowerAndNum(16) };
    case 'proxy-protocol':
      return { version: 2 };
    case 'salamander':
      return { password: '' };
    case 'mkcp-legacy':
      return { header: '', value: '' };
    case 'xdns':
      return { domains: [] };
    case 'xicmp':
      return { dgram: false, ips: [] };
    case 'realm':
      return { url: '', stunServers: [] };
    case 'noise':
      return { reset: 0, noise: [] };
    case 'udphop':
      return { mode: 'intervalRemote', interval: '5-10', remotePorts: '' };
    case 'turn':
      return { servers: [newRelay()] };
    default:
      return {};
  }
}

const GECKO_MAX_PACKET = 2048;
/** The core caps the packet at its own buffer and needs 1 ≤ min ≤ max. */
export function parseGeckoPacketSize(value: unknown): { min: number; max: number } | null {
  const match = /^(\d+)-(\d+)$/.exec(String(value ?? '').trim());
  if (!match) return null;
  const [min, max] = [Number(match[1]), Number(match[2])];
  return min >= 1 && max >= min && max <= GECKO_MAX_PACKET ? { min, max } : null;
}

// xray-core #6487 replaced `usernames` with signed profiles. The signature only comes from
// Mojang, so an old name is carried into a profile that still has to be filled in.
export function migrateXmcSettings(settings: Raw): { next: Raw; changed: boolean } {
  const next: Raw = { ...settings };
  let changed = false;
  if (!Array.isArray(next.profiles) && Array.isArray(next.usernames)) {
    next.profiles = next.usernames
      .filter((name): name is string => typeof name === 'string' && name.trim() !== '')
      .map((name) => ({ ...newProfile(), username: name }));
    changed = true;
  }
  if ('usernames' in next) {
    delete next.usernames;
    changed = true;
  }
  if (!Array.isArray(next.profiles) && next.yggdrasil == null) {
    next.profiles = [];
    changed = true;
  }
  // xray-core 26.12.22 reads an explicit empty list as "no padding" and an absent one as its
  // preset; saving drops an empty list, so keep the meaning in the switch.
  if (Array.isArray(next.paddings) && next.paddings.length === 0) {
    delete next.paddings;
    next.noPadding = true;
    changed = true;
  }
  return { next, changed };
}

// xray-core #6334 replaced a fragment's single `length`/`delay` with lists.
function migrateFragmentSettings(settings: Raw): { next: Raw; changed: boolean } {
  const next: Raw = { ...settings };
  let changed = false;
  for (const [old, now] of [
    ['length', 'lengths'],
    ['delay', 'delays'],
  ]) {
    if (!(old in next)) continue;
    const value = next[old];
    if (!Array.isArray(next[now]) && typeof value === 'string' && value.trim() !== '') {
      next[now] = [value];
    }
    delete next[old];
    changed = true;
  }
  return { next, changed };
}

/** Lifts masks saved for older cores into today's shape, before anything reads them. */
export function upgradeMasks(finalmask: Raw, side: MaskSide): Raw {
  let next = finalmask;
  if (Array.isArray(next.tcp)) {
    let moved = false;
    const tcp = next.tcp.map((mask: unknown) => {
      if (!isRaw(mask) || !isRaw(mask.settings)) return mask;
      const migrate =
        mask.type === 'fragment'
          ? migrateFragmentSettings
          : mask.type === 'xmc'
            ? migrateXmcSettings
            : null;
      const result = migrate?.(mask.settings);
      if (!result?.changed) return mask;
      moved = true;
      return { ...mask, settings: result.next };
    });
    if (moved) next = { ...next, tcp };
  }
  if (Array.isArray(next.udp)) {
    const { next: udp, changed } = upgradeLegacyXdnsMasks(next.udp);
    if (changed) next = { ...next, udp };
  }
  return side === 'client' ? upgradeLegacyUdpHop(next).next : next;
}
