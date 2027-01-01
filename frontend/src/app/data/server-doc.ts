import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';

import { nodeOverviewQuery } from '@/api/queries/useNodesQuery';
import { queryClient } from '@/queryClient';

import { get, json, post, why } from '../api';
import { L, NB } from '../ui/lang';
import { same } from '../ui/path';
import { Done, through, useDraft } from '../ui/sheet';
import type { Lenses, Problems, Saved, Sheet } from '../ui/sheet';
import type { CoreDoc } from './core';
import { isDown, nodeName, probeNode, refreshNodes } from './nodes';
import type { NodeRecord } from './nodes';
import { secret } from './settings';

/** Another server with this panel on it: where it is, how to get in, and what comes over. */
export interface ServerDoc {
  id: number;
  name: string;
  remark: string;
  scheme: 'http' | 'https';
  address: string;
  port: number;
  basePath: string;
  allowPrivateAddress: boolean;
  tlsVerifyMode: 'verify' | 'skip' | 'pin' | 'mtls';
  pinnedCertSha256: string;
  /** Never comes back from the panel; `tokenOf` is the server the stored one was entered for. */
  apiToken: string;
  tokenOf?: Peer;
  clearApiToken?: boolean;
  inboundSyncMode: 'all' | 'selected';
  inboundTags: string[];
  outboundTag: string;
  enable: boolean;
}
/** Who answers, and how sure of it the panel is. */
type Peer = Pick<ServerDoc, 'scheme' | 'address' | 'port' | 'tlsVerifyMode' | 'pinnedCertSha256'>;

export const freshServer = (): ServerDoc => ({
  id: 0,
  name: '',
  remark: '',
  scheme: 'https',
  address: '',
  port: 2053,
  basePath: '/',
  allowPrivateAddress: false,
  tlsVerifyMode: 'verify',
  pinnedCertSha256: '',
  apiToken: '',
  inboundSyncMode: 'all',
  inboundTags: [],
  outboundTag: '',
  enable: true,
});
const docOf = (n: NodeRecord): ServerDoc => {
  const peer: Peer = {
    scheme: n.scheme === 'http' ? 'http' : 'https',
    address: n.address ?? '',
    port: n.port ?? 2053,
    tlsVerifyMode: n.tlsVerifyMode || 'verify',
    pinnedCertSha256: n.pinnedCertSha256 ?? '',
  };
  return {
    ...peer,
    id: n.id,
    name: n.name ?? '',
    remark: n.remark ?? '',
    basePath: n.basePath || '/',
    allowPrivateAddress: Boolean(n.allowPrivateAddress),
    apiToken: '',
    ...(n.hasApiToken && { tokenOf: peer }),
    inboundSyncMode: n.inboundSyncMode || 'all',
    inboundTags: n.inboundTags ?? [],
    outboundTag: n.outboundTag ?? '',
    enable: n.enable !== false,
  };
};
const bodyOf = (s: ServerDoc) => ({
  id: s.id,
  name: s.name.trim(),
  remark: s.remark.trim(),
  scheme: s.scheme,
  address: s.address.trim(),
  port: s.port,
  basePath: s.basePath.trim() || '/',
  enable: s.enable,
  allowPrivateAddress: s.allowPrivateAddress,
  tlsVerifyMode: s.scheme === 'http' ? 'skip' : s.tlsVerifyMode,
  pinnedCertSha256: s.tlsVerifyMode === 'pin' ? s.pinnedCertSha256.trim() : '',
  inboundSyncMode: s.inboundSyncMode,
  inboundTags: s.inboundSyncMode === 'selected' ? s.inboundTags : [],
  outboundTag: s.outboundTag,
  ...(s.apiToken.trim() && { apiToken: s.apiToken.trim() }),
  ...(s.clearApiToken && { clearApiToken: true }),
});

/* ── The stored token ─────────────────────────────── */
/** One fingerprint is written in hex, with or without colons, or in base64. */
function printOf(pin: string): string {
  const written = pin.trim();
  const hex = written.replaceAll(':', '').toLowerCase();
  if (/^[\da-f]{64}$/.test(hex)) return hex;
  try {
    const bytes = atob(written.replaceAll('-', '+').replaceAll('_', '/'));
    return Array.from(bytes, (b) => b.charCodeAt(0).toString(16).padStart(2, '0')).join('');
  } catch {
    return written;
  }
}
const isPinned = (s: Peer) => s.scheme === 'https' && s.tlsVerifyMode === 'pin';
const hostOf = (s: Peer) =>
  s.address
    .trim()
    .replace(/^\[|\]$/g, '')
    .toLowerCase();
