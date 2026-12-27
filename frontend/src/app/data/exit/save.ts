import { AmneziaWGOutboundSettingsSchema } from '@/schemas/protocols/outbound';
import { OutboundFormSchema } from '@/schemas/forms/outbound-form';
import {
  MAX_OPENVPN_PROFILE_BYTES,
  normalizeOpenVPNServerName,
} from '@/schemas/protocols/outbound/openvpn';
import { isCertPinList } from '@/schemas/protocols/security/tls';
import { parseDynamicEch } from '@/lib/xray/ech-presets';
import { BALANCER_LOOPBACK_PREFIX } from '@/lib/xray/outbound-availability';
import { propagateOutboundTagRename } from '@/lib/xray/template-edits';

import { keys } from '@/api/queryKeys';
import { queryClient } from '@/queryClient';
import type { XrayConfigPayload } from '@/schemas/xray';

import { why } from '../../api';
import { L, NB } from '../../ui/lang';
import { getIn } from '../../ui/path';
import type { Json } from '../../ui/path';
import type { Problems, Saved } from '../../ui/sheet';
import {
  added,
  beyond,
  crowded,
  isRange,
  must,
  notRange,
  only,
  stray,
  textOf,
  under,
  whole,
} from '../checks';
import type { Findings } from '../checks';
import { amend } from '../core';
import type { CoreDoc } from '../core';
import { said, troublesIn } from '../entry/save';
import { groupsIn, outboundsIn } from '../exits';
import { lineTroubles } from '../line';
import { withTwins } from '../reshape';
import { many } from '../rules';
import { changedRaw, dialsOne, isVision, securityOut, togetherOf } from './model';
import type { ExitDoc, ExitValues } from './model';
import { ownTroubles } from './own';

const size = (text: unknown) => new TextEncoder().encode(String(text ?? '')).length;

function openvpnTroubles(s: Json): Findings {
  const text = String(s.profile ?? '');
  const signed = `${String(s.username ?? '')}${String(s.password ?? '')}`;
  return {
    profile:
      (!text.trim() && must()) ||
      (size(text) > MAX_OPENVPN_PROFILE_BYTES &&
        L('内容过大，最大 128 KB', 'Too large. The limit is 128 KB.')),
    password:
      (Boolean(s.username) !== Boolean(s.password) &&
        L(
          '用户名和密码须同时填写或同时留空',
          'Enter both the username and the password, or neither',
        )) ||
      ((size(s.username) > 255 || size(s.password) > 255 || /[\0\r\n]/.test(signed)) &&
        L('内容过长或包含换行', 'Too long, or contains a line break')),
    serverName:
      !normalizeOpenVPNServerName(String(s.serverName ?? '')).valid &&
      L('名称不能包含空格', 'The name can’t contain spaces'),
  };
}

const INNER = whole(0, 32767);

