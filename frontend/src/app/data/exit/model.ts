import {
  effectiveVlessFlow,
  formValuesToWirePayload,
  isVisionFlow,
  rawOutboundToFormValues,
} from '@/lib/xray/outbound-form-adapter';
import {
  canEnableOutboundReality,
  canEnableOutboundStream,
  canEnableOutboundTls,
} from '@/lib/xray/protocol-capabilities';
import { upgradeMasks } from '@/lib/xray/mask-settings';
import { multiplexScope } from '@/lib/xray/multiplex';
import {
  hysteriaStreamSlice,
  masqueStreamSlice,
  newProtocolValues,
  newStreamSlice,
  newTlsAlpn,
  streamForProtocol,
} from '@/lib/xray/outbound-form-helpers';
import type { OutboundFormValues } from '@/schemas/forms/outbound-form';
import { seatStreamBlocks } from '@/schemas/protocols/stream/names';

import { getIn, same } from '../../ui/path';
import type { Json } from '../../ui/path';
import { parsedJson } from '../entry/model';
import { NETWORKS } from '../protocols';
import type { Stream } from '../entry/model';
import type { Outbound } from '../exits';

/** An outbound in the words of the form. Turning it back into what the core reads is `rawOf`. */
export interface ExitValues {
  protocol: string;
  tag: string;
  sendThrough: string;
  targetStrategy: string;
  settings: Json;
  streamSettings?: Stream;
  multiplex: Json;
  passthroughSettings?: Json;
}
export interface ExitDoc {
  v: ExitValues;
  /** What the form has no place for, such as the switch, or which VPN server it is. */
  beside: Json;
}

const KNOWN = [
  'tag',
  'protocol',
  'settings',
  'streamSettings',
  'sendThrough',
  'targetStrategy',
  'mux',
];
const beside = (raw: Outbound): Json =>
  Object.fromEntries(Object.entries(raw).filter(([key]) => !KNOWN.includes(key)));

const PROXIES = ['vless', 'vmess', 'trojan', 'shadowsocks', 'http', 'socks'];
/** They connect to one server at an address of its own. */
export const dialsOne = (protocol: string) => [...PROXIES, 'hysteria', 'masque'].includes(protocol);
export const picksNetwork = (protocol: string) => PROXIES.includes(protocol);
export const networksOut = (protocol: string) =>
  picksNetwork(protocol)
    ? Object.keys(NETWORKS).filter((n) => n !== 'xdrive' || protocol === 'vless')
    : [];

/** Every stream says which transport it is, even where the core would have assumed one. */
function wholeStream(protocol: string, stream: Stream | undefined): Stream | undefined {
  if (protocol === 'hysteria' || protocol === 'masque') {
    const fresh = (protocol === 'hysteria' ? hysteriaStreamSlice() : masqueStreamSlice()) as Stream;
    return stream?.network === protocol && stream.security === 'tls'
      ? stream
      : { ...stream, ...fresh, ...pick(stream, `${protocol}Settings`, 'tlsSettings') };
  }
  if (protocol === 'wireguard') return stream && pick(stream, 'sockopt', 'finalmask');
  if (!canEnableOutboundStream({ protocol }) || stream?.network) return stream;
  return {
    security: 'none',
    ...stream,
    ...newStreamSlice('tcp'),
    ...pick(stream, 'tcpSettings'),
  } as Stream;
}
const pick = (from: Stream | undefined, ...keys: string[]): Stream =>
  Object.fromEntries(Object.entries(from ?? {}).filter(([key]) => keys.includes(key)));

export function valuesOf(raw: Outbound): ExitValues {
  const v = rawOutboundToFormValues(structuredClone(raw)) as unknown as ExitValues;
  const stream = wholeStream(v.protocol, v.streamSettings);
  if (stream) seatStreamBlocks(stream);
  const mask = stream?.finalmask;
  return {
    ...v,
    streamSettings:
      mask && typeof mask === 'object'
        ? { ...stream, finalmask: upgradeMasks(mask as Json, 'client') }
        : stream,
  };
}
export const docOf = (raw: Outbound): ExitDoc => ({ v: valuesOf(raw), beside: beside(raw) });
export function rawOf({ v, beside: rest }: ExitDoc): Outbound {
  const wire = formValuesToWirePayload(structuredClone(v) as unknown as OutboundFormValues);
  const { tag, protocol, ...more } = wire as Outbound;
  return { ...(tag ? { tag } : {}), protocol, ...rest, ...more };
}
export const freshValues = (protocol: string): ExitValues => {
  const v = newProtocolValues(protocol) as unknown as ExitValues;
  const stream = wholeStream(protocol, streamForProtocol(protocol, undefined) as Stream);
  return { ...v, streamSettings: Object.keys(stream ?? {}).length ? stream : undefined };
};

const isObject = (v: unknown): v is Json =>
  Boolean(v) && typeof v === 'object' && !Array.isArray(v);
