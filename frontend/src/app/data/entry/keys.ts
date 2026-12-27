import { vlessEncryptionAuthKind } from '@/lib/xray/vless-encryption';
import type { VlessAuthKind } from '@/lib/xray/vless-encryption';
import type { RealityScanResult } from '@/generated/types';
import { HttpUtil } from '@/utils';

import { get, json, post, Refused } from '../../api';
import type { Address, KeyPair } from './model';

/* ── Made by the server ───────────────────────────── */
export const newPair = () => get<KeyPair>('/server/getNewX25519Cert');
export const newSeal = () => get<{ seed: string; verify: string }>('/server/getNewmldsa65');
export const newEch = (sni: string) =>
  post<{ echServerKeys: string; echConfigList: string }>('/server/getNewEchCert', { sni });

interface VlessKind {
  id?: string;
  label: string;
  decryption: string;
  encryption: string;
}
export const VLESS_KINDS: Record<VlessAuthKind, string> = {
  x25519: 'X25519',
  x25519_xorpub: 'X25519 · xorpub',
  x25519_random: 'X25519 · random',
  mlkem768: 'ML-KEM-768',
  mlkem768_xorpub: 'ML-KEM-768 · xorpub',
  mlkem768_random: 'ML-KEM-768 · random',
};
/** Both halves of a fresh VLESS encryption of this kind. */
export async function newVless(kind: VlessAuthKind) {
  const { auths } = await get<{ auths: VlessKind[] | null }>('/server/getNewVlessEnc');
  const found = (auths ?? []).find(
    (a) => a.id === kind || vlessEncryptionAuthKind(a.encryption) === kind,
  );
  if (!found) throw new Refused('');
  return { decryption: found.decryption, encryption: found.encryption };
}

/* ── Certificates ─────────────────────────────────── */
export interface CertFiles {
  cert: string;
  key: string;
}
/** The certificate the panel itself is served with, on whichever server this lives. */
export async function panelCert(nodeId?: number | null): Promise<CertFiles> {
  const at = nodeId
    ? await get<{ webCertFile?: string; webKeyFile?: string }>(`/nodes/webCert/${nodeId}`)
    : await get<{ webCertFile?: string; webKeyFile?: string }>('/server/getWebCertFiles');
  return { cert: at.webCertFile ?? '', key: at.webKeyFile ?? '' };
}
/** The fingerprint of a certificate, from its file or from its text. */
export const pinsOf = (certFile: string, certContent: string) =>
  post<string[]>('/server/getCertHash', { certFile, certContent });

/** `inside` says the address is on a private network, which has to be allowed first. */
export async function pinsOnline(
  server: string,
  sni: string,
  allowPrivate = false,
): Promise<{ pins: string[] } | { inside: true }> {
  const msg = await HttpUtil.post<string[] | { privateTarget?: boolean }>(
    '/panel/api/server/getRemoteCertHash',
    { server, sni, allowPrivate },
  );
  if (msg.success) return { pins: (msg.obj as string[] | null) ?? [] };
  if (!allowPrivate && (msg.obj as { privateTarget?: boolean } | null)?.privateTarget) {
    return { inside: true };
  }
  throw new Refused(msg.reason);
}
export const mergePins = (had: string[], more: string[]) => [...new Set([...had, ...more])];

/* ── A site to pass for ───────────────────────────── */
export type Site = RealityScanResult;
export const scanSites = async (targets: string) =>
  (await post<Site[] | null>('/server/scanRealityTargets', targets ? { targets } : undefined, {
    timeout: 60e3,
  })) ?? [];
export const scanSite = (target: string, sni = '', xver = 0, allowPrivate = false) =>
  post<Site>('/server/scanRealityTarget', { target, sni, xver, allowPrivate }, { timeout: 30e3 });
export const testSpare = (target: string) => json<Site>('/realityWatch/test', { target });
export const switchSite = (id: number, target: string) =>
  json(`/realityWatch/switch/${id}`, { target });

const MAX_SPARES = 10;
export const spareOf = (target: string) => {
  const t = target.trim().toLowerCase();
  return !t || /:\d+$/.test(t) ? t : `${t}:443`;
};
/** The list with one more in it, unless it is there, is the site in use, or the list is full. */
export function addSpare(spares: string[], target: string, current: string): string[] {
  const t = spareOf(target);
  if (!t || spares.includes(t) || t === spareOf(current) || spares.length >= MAX_SPARES) {
    return spares;
  }
  return [...spares, t];
}

/** Where to read the certificate of an address from, if it leads to a single one. */
export function certTarget(host: Address, fallback: string, port: number) {
  const [first = ''] = host.hosts;
  if (host.hosts.length > 1 || first.includes('/') || (host.snis ?? []).length > 1) return null;
  const at = first || fallback;
  if (!at) return null;
  const withPort = /:\d+$/.test(at.replace(/^\[.*\]/, '')) || /\]:\d+$/.test(at);
  return { server: withPort ? at : `${at}:${host.port || port}`, sni: host.snis?.[0] ?? '' };
}