/** What keeps the core from taking it, each beside the row it is about. */
export function exitTroubles({ v }: ExitDoc, taken: readonly string[]): Problems {
  const s = v.settings;
  const at = (path: string) => getIn(v, path);
  const empty = (path: string) => !String(at(path) ?? '').trim() && must();
  const bad: Findings = {};
  const tag = v.tag.trim();
  bad['v.tag'] =
    (!tag && L('请填写名称', 'Name is required')) ||
    (tag.startsWith(BALANCER_LOOPBACK_PREFIX) &&
      L('以 _bl_ 开头的名称由面板保留', 'Names starting with _bl_ are reserved')) ||
    (taken.includes(tag) && L('名称已存在', 'Name already in use'));
  if (dialsOne(v.protocol)) {
    bad['v.settings.address'] = empty('settings.address');
    const port = Number(s.port);
    bad['v.settings.port'] =
      !(Number.isInteger(port) && port >= 1 && port <= 65535) &&
      L(`端口范围：1${NB}到 65535`, 'The port must be 1 to 65535');
  }
  if (['vless', 'vmess'].includes(v.protocol)) bad['v.settings.id'] = empty('settings.id');
  if (['trojan', 'shadowsocks'].includes(v.protocol)) {
    bad['v.settings.password'] = empty('settings.password');
  }
  if (v.protocol === 'loopback') bad['v.settings.inboundTag'] = empty('settings.inboundTag');
  if (v.protocol === 'openvpn') {
    for (const [key, text] of Object.entries(openvpnTroubles(s))) bad[`v.settings.${key}`] = text;
  }
  if (['wireguard', 'amneziawg'].includes(v.protocol)) {
    bad['v.settings.secretKey'] = empty('settings.secretKey');
    const peers = (s.peers as Json[] | undefined) ?? [];
    bad['v.settings.peers'] =
      !peers.length && L('至少需要一个对端', 'At least one peer is required');
    peers.forEach((_, i) => {
      for (const key of ['endpoint', 'publicKey']) {
        bad[`v.settings.peers.${i}.${key}`] = empty(`settings.peers.${i}.${key}`);
      }
    });
  }
  if (v.protocol === 'amneziawg') {
    const { success, error } = AmneziaWGOutboundSettingsSchema.safeParse({
      ...s,
      mtu: s.mtu ?? 0,
      listenPort: s.listenPort ?? 0,
    });
    if (!success) Object.assign(bad, troublesIn(error.issues, 'v.settings'));
  }
  const warp = 'streamSettings.masqueSettings.warp';
  if (at(warp)) {
    for (const key of ['privateKey', 'publicKey'])
      bad[`v.${warp}.${key}`] = empty(`${warp}.${key}`);
    const given = many(at(`${warp}.address`));
    bad[`v.${warp}.address`] =
      (!given.length && must()) || stray(given, isRange, notRange) || crowded(given);
  }
  if (isVision(v)) {
    const seed = (s.testseed as unknown[] | undefined) ?? [];
    bad['v.settings.testseed'] =
      seed.length > 0 &&
      // The core draws at random below the second and the fourth.
      (seed.length !== 4 || seed.some((n, i) => !Number.isInteger(n) || Number(n) < i % 2)) &&
      L(
        '需要 4 个用逗号分隔的数字，第 2 个和第 4 个不能为 0',
        'Four numbers separated by commas. The second and fourth can’t be 0.',
      );
  }
  const from = textOf(v.sendThrough);
  bad['v.sendThrough'] =
    !['', 'origin', 'srcip'].includes(from) && !isRange(from) && notRange(from);
  const scope = togetherOf(v);
  if (scope && v.multiplex.enabled) {
    const limits = { xudpMaxInnerConns: INNER, ...(scope === 'all' && { maxInnerConns: INNER }) };
    Object.assign(bad, under('v.multiplex', beyond(v.multiplex, limits)));
  }
  for (const [key, text] of Object.entries({ ...ownTroubles(v), ...streamTroubles(v) })) {
    bad[key] ||= text;
  }
  const parsed = OutboundFormSchema.safeParse(v);
  if (!parsed.success) {
    for (const [key, text] of Object.entries(troublesIn(parsed.error.issues, 'v')))
      bad[key] ||= text;
  }
  return only(bad);
}