/** The rule the panel goes by (`provesSameServer`): it sends a stored token to no other server. */
function isSamePeer(before: Peer, now: Peer): boolean {
  if (isPinned(now)) {
    return isPinned(before) && printOf(before.pinnedCertSha256) === printOf(now.pinnedCertSha256);
  }
  if (hostOf(before) !== hostOf(now) || before.port !== now.port) return false;
  const unchecked = before.scheme === 'http' || before.tlsVerifyMode === 'skip';
  return unchecked || (now.scheme === 'https' && now.tlsVerifyMode !== 'skip');
}
const keepsToken = (s: ServerDoc) => s.tokenOf !== undefined && isSamePeer(s.tokenOf, s);

/* ── The form’s words ─────────────────────────────── */
/** `https://fra.example.com:2053/secret/panel/` says four things at once. */
function placeIn(text: string): Partial<ServerDoc> | null {
  if (!/^https?:\/\/[^\s/]/i.test(text.trim())) return null;
  try {
    const url = new URL(text.trim());
    const scheme = url.protocol === 'http:' ? 'http' : 'https';
    return {
      scheme,
      address: url.hostname.replace(/^\[|\]$/g, ''),
      port: Number(url.port) || (scheme === 'http' ? 80 : 443),
      basePath: url.pathname.replace(/\/panel(\/.*)?$/, '/'),
    };
  } catch {
    return null;
  }
}
const withScheme = (s: ServerDoc, scheme: ServerDoc['scheme']): ServerDoc => ({
  ...s,
  scheme,
  // Without encryption there is no certificate to look at; with it, looking is the default.
  tlsVerifyMode: scheme === 'http' ? 'skip' : s.scheme === 'http' ? 'verify' : s.tlsVerifyMode,
});
const LENSES: Lenses = {
  address: {
    get: (s: ServerDoc) => s.address,
    set(s: ServerDoc, value): ServerDoc {
      const place = placeIn(String(value));
      if (!place) return { ...s, address: String(value) };
      return { ...withScheme(s, place.scheme ?? s.scheme), ...place };
    },
    clears: ['port', 'basePath', 'scheme'],
  },
  scheme: {
    get: (s: ServerDoc) => s.scheme,
    set: (s: ServerDoc, value) => withScheme(s, value as ServerDoc['scheme']),
    clears: ['tlsVerifyMode'],
  },
  apiToken: secret('apiToken', keepsToken),
};
export const dressed = (sheet: Sheet<ServerDoc>): Sheet<ServerDoc> => through(sheet, LENSES);

/** Whether a server runs the rules shared from here is kept with those rules, not with it. */
export const followKey = (id: number) => `follow.${id}`;
export const followSheet = (core: Sheet<CoreDoc>, id: number): Sheet =>
  through(core, {
    [followKey(id)]: {
      get: (doc: CoreDoc) => doc.shared.nodeIds.includes(id),
      set: (doc: CoreDoc, on): CoreDoc => {
        const others = doc.shared.nodeIds.filter((one) => one !== id);
        return { ...doc, shared: { ...doc.shared, nodeIds: on ? [...others, id] : others } };
      },
    },
  }) as unknown as Sheet;

/** Where the shared rules stand on a server that follows them. */
export function sharedNow(n: NodeRecord, hash = ''): string {
  if (n.routingError) return L('已拒绝', 'refused');
  if ((n.routingHash ?? '') === hash) return L('已同步', 'in sync');
  return isDown(n) ? L('等待上线', 'waiting for it to come online') : L('同步中', 'syncing');
}
/** Why it would not take them: two reasons are the panel’s own, the rest are in its words. */
export function refusal(n: NodeRecord): string | undefined {
  if (n.routingError === 'unsupported') {
    return L('面板版本过低，请先更新', 'Its panel is too old. Update it first.');
  }
  if (n.routingError === 'forbidden') {
    return L(
      '令牌没有管理规则的权限，请使用“同步并管理服务器”的令牌',
      'The token can’t manage rules. Use a “Sync and manage” token.',
    );
  }
  return n.routingError || undefined;
}

/* ── Checking ─────────────────────────────────────── */
const isNear = (address: string) =>
  /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|::1$|f[cd][\da-f]{2}:|fe80:)/i.test(
    address.trim(),
  );
const isPin = (text: string) => /^([\da-f]{2}:?){32}$/i.test(text) || /^[\w+/-]{43}=?$/.test(text);