/** What changed from one to the other, put onto a third. */
export function onto(now: unknown, was: unknown, next: unknown): unknown {
  if (same(was, next)) return now;
  if (!isObject(was) || !isObject(next)) return next;
  const from = isObject(now) ? now : {};
  const all = [...new Set([...Object.keys(from), ...Object.keys(was), ...Object.keys(next)])];
  return Object.fromEntries(
    all.map((k) => [k, onto(from[k], was[k], next[k])]).filter(([, v]) => v !== undefined),
  );
}
/** `now` is what the server has at this moment: whatever else has changed on it stays. */
export const changedRaw = (now: Outbound, was: ExitDoc, next: ExitDoc): Outbound =>
  onto(rawOf(docOf(now)), rawOf(was), rawOf(next)) as Outbound;

/* ── What goes with what ──────────────────────────── */
const at = (v: ExitValues, network = v.streamSettings?.network) => ({
  protocol: v.protocol,
  settings: v.settings as { encryption?: string },
  streamSettings: { network, security: v.streamSettings?.security },
});
export const securityOut = (v: ExitValues) => v.streamSettings?.security || 'none';
export function securitiesOut(v: ExitValues, network = v.streamSettings?.network): string[] {
  if (v.protocol === 'hysteria' || v.protocol === 'masque') return ['tls'];
  if (!picksNetwork(v.protocol)) return [];
  return [
    canEnableOutboundReality(at(v, network)) && 'reality',
    canEnableOutboundTls(at(v, network)) && 'tls',
    'none',
  ].filter((s): s is string => Boolean(s));
}
export const flowOf = (v: ExitValues) =>
  v.protocol === 'vless'
    ? effectiveVlessFlow(v.settings as { flow: string; encryption: string }, v.streamSettings)
    : '';
export const isVision = (v: ExitValues) => isVisionFlow(flowOf(v));
/** Which connections it may carry together: every one, only UDP, or none. */
export const togetherOf = (v: ExitValues) =>
  multiplexScope(v.protocol, flowOf(v), v.streamSettings?.network);

const SECURE = ['security', 'tlsSettings', 'realitySettings'];
const withoutLegacyKcp = (mask: unknown) => {
  const now = mask as Json | undefined;
  const udp = (now?.udp as Json[] | undefined)?.filter((m) => m.type !== 'mkcp-legacy');
  return now && udp ? { ...now, udp } : now;
};
/** The same exit over another transport. Back on the server's own, its blocks return untouched. */
export function carryOut(v: ExitValues, network: string, was?: Stream): Stream {
  const now = v.streamSettings ?? {};
  const isBlock = (key: string) => /Settings$/.test(key) && !SECURE.includes(key);
  const front = ['network', 'address', 'port', ...Object.keys({ ...now, ...was }).filter(isBlock)];
  const rest = Object.fromEntries(
    Object.entries(now).filter(([key]) => !front.includes(key) && !SECURE.includes(key)),
  );
  if (was?.network === network) {
    return { ...rest, ...pick(was, ...front, ...SECURE, 'finalmask') };
  }
  const keeps = securitiesOut(v, network).includes(securityOut(v));
  const tls = now.tlsSettings as { alpn?: string[] } | undefined;
  const seed = newTlsAlpn(v.protocol, now.network ?? '');
  const seeded = seed.length > 0 && same(tls?.alpn, seed);
  return {
    ...rest,
    ...(network === 'kcp' ? {} : { finalmask: withoutLegacyKcp(now.finalmask) }),
    ...(keeps ? pick(now, ...SECURE) : { security: 'none' }),
    ...(keeps && tls && seeded
      ? { tlsSettings: { ...tls, alpn: newTlsAlpn(v.protocol, network) } }
      : {}),
    ...(newStreamSlice(network) as Stream),
  };
}
/** The same exit under another encryption. */
export function encryptOut(v: ExitValues, security: string, was?: Stream): Stream {
  const now = v.streamSettings ?? {};
  const rest = Object.fromEntries(Object.entries(now).filter(([key]) => !SECURE.includes(key)));
  if (was && was.network === now.network && (was.security || 'none') === security) {
    return { ...rest, ...pick(was, ...SECURE) };
  }
  if (security === 'tls') {
    const alpn = newTlsAlpn(v.protocol, now.network ?? '');
    return {
      ...rest,
      security,
      tlsSettings: {
        serverName: '',
        alpn,
        fingerprint: '',
        echConfigList: '',
        verifyPeerCertByName: '',
        pinnedPeerCertSha256: '',
      },
    };
  }
  if (security === 'reality') {
    return {
      ...rest,
      security,
      realitySettings: {
        publicKey: '',
        fingerprint: 'chrome',
        serverName: '',
        shortId: '',
        spiderX: '',
        mldsa65Verify: '',
      },
    };
  }
  return { ...rest, security: 'none' };
}

/** The exit it goes through first, if any. */
export const viaOf = (raw: Outbound) =>
  String(getIn(parsedJson(raw.streamSettings), 'sockopt.dialerProxy') ?? '');
