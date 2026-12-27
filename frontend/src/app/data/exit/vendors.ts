import { useQuery } from '@tanstack/react-query';

import { queryClient } from '@/queryClient';
import { Wireguard } from '@/utils';

import { post } from '../../api';
import { L, lang } from '../../ui/lang';
import type { Json } from '../../ui/path';
import { refreshCore } from '../core';
import type { Outbound } from '../exits';

/* ── Cloudflare WARP ──────────────────────────────── */
export interface WarpAccount {
  access_token?: string;
  device_id?: string;
  license_key?: string;
  private_key?: string;
  client_id?: string;
}
export interface WarpDevice {
  name?: string;
  model?: string;
  enabled?: boolean;
  config?: {
    client_id?: string;
    interface?: { addresses?: { v4?: string; v6?: string } };
    peers?: { public_key?: string; endpoint?: { host?: string } }[];
  };
  account?: {
    account_type?: string;
    role?: string;
    premium_data?: number;
    quota?: number;
    usage?: number;
  };
}
/** Several of these answer with a string that holds the JSON. */
const parsed = <T>(answer: string | null | undefined): T | null =>
  answer ? (JSON.parse(answer) as T) : null;
const warpKey = ['xray', 'warp'];
export const useWarp = () =>
  useQuery({
    queryKey: warpKey,
    queryFn: async () => {
      const account = parsed<WarpAccount>(await post<string>('/xray/warp/data'));
      return account?.device_id ? account : null;
    },
    staleTime: Infinity,
  });
/** What Cloudflare says about the account right now. */
export const useWarpDevice = (on: boolean) =>
  useQuery({
    queryKey: [...warpKey, 'device'],
    queryFn: async () => parsed<WarpDevice>(await post<string>('/xray/warp/config')),
    enabled: on,
    retry: false,
    staleTime: 6e4,
  });
export const refreshWarp = () => queryClient.invalidateQueries({ queryKey: warpKey });

const addresses = (device: WarpDevice) => {
  const { v4, v6 } = device.config?.interface?.addresses ?? {};
  return [v4 && `${v4}/32`, v6 && `${v6}/128`].filter(Boolean);
};
const reserved = (id?: string) => (id ? [...atob(id)].map((c) => c.charCodeAt(0)) : []);
interface Enrolled {
  data: WarpAccount;
  config: WarpDevice;
  warning?: string;
}
/** What the account asks of the exit. Everything else about it stays the way it is. */
export function warpInto(raw: Outbound | undefined, { data, config }: Enrolled): Outbound {
  const peer = config.config?.peers?.[0];
  if (!peer) {
    throw new Error(L('Cloudflare 未返回服务器地址', 'Cloudflare didn’t return a server address'));
  }
  const settings = (raw?.settings ?? {}) as Json;
  const [first, ...rest] = (settings.peers as Json[] | undefined) ?? [];
  const mine = {
    secretKey: data.private_key,
    address: addresses(config),
    reserved: reserved(config.config?.client_id ?? data.client_id),
    peers: [{ ...first, publicKey: peer.public_key, endpoint: peer.endpoint?.host }, ...rest],
  };
  if (raw) return { ...raw, settings: { ...settings, ...mine } };
  return {
    tag: 'warp',
    protocol: 'wireguard',
    // ForceIP may resolve the endpoint to its AAAA, which a half-configured IPv6 host drops (#5205).
    streamSettings: { sockopt: { domainStrategy: 'ForceIPv4v6' } },
    targetStrategy: 'ForceIPv4v6',
    // A kernel TUN needs rights many servers lack, and fails without a word.
    settings: { mtu: 1420, ...mine, noKernelTun: true },
  };
}
export async function joinWarp(): Promise<Enrolled> {
  const answer = parsed<Enrolled>(
    await post<string>('/xray/warp/reg', Wireguard.generateKeypair() as unknown as Json),
  );
  if (!answer) throw new Error(L('Cloudflare 无响应', 'Cloudflare isn’t responding'));
  await refreshWarp();
  return answer;
}
/** The account there is, or a new one. */
export async function enrolled(): Promise<Enrolled> {
  const account = parsed<WarpAccount>(await post<string>('/xray/warp/data'));
  if (!account?.device_id) return joinWarp();
  const config = parsed<WarpDevice>(await post<string>('/xray/warp/config'));
  return { data: account, config: config ?? {} };
}
/** The server puts the new keys into the exit itself. Returns what it could not carry over. */
export async function newWarpIp(): Promise<string> {
  const answer = parsed<Enrolled>(
    await post<string>('/xray/warp/changeIp', undefined, { timeout: 6e4 }),
  );
  await Promise.all([refreshCore(), refreshWarp()]);
  return answer?.warning ?? '';
}
export const enterLicense = (license: string) => post('/xray/warp/license', { license });
export const leaveWarp = () => post('/xray/warp/del');
/** In days; 0 leaves the address alone. */
export const rotateWarp = (interval: number) => post('/xray/warp/interval', { interval });

