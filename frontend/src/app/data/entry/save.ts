import { parseDynamicEch } from '@/lib/xray/ech-presets';
import { keys } from '@/api/queryKeys';
import { splitHostEntry } from '@/lib/hosts/host-port';
import { formValuesToWirePayload } from '@/lib/xray/inbound-form-adapter';
import {
  validateRealityClientVer,
  validateRealityMaxClientVer,
  validateRealityTarget,
} from '@/lib/xray/stream-wire-normalize';
import type { InboundTagChangeCheck } from '@/generated/types';
import { queryClient } from '@/queryClient';
import { InboundFormSchema } from '@/schemas/forms/inbound-form';
import type { InboundFormValues } from '@/schemas/forms/inbound-form';
import { isCertPinList } from '@/schemas/protocols/security/tls';

import { json, post, why } from '../../api';
import { L, NB } from '../../ui/lang';
import type { Pair } from '../../ui/lang';
import { getIn, same } from '../../ui/path';
import type { Json } from '../../ui/path';
import type { Problems, Saved } from '../../ui/sheet';
import { added, beyond, must, only, under, whole } from '../checks';
import type { Findings, Limits } from '../checks';
import type { Entry } from '../entries';
import { jsonTrouble } from '../json';
import { lineTroubles } from '../line';
import { maskTroubles } from '../masks';
import { refreshPeople } from '../people';
import type { Person } from '../people';
import { entryName } from '../protocols';
import { bySocket, carriers, portHolder, securityOf, takesFalls } from './model';
import type { Address, EntryDoc, Fall, Values } from './model';
import { ownTroubles } from './own';

/** What the checks shared with the rest of the code call their findings, in our words. */
const SAYS: Record<string, Pair> = {
  realityTargetRequired: [
    '请输入目标网站，如 www.example.com:443',
    'Enter the target, such as www.example.com:443',
  ],
  realityTargetNeedsPort: ['缺少端口，示例：:443', 'The port is missing, such as :443'],
  realityTargetInvalidPort: [`端口范围：1${NB}到 65535`, 'The port must be 1 to 65535'],
  clientVerInvalid: ['格式：26.10.21，每段不超过 255', 'Format: 26.10.21, each part up to 255'],
  maxClientVerBelowMin: ['不能低于最低版本', 'Can’t be lower than the minimum version'],
  tlsCertificateRequired: ['请填写证书', 'Certificate is required'],
  tlsPrivateKeyRequired: ['请填写私钥', 'Private key is required'],
  tlsServerCertificateRequired: [
    '至少需要一张用于加密的证书',
    'At least one certificate must be for encryption',
  ],
  h2MaxFrameSizeInvalid: [`范围：16384${NB}到 16777215`, 'Must be 16384 to 16777215'],
  pinnedSha256Invalid: [
    `指纹为 64${NB}位十六进制，多个用逗号分隔`,
    'A pin is 64 hexadecimal digits. Separate several with commas.',
  ],
  'Separate download is incompatible with stream-one.': [
    'stream-one 不支持单独设置下载线路',
    'stream-one doesn’t support a separate download connection',
  ],
  'Select XHTTP for the download transport.': [
    '下载线路必须使用 XHTTP',
    'The download connection must use XHTTP',
  ],
  'Enter a download address.': ['请填写下载地址', 'Download address is required'],
  'Enter a port from 1 to 65535.': [`端口范围：1${NB}到 65535`, 'The port must be 1 to 65535'],
  'Select none, TLS or REALITY.': ['请选择加密方式', 'Choose an encryption method'],
  'Enter a 32-byte unpadded base64url REALITY public key.': [
    `公钥长度应为 43${NB}个字符`,
    'The public key must be 43 characters long',
  ],
  'Enter up to 8 hexadecimal bytes.': [
    `最多 16${NB}位十六进制，位数须为偶数`,
    'Up to 16 hexadecimal digits, in pairs',
  ],
};
interface Issue {
  code?: string;
  message: string;
  path: PropertyKey[];
  origin?: string;
  minimum?: number | bigint;
  maximum?: number | bigint;
  expected?: string;
}
/** One finding of a schema, as a sentence next to the row it is about. */
export function said(issue: Issue): string {
  const own = SAYS[issue.message];
  if (own) return L(...own);
  const number = issue.origin === 'number' || issue.origin === 'int';
  if (issue.code === 'too_small' && number) {
    return L(`不能小于 ${issue.minimum}`, `Can’t be less than ${issue.minimum}`);
  }
  if (issue.code === 'too_big' && number) {
    return L(`不能大于 ${issue.maximum}`, `Can’t be more than ${issue.maximum}`);
  }
  if (issue.code === 'too_big') {
    return L(`最多 ${issue.maximum}${NB}个字符`, `At most ${issue.maximum} characters`);
  }
  if (issue.code === 'too_small') return must();
  if (issue.code === 'invalid_type') {
    if (issue.expected === 'number' || issue.expected === 'int') {
      return L('请输入数字', 'Enter a number');
    }
    if (issue.expected === 'record' || issue.expected === 'object') {
      return L('JSON 不完整', 'Incomplete JSON');
    }
    return must();
  }
  return L('值无效', 'Invalid value');
}
/** Every finding, kept under the path of its row. A list row also gets what its items got. */
export function troublesIn(issues: Issue[], prefix: string): Problems {
  const bad: Problems = {};
  for (const issue of issues) {
    const path = issue.path.map(String);
    const text = said(issue);
    bad[[prefix, ...path].filter(Boolean).join('.')] ??= text;
    if (/^\d+$/.test(path.at(-1) ?? '')) {
      bad[[prefix, ...path.slice(0, -1)].filter(Boolean).join('.')] ??= text;
    }
  }
  return bad;
}
const told = (key: string | undefined) => (key ? L(...(SAYS[key] ?? [key, key])) : undefined);