function streamTroubles(v: ExitValues): Findings {
  const stream = v.streamSettings;
  if (!stream) return {};
  const key = 'v.streamSettings';
  const at = (path: string) => String(getIn(stream, path) ?? '');
  const bad: Findings = lineTroubles(stream as Json, key);
  if (securityOut(v) === 'reality') {
    bad[`${key}.realitySettings.publicKey`] = !at('realitySettings.publicKey').trim() && must();
  }
  if (securityOut(v) === 'tls') {
    const pins = at('tlsSettings.pinnedPeerCertSha256');
    bad[`${key}.tlsSettings.pinnedPeerCertSha256`] =
      pins !== '' && !isCertPinList(pins) && said({ message: 'pinnedSha256Invalid', path: [] });
    const ech = at('tlsSettings.echConfigList');
    bad[`${key}.tlsSettings.echConfigList`] =
      ech.includes('+') &&
      ech.includes('://') &&
      !parseDynamicEch(ech) &&
      L(
        '需要一个域名，以及一个以 https://、h2c:// 或 udp:// 开头的 DNS 地址',
        'Requires a domain and a DNS address starting with https://, h2c:// or udp://',
      );
    const own = (getIn(stream, 'tlsSettings.certificates') as Json[] | undefined) ?? [];
    own.forEach((c, i) => {
      const text = Array.isArray(c.certificate) ? c.certificate.join('') : c.certificateFile;
      const row = Array.isArray(c.certificate) ? 'certificate' : 'certificateFile';
      bad[`${key}.tlsSettings.certificates.${i}.${row}`] = !String(text ?? '').trim() && must();
    });
  }
  return bad;
}

/** The names others already go by. */
export const namesIn = (doc: CoreDoc, outside: readonly string[], but?: string): string[] =>
  [
    ...outboundsIn(doc.xray).map((o) => String(o.tag ?? '')),
    ...groupsIn(doc.xray).map((g) => g.tag),
    ...outside,
  ].filter((t) => t && t !== but);

/** Where an exit or a group went when its name changed, so its old address still leads to it. */
const moved = new Map<string, string>();
export const movedTo = (id: string) => moved.get(id);
export function moves(from: string, to: string) {
  moved.set(from, to);
  moved.delete(to);
}

export const placeIn = (doc: CoreDoc, id: string) =>
  id.startsWith('@')
    ? Number(id.slice(1))
    : outboundsIn(doc.xray).findIndex((o) => String(o.tag ?? '') === id);

export function rename(doc: CoreDoc, from: string, to: string) {
  if (!from || from === to) return;
  withTwins(doc, () => propagateOutboundTagRename(doc.xray, from, to));
}

/** What runs besides the template: subscriptions, and users who lend their own connection. */
export function outsideTags(): string[] {
  const data = queryClient.getQueryData<XrayConfigPayload>(keys.xray.config());
  return [...(data?.subscriptionOutboundTags ?? []), ...(data?.runningReverseTags ?? [])];
}
export const saverOf =
  (id: string) =>
  async (next: ExitDoc, base: ExitDoc): Promise<Saved> => {
    let bad: Problems = {};
    try {
      await amend((doc) => {
        const i = placeIn(doc, id);
        const all = outboundsIn(doc.xray);
        if (!all[i]) throw new Error(L('该出站已不存在', 'This outbound no longer exists'));
        const taken = namesIn(doc, outsideTags(), base.v.tag);
        bad = added(exitTroubles(next, taken), exitTroubles(base, taken));
        if (Object.keys(bad).length) throw new Error('');
        const tag = next.v.tag.trim();
        all[i] = changedRaw(all[i], base, { ...next, v: { ...next.v, tag } });
        rename(doc, base.v.tag, tag);
        // Known before the list is read again: the page looks for its exit the moment it is.
        if (tag && tag !== id) moves(id, tag);
      });
    } catch (e) {
      return Object.keys(bad).length ? bad : why(e);
    }
    return true;
  };

const REMOTE = /^\s*remote\s+(\S+)/m;
/** Left empty, the name follows from what it is. */
export function nameFor(v: ExitValues): string {
  const typed = v.tag.trim();
  if (typed) return typed;
  const { address, profile, peers } = v.settings as {
    address?: unknown;
    profile?: string;
    peers?: { endpoint?: string }[];
  };
  const host =
    typeof address === 'string'
      ? address.trim()
      : (REMOTE.exec(profile ?? '')?.[1] ??
        peers?.[0]?.endpoint?.replace(/:\d+$/, '').replace(/^\[|\]$/g, ''));
  return host || ({ freedom: 'direct', blackhole: 'blocked' }[v.protocol] ?? v.protocol);
}