/** The same network over HTTP/3. It signs up a device of its own. */
export async function warpOverMasque(): Promise<Outbound> {
  const reg = parsed<{
    privateKey: string;
    publicKey: string;
    address: string[];
    endpoint: string;
  }>(await post<string>('/xray/warp/regMasque'));
  if (!reg) throw new Error(L('Cloudflare 无响应', 'Cloudflare isn’t responding'));
  return {
    tag: 'warp-masque',
    protocol: 'masque',
    settings: { address: reg.endpoint, port: 443 },
    streamSettings: {
      network: 'masque',
      security: 'tls',
      tlsSettings: { serverName: 'consumer-masque.cloudflareclient.com', alpn: ['h3'] },
      masqueSettings: {
        warp: { privateKey: reg.privateKey, publicKey: reg.publicKey, address: reg.address },
      },
    },
  };
}

/* ── VPNs you subscribe to ────────────────────────── */
export interface Country {
  id: string;
  code: string;
}
export interface Server {
  id: string;
  /** `us9591.nordvpn.com` */
  name: string;
  area: string;
  areaName: string;
  /** How busy it is, in percent, where they say. */
  load?: number;
  /** What the exit through it is called. */
  tag: string;
  source: Json;
}
export interface Membership {
  /** Who is signed in, as far as they tell. */
  name: string;
  renews?: boolean;
  canRenew?: boolean;
}
export interface SignIn {
  token?: string;
  key?: string;
  username?: string;
  password?: string;
  remember?: boolean;
}
export type VendorId = 'nord' | 'pia';
interface Vendor {
  name: string;
  membership: () => Promise<Membership | null>;
  signIn: (with_: SignIn) => Promise<unknown>;
  signOut: () => Promise<unknown>;
  countries: () => Promise<Country[]>;
  servers: (country: string) => Promise<Server[]>;
  /** The exit through that server, with a key that works there. */
  exit: (server: Server) => Promise<Outbound>;
  /** The same exit with a new key. */
  rekey: (raw: Outbound) => Promise<Outbound>;
}

interface NordServer {
  id: number;
  hostname: string;
  station: string;
  load: number;
  technologies?: { metadata?: { name: string; value: string }[] }[];
  location_ids?: number[];
}
interface NordLocation {
  id: number;
  country?: { city?: { id: number; name: string } };
}
const nordKey = async () => {
  const account = parsed<{ private_key?: string }>(await post<string>('/xray/nord/data'));
  if (!account?.private_key) throw new Error(L('请先登录 NordVPN', 'Sign in to NordVPN first'));
  return account.private_key;
};
const nord: Vendor = {
  name: 'NordVPN',
  async membership() {
    const account = parsed<{ private_key?: string }>(await post<string>('/xray/nord/data'));
    return account?.private_key ? { name: '' } : null;
  },
  signIn: ({ token, key }) =>
    key ? post('/xray/nord/setKey', { key }) : post('/xray/nord/reg', { token }),
  signOut: () => post('/xray/nord/del'),
  async countries() {
    const all = parsed<{ id: number; code: string }[]>(await post<string>('/xray/nord/countries'));
    return (all ?? []).map((c) => ({ id: String(c.id), code: c.code }));
  },
  async servers(countryId) {
    const answer = parsed<{ locations?: NordLocation[]; servers?: NordServer[] }>(
      await post<string>('/xray/nord/servers', { countryId }),
    );
    const cityAt = new Map((answer?.locations ?? []).map((l) => [l.id, l.country?.city]));
    return (answer?.servers ?? [])
      .map((s) => {
        const city = cityAt.get(s.location_ids?.[0] ?? -1);
        return {
          id: String(s.id),
          name: s.hostname,
          area: String(city?.id ?? ''),
          areaName: city?.name ?? '',
          load: s.load,
          tag: `nord-${s.hostname}`,
          source: s as unknown as Json,
        };
      })
      .sort((a, b) => a.load - b.load);
  },
  async exit(server) {
    const s = server.source as unknown as NordServer;
    const publicKey = s.technologies
      ?.flatMap((t) => t.metadata ?? [])
      .find((m) => m.name === 'public_key')?.value;
    if (!publicKey) {
      throw new Error(
        L('该服务器未提供公钥，请更换', 'This server has no public key. Choose another.'),
      );
    }
    return {
      tag: server.tag,
      protocol: 'wireguard',
      settings: {
        secretKey: await nordKey(),
        address: ['10.5.0.2/32'],
        peers: [{ publicKey, endpoint: `${s.station}:51820` }],
        noKernelTun: true,
      },
    };
  },
  async rekey(raw) {
    return { ...raw, settings: { ...(raw.settings as Json), secretKey: await nordKey() } };
  },
};