/** What is needed before the other server can even be asked for anything. */
export function wayTroubles(s: ServerDoc): Problems {
  const need = L('必填项', 'Required');
  const address = s.address.trim();
  return {
    ...(!address && { address: need }),
    ...(address &&
      /[\s/@?#]/.test(address) && {
        address: L('请输入域名、IP 或完整的 URL', 'Enter a domain, an IP or a full URL'),
      }),
    ...(!(Number.isInteger(s.port) && s.port >= 1 && s.port <= 65535) && {
      port: L(`端口范围：1${NB}到 65535`, 'The port must be 1 to 65535'),
    }),
    ...(isNear(address) &&
      !s.allowPrivateAddress && {
        allowPrivateAddress: L(
          '该地址为内网地址，必须允许内网地址',
          'This is a private address. Private addresses must be allowed.',
        ),
      }),
  };
}
export function serverTroubles(s: ServerDoc): Problems {
  const https = s.scheme === 'https';
  const token = Boolean(s.apiToken.trim()) || (keepsToken(s) && !s.clearApiToken);
  const pin = s.pinnedCertSha256.trim();
  return {
    ...wayTroubles(s),
    ...(!s.name.trim() && { name: L('必填项', 'Required') }),
    ...(!token &&
      !(https && s.tlsVerifyMode === 'mtls') && {
        apiToken:
          s.tokenOf && !keepsToken(s)
            ? L(
                '地址或证书验证已更改，请重新填写令牌',
                'The address or certificate check changed. Enter the token again.',
              )
            : L('请填写令牌', 'Token is required'),
      }),
    ...(https &&
      s.tlsVerifyMode === 'pin' &&
      !isPin(pin) && {
        pinnedCertSha256: pin
          ? L('不是有效的 SHA-256 指纹', 'Not a valid SHA-256 fingerprint')
          : L('请填写指纹，或从服务器获取', 'Enter the fingerprint, or fetch it from the server'),
      }),
  };
}

/* ── Asking the other server ──────────────────────── */
/** The questions are asked before it has a name, which the panel insists on. */
const asked = (s: ServerDoc) => ({ ...bodyOf(s), name: s.name.trim() || s.address.trim() });
export const fetchPin = (s: ServerDoc) => post<string>('/nodes/certFingerprint', asked(s));
export interface FarEntry {
  tag: string;
  remark?: string;
  protocol?: string;
  port?: number;
}
export const fetchEntriesOf = async (s: ServerDoc) =>
  (await json<FarEntry[] | null>('/nodes/inbounds', asked(s), { timeout: 15e3 })) ?? [];
/** For a server already connected: what it has, whether or not it comes over. */
export const useFarEntries = (n: NodeRecord | undefined, enabled: boolean) =>
  useQuery({
    enabled: enabled && Boolean(n),
    queryKey: ['far-entries', n?.id],
    queryFn: () => fetchEntriesOf(docOf(n as NodeRecord)),
    retry: false,
    staleTime: 6e4,
  });

/* ── Saving ───────────────────────────────────────── */
/** Another way out only works once it is stored, so the panel tries it afterwards and keeps it. */
async function isKept(next: ServerDoc, base: ServerDoc): Promise<boolean> {
  if (next.outboundTag === base.outboundTag) return false;
  const { nodes } = await queryClient.fetchQuery({ ...nodeOverviewQuery, staleTime: 0 });
  return nodes.some((n) => n.id === next.id && (n.outboundTag ?? '') === next.outboundTag);
}
async function save(next: ServerDoc, base: ServerDoc): Promise<Saved> {
  try {
    if (same({ ...next, enable: base.enable }, base)) {
      await post(`/nodes/setEnable/${next.id}`, { enable: next.enable });
      return true;
    }
    const bad = serverTroubles(next);
    if (Object.keys(bad).length) return bad;
    await json(`/nodes/update/${next.id}`, bodyOf(next), { timeout: 2e4 });
    return true;
  } catch (e) {
    if (!(await isKept(next, base).catch(() => false))) return why(e);
    return new Done(
      L(`已保存，但无法连接：${why(e)}`, `Saved, but the connection failed: ${why(e)}`),
    );
  } finally {
    await refreshNodes();
  }
}
export function useServerSheet(n: NodeRecord | undefined): Sheet<ServerDoc> | null {
  // Its load and latency change every few seconds; what is edited here does not.
  const text = n ? JSON.stringify(docOf(n)) : '';
  const base = useMemo(() => (text ? (JSON.parse(text) as ServerDoc) : undefined), [text]);
  return useDraft(`server:${n?.id ?? ''}`, base, { name: n ? nodeName(n) : '', save });
}

/** Resolves to its id. Behind an exit the panel has to save it before it can try the way. */
export async function addServer(s: ServerDoc): Promise<{ id: number; trouble?: string }> {
  try {
    const { id } = await json<{ id: number }>('/nodes/add', bodyOf(s), { timeout: 3e4 });
    // Its first look is a few seconds away; asked now, its page opens knowing everything.
    await probeNode(id).catch(() => undefined);
    return { id };
  } catch (e) {
    const all = (await get<NodeRecord[] | null>('/nodes/list').catch(() => null)) ?? [];
    const kept =
      s.outboundTag &&
      all
        .filter((n) => n.name === s.name.trim() && n.address === s.address.trim())
        .find((n) => n.port === s.port);
    if (!kept) throw e;
    return { id: kept.id, trouble: why(e) };
  } finally {
    await refreshNodes();
  }
}
export async function removeServer(id: number) {
  await post(`/nodes/del/${id}`);
  await refreshNodes();
}