const STREAM = 'v.streamSettings';
const isAddress = (text: string) =>
  !/[\s/?#@]|:\/\//.test(text) &&
  (/^\[[\da-f:.]+\]$/i.test(text) || /^[\da-f:.]+$/i.test(text) || /^[^:[\]]+$/.test(text));

function streamTroubles(v: Values): Problems {
  const stream = v.streamSettings;
  if (!stream) return {};
  const at = (path: string) => String(getIn(stream, path) ?? '');
  const bad: Findings = lineTroubles(stream as Json, STREAM);
  if (securityOf(v) === 'reality') {
    const key = `${STREAM}.realitySettings`;
    const low = at('realitySettings.minClientVer');
    const high = at('realitySettings.maxClientVer');
    bad[`${key}.target`] = told(validateRealityTarget(at('realitySettings.target')));
    bad[`${key}.minClientVer`] = told(validateRealityClientVer(low));
    bad[`${key}.maxClientVer`] = told(
      validateRealityClientVer(high) ?? validateRealityMaxClientVer(high, low),
    );
    bad[`${key}.privateKey`] = !at('realitySettings.privateKey') && must();
    if (v.protocol === 'shadowsocks' && v.settings.network !== 'tcp') {
      bad['v.settings.network'] = L(
        '使用 REALITY 时仅支持 TCP',
        'Only TCP is supported with REALITY',
      );
    }
  }
  if (securityOf(v) === 'tls') {
    const ech = at('tlsSettings.settings.echConfigList');
    bad[`${STREAM}.tlsSettings.ech.name`] =
      ech.includes('+') &&
      !parseDynamicEch(ech) &&
      L(
        '需要一个域名，以及一个以 https://、h2c:// 或 udp:// 开头的 DNS 地址',
        'Requires a domain and a DNS address starting with https://, h2c:// or udp://',
      );
    const pins = getIn(stream, 'tlsSettings.settings.pinnedPeerCertSha256');
    bad[`${STREAM}.tlsSettings.settings.pinnedPeerCertSha256`] =
      Array.isArray(pins) && !isCertPinList(pins.join(',')) && told('pinnedSha256Invalid');
  }
  if (stream.network === 'xdrive') {
    const service = at('xdriveSettings.service');
    const secrets = (getIn(stream, 'xdriveSettings.secrets') as string[] | undefined) ?? [];
    const need = service === 'google-drive' ? 3 : service === 's3' ? 2 : 0;
    const missing = Array.from({ length: need }).some((_, i) => !secrets[i]);
    bad[`${STREAM}.xdriveSettings.secrets`] =
      missing && L('以上均为必填项', 'All of these are required');
    bad[`${STREAM}.xdriveSettings.remoteFolder`] =
      !at('xdriveSettings.remoteFolder').trim() && must();
    bad[`${STREAM}.xdriveSettings.s3.bucket`] =
      service === 's3' && !at('xdriveSettings.s3.bucket') && must();
  }
  return only(bad);
}

function fallTroubles(falls: Fall[]): Problems {
  const bad: Problems = {};
  falls.forEach((f, i) => {
    if (f.path && !f.path.startsWith('/')) {
      bad[`falls.${i}.path`] = L('路径必须以 / 开头', 'The path must start with /');
    }
  });
  return bad;
}
/** How many connections one of them may carry; -1 leaves it out of that. */
const MUX: Limits = { concurrency: whole(-1, 1024), xudpConcurrency: whole(-1, 1024) };
const JSON_TEXT = ['muxParams', 'sockoptParams', 'finalMask'] as const;
function addressTroubles(hosts: Address[]): Problems {
  const bad: Problems = {};
  const seen = new Set<string>();
  hosts.forEach((h, i) => {
    const at = `hosts.${i}`;
    if (h.hosts.some((host) => host.includes('/'))) {
      Object.assign(bad, under(at, beyond(h, { randomCount: whole(1, 100, 0) })));
    }
    for (const host of h.hosts) {
      const key = host.trim().toLowerCase();
      if (key && seen.has(key)) {
        bad[`${at}.hosts`] = L(`“${host}”重复`, `“${host}” is duplicated`);
      }
      seen.add(key);
    }
    if (!Number.isInteger(h.port ?? 0) || (h.port ?? 0) < 0 || (h.port ?? 0) > 65535) {
      bad[`${at}.port`] = L(`端口范围：1${NB}到 65535`, 'Ports must be 1 to 65535');
    }
    if ((h.remark ?? '').length > 256) {
      bad[`${at}.remark`] = L(`最多 256${NB}个字符`, 'At most 256 characters');
    }
    if ((h.serverDescription ?? '').length > 64) {
      bad[`${at}.serverDescription`] = L(`最多 64${NB}个字符`, 'At most 64 characters');
    }
    const tags = h.tags ?? [];
    if (tags.length > 10 || tags.some((t) => !/^[A-Z0-9_:]{1,36}$/.test(t))) {
      bad[`${at}.tags`] = L(
        `最多 10${NB}个，仅限大写字母、数字、下划线和冒号`,
        'Up to 10, using only uppercase letters, digits, underscores and colons',
      );
    }
    if (h.vlessRoute && !(/^\d{1,5}$/.test(h.vlessRoute) && Number(h.vlessRoute) <= 65535)) {
      bad[`${at}.vlessRoute`] = L(`范围：0${NB}到 65535`, 'Must be 0 to 65535');
    }
    if (!isCertPinList((h.pinnedPeerCertSha256 ?? []).join(','))) {
      bad[`${at}.pinnedPeerCertSha256`] = L(...SAYS['pinnedSha256Invalid']);
    }
    for (const key of JSON_TEXT) {
      if (!h[key]) continue;
      const broken = jsonTrouble(h[key], true);
      if (broken) {
        bad[`${at}.${key}`] = broken;
        continue;
      }
      const value = JSON.parse(h[key]) as Json;
      if (key === 'finalMask') Object.assign(bad, maskTroubles(value, `${at}.finalMask`));
      if (key === 'muxParams') Object.assign(bad, under(`${at}.${key}`, beyond(value, MUX)));
    }
  });
  return bad;
}

export interface Around {
  /** Missing for an entrance that does not exist yet. */
  id?: number;
  entries: Entry[];
  people: Person[];
  /** Ports the panel itself listens on. */
  own?: number[];
}

export function portTrouble(v: Values, { entries, id, own }: Around): string | undefined {
  const socket = bySocket(v.listen);
  if (!Number.isInteger(v.port) || v.port < (socket ? 0 : 1) || v.port > 65535) {
    return L(`端口范围：1${NB}到 65535`, 'Ports must be 1 to 65535');
  }
  if (!socket && !v.nodeId && own?.includes(v.port) && carriers(v).includes('tcp')) {
    return L(`端口 ${v.port} 已被面板占用`, `Port ${v.port} is used by the panel`);
  }
  const holder = portHolder(v, entries, id);
  return holder
    ? L(
        `端口 ${v.port} 已被“${entryName(holder)}”占用`,
        `Port ${v.port} is used by “${entryName(holder)}”`,
      )
    : undefined;
}

const coreTroubles = (v: Values) => ({ ...streamTroubles(v), ...ownTroubles(v) });
/** Looks everything over before anything is sent. `was` is how the server already has it. */
export function troublesOf(doc: EntryDoc, around: Around, was?: Values) {
  const { v } = doc;
  const parsed = InboundFormSchema.safeParse(v);
  const bad = only({
    ...(parsed.success ? {} : troublesIn(parsed.error.issues as unknown as Issue[], 'v')),
    ...added(coreTroubles(v), was ? coreTroubles(was) : {}),
    'v.port': portTrouble(v, around),
    'v.shareAddr':
      v.shareAddrStrategy === 'custom' &&
      !isAddress(v.shareAddr.trim()) &&
      L('请输入域名或 IP，不含端口和路径', 'Enter a domain or IP without a port or path'),
    ...(takesFalls(v) ? fallTroubles(doc.falls) : {}),
    ...addressTroubles(doc.hosts),
  });
  return { bad, wire: parsed.success ? parsed.data : undefined };
}

async function tagTrouble(id: number, tag: string): Promise<string | undefined> {
  const check = await json<InboundTagChangeCheck>('/inbounds/checkTag', {
    inboundId: id,
    newTag: tag,
  });
  if (check.valid) return undefined;
  return check.reason === 'too-long'
    ? L(`标签最长 128${NB}字节`, 'A tag is at most 128 bytes')
    : L('标签已存在', 'Tag already in use');
}

function payloadOf(v: Values, wire: InboundFormValues) {
  const payload = formValuesToWirePayload(wire, { omitClients: true });
  // Telegram opens the link itself, so it always carries the address the server listens on.
  const share = v.protocol === 'mtproto' ? 'listen' : payload.shareAddrStrategy;
  return {
    ...payload,
    tag: v.tag.trim(),
    remark: v.remark.trim(),
    listen: v.listen.trim(),
    shareAddrStrategy: share,
    shareAddr: share === 'custom' ? v.shareAddr.trim() : '',
  };
}

const saveFalls = (id: number, falls: Fall[]) =>
  json(`/inbounds/${id}/fallbacks`, {
    fallbacks: falls
      .filter((f) => f.childId || f.dest.trim())
      .map((f, sortOrder) => ({ ...f, childId: f.childId ?? 0, sortOrder })),
  });

/** An address without a name goes by the address itself; the server insists on one. */
const named = (h: Address, v: Values): Address => ({
  ...h,
  remark: h.remark?.trim() || splitHostEntry(h.hosts[0] ?? '').address || entryName(v),
  sni: h.snis?.[0] ?? '',
});
async function saveAddresses(id: number, next: Address[], was: Address[], v: Values) {
  const kept = new Set(next.map((h) => h.groupId));
  for (const h of was) {
    if (kept.has(h.groupId)) continue;
    // The same address may serve other entrances, which keep it.
    const others = h.inboundIds.filter((i) => i !== id);
    if (others.length) await json(`/hosts/update/${h.groupId}`, { ...h, inboundIds: others });
    else await post(`/hosts/del/${h.groupId}`);
  }
  const before = new Map(was.map((h) => [h.groupId, h]));
  const order: string[] = [];
  for (const h of next) {
    const old = h.groupId ? before.get(h.groupId) : undefined;
    if (!old) {
      const made = await json<Address>('/hosts/add', { ...named(h, v), inboundIds: [id] });
      order.push(made.groupId);
      continue;
    }
    if (!same(h, old)) await json(`/hosts/update/${h.groupId}`, named(h, v));
    order.push(h.groupId);
  }
  const natural = [...was.map((h) => h.groupId).filter((g) => kept.has(g))];
  const fresh = order.filter((g) => !before.has(g));
  if (!same(order, [...natural, ...fresh])) await json('/hosts/reorder', { ids: order });
}

async function saveWho(id: number, next: number[], was: number[], people: Person[]) {
  const emails = (ids: number[]) => people.filter((p) => ids.includes(p.id)).map((p) => p.email);
  const join = emails(next.filter((p) => !was.includes(p)));
  const leave = emails(was.filter((p) => !next.includes(p)));
  if (join.length) await json('/clients/bulkAttach', { emails: join, inboundIds: [id] });
  if (leave.length) await json('/clients/bulkDetach', { emails: leave, inboundIds: [id] });
}

export const refreshAll = () =>
  Promise.all([
    refreshPeople(),
    queryClient.invalidateQueries({ queryKey: keys.hosts.root() }),
    queryClient.invalidateQueries({ queryKey: keys.inbounds.root() }),
  ]);

const isReality = (v: Values) => securityOf(v) === 'reality';

export async function saveEntry(
  next: EntryDoc,
  was: EntryDoc,
  around: Around & { id: number },
): Promise<Saved> {
  const { id, people } = around;
  const { bad, wire } = troublesOf(next, around, was.v);
  const { v } = next;
  try {
    if (v.tag.trim() && v.tag !== was.v.tag) {
      const tag = await tagTrouble(id, v.tag.trim());
      if (tag) bad['v.tag'] = tag;
    }
    if (Object.keys(bad).length || !wire) return bad;
    if (!same(v, was.v)) {
      const drops = was.falls.length > 0 && !takesFalls(v);
      await json(`/inbounds/update/${id}${drops ? '?clearFallbacks=true' : ''}`, {
        ...payloadOf(v, wire as InboundFormValues),
      });
    }
    if (takesFalls(v) && !same(next.falls, was.falls)) await saveFalls(id, next.falls);
    if (!same(next.hosts, was.hosts)) await saveAddresses(id, next.hosts, was.hosts, v);
    if (isReality(v) && !same(next.watch, was.watch)) {
      await json(`/realityWatch/save/${id}`, next.watch);
    }
    if (!same(next.who, was.who)) await saveWho(id, next.who, was.who, people);
  } catch (e) {
    void refreshAll();
    return why(e);
  }
  await refreshAll();
  return true;
}

/** Opens a new entrance. `left` says what did not make it in after the entrance itself did. */
export async function openEntry(
  doc: EntryDoc,
  around: Around,
): Promise<{ bad: Problems } | { id: number; left?: string }> {
  const { bad, wire } = troublesOf(doc, around);
  if (Object.keys(bad).length || !wire) return { bad };
  const { v } = doc;
  const { id } = await json<{ id: number }>(
    '/inbounds/add',
    payloadOf(v, wire as InboundFormValues),
  );
  let left: string | undefined;
  try {
    if (takesFalls(v) && doc.falls.length) await saveFalls(id, doc.falls);
    if (doc.hosts.length) await saveAddresses(id, doc.hosts, [], v);
    if (isReality(v) && (doc.watch.auto || doc.watch.spares.length)) {
      await json(`/realityWatch/save/${id}`, doc.watch);
    }
    if (doc.who.length) await saveWho(id, doc.who, [], around.people);
  } catch (e) {
    left = why(e);
  }
  await refreshAll();
  return { id, left };
}