interface PiaServer {
  hostname: string;
  ip: string;
  regionId: string;
  regionName: string;
}
interface PiaKey {
  tag: string;
  hostname: string;
  secretKey: string;
  address: string;
  publicKey: string;
  endpoint: string;
}
const tagPart = (text: string) => text.trim().toLowerCase().replaceAll('_', '-');
const piaTag = ({ regionId, hostname }: PiaServer) =>
  ['pia', tagPart(regionId), tagPart(hostname).split('.')[0]].filter(Boolean).join('-');
async function piaExit(hostname: string): Promise<Outbound> {
  const key = await post<PiaKey>('/xray/pia/addKey', { hostname });
  if (!key?.secretKey || !key.publicKey || !key.endpoint || !key.address) {
    throw new Error(L('PIA 返回的密钥不完整', 'PIA returned an incomplete key'));
  }
  return {
    tag: key.tag || `pia-${key.hostname}`,
    piaHostname: key.hostname,
    protocol: 'wireguard',
    settings: {
      secretKey: key.secretKey,
      address: [key.address],
      mtu: 1420,
      noKernelTun: true,
      peers: [
        {
          publicKey: key.publicKey,
          endpoint: key.endpoint,
          allowedIPs: ['0.0.0.0/0'],
          keepAlive: 25,
        },
      ],
    },
  };
}
const pia: Vendor = {
  name: 'PIA',
  async membership() {
    const account = await post<{
      username?: string;
      accountHint?: string;
      autoRenew?: boolean;
      encryptionEnabled?: boolean;
    } | null>('/xray/pia/data');
    return (
      account && {
        name: account.accountHint || account.username || '',
        renews: account.autoRenew === true,
        canRenew: account.encryptionEnabled !== false,
      }
    );
  },
  signIn: ({ username, password, remember }) =>
    post('/xray/pia/reg', { username, password, autoRenew: Boolean(remember) }),
  signOut: () => post('/xray/pia/del'),
  async countries() {
    const all = (await post<{ code: string }[] | null>('/xray/pia/countries')) ?? [];
    return all.map((c) => ({ id: c.code, code: c.code }));
  },
  async servers(countryCode) {
    const answer = await post<{ servers?: PiaServer[] } | null>('/xray/pia/servers', {
      countryCode,
    });
    return (answer?.servers ?? []).map((s) => ({
      id: s.hostname,
      name: s.hostname,
      area: s.regionId,
      areaName: s.regionName,
      tag: piaTag(s),
      source: s as unknown as Json,
    }));
  },
  exit: (server) => piaExit(server.name),
  async rekey(raw) {
    const fresh = await piaExit(String(raw.piaHostname || raw.tag || ''));
    return {
      ...raw,
      piaHostname: fresh.piaHostname,
      settings: { ...(raw.settings as Json), ...(fresh.settings as Json) },
    };
  },
};
export const VENDORS: Record<VendorId, Vendor> = { nord, pia };
/** PIA forgets by itself unless it may keep the password. */
export const stopRenewal = () => post('/xray/pia/disableRenewal');

const vendorKey = (id: VendorId) => ['xray', 'vendor', id];
export const useMembership = (id: VendorId, on = true) =>
  useQuery({
    queryKey: vendorKey(id),
    queryFn: VENDORS[id].membership,
    enabled: on,
    staleTime: Infinity,
  });
export const useCountries = (id: VendorId, on: boolean) =>
  useQuery({
    queryKey: [...vendorKey(id), 'countries'],
    queryFn: async () => {
      const all = await VENDORS[id].countries();
      return all
        .map((c) => ({ ...c, name: countryName(c.code) }))
        .sort((a, b) => a.name.localeCompare(b.name, lang()));
    },
    enabled: on,
    staleTime: 36e5,
    retry: false,
  });
export const useServersIn = (id: VendorId, country: string) =>
  useQuery({
    queryKey: [...vendorKey(id), 'servers', country],
    queryFn: () => VENDORS[id].servers(country),
    enabled: Boolean(country),
    staleTime: 3e5,
    retry: false,
  });
export const refreshVendor = (id: VendorId) =>
  queryClient.invalidateQueries({ queryKey: vendorKey(id) });

/** Two letters to a name: `jp` to 日本. */
export function countryName(code: string): string {
  try {
    return new Intl.DisplayNames([lang()], { type: 'region' }).of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

/* ── Which of them an exit belongs to ─────────────── */
export type Maker = 'warp' | VendorId;
export function makerOf(raw: Outbound): Maker | undefined {
  const tag = String(raw.tag ?? '');
  const protocol = String(raw.protocol ?? '').toLowerCase();
  if (tag === 'warp-masque' && protocol === 'masque') return 'warp';
  if (protocol !== 'wireguard') return undefined;
  if (tag === 'warp') return 'warp';
  if (raw.piaHostname || tag.startsWith('pia-')) return 'pia';
  return tag.startsWith('nord-') ? 'nord' : undefined;
}
