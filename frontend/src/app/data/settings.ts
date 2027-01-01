import { keys } from '@/api/queryKeys';
import { PanelRestartSchema } from '@/generated/zod';
import { panelUrlAfterRestart } from '@/lib/settings/restart-url';
import { normalizePath } from '@/lib/settings/uri-path';
import { queryClient } from '@/queryClient';
import { PromiseUtil } from '@/utils';

import { post, Refused, why } from '../api';
import { L } from '../ui/lang';
import type { Pair } from '../ui/lang';
import { getIn, same, setIn } from '../ui/path';
import { Done, forget, through, useDraft } from '../ui/sheet';
import type { Lens, Lenses, Saved, Sheet } from '../ui/sheet';
import { tell } from '../ui/view';
import { entriesQuery } from './entries';
import { secondsOf } from './exit/group';
import { HAPP_LENSES } from './happ';
import { useSettings } from './panel';
import { clearFlag, hasFlag, pinned, settingTroubles, textOf } from './settings-check';
import type { Settings } from './settings-check';

export type { Settings };

/* ── What takes a restart ─────────────────────────── */
const LIVE_SUB = new Set([
  'subHostSortMode',
  'subShowIdentityOnAllLinks',
  'subInfoNodeEnable',
  'subExpiredTemplate',
  'subTrafficDepletedTemplate',
  'subCalendarExpireInclusive',
  'subThemeDir',
  'subURI',
  'subJsonURI',
  'subClashURI',
  'subHwidRejectWithConfig',
  'subHwidManualImportOnPage',
  'subLeakAlertEnable',
  'subLeakAlertMaxIPs',
  'subLeakAlertWindowHours',
]);
const AT_START = new Set([
  'webListen',
  'webDomain',
  'webPort',
  'webCertFile',
  'webKeyFile',
  'webBasePath',
  'sessionMaxAge',
  'trustedProxyCIDRs',
  'timeLocation',
  'remarkTemplate',
  'ldapEnable',
  'ldapSyncCron',
  'tgBotEnable',
  'tgRunTime',
]);
/** The panel and the subscription server read these once, when they start. */
export function needsRestart(key: string): boolean {
  const [name] = key.split('.');
  return AT_START.has(name) || (/^sub[A-Z]/.test(name) && !LIVE_SUB.has(name));
}

/* ── Channels and what they are told about ────────── */
export const CHANNELS = {
  telegram: {
    name: ['Telegram', 'Telegram'],
    on: 'tgBotEnable',
    events: 'tgEnabledEvents',
    cpu: 'tgCpu',
    memory: 'tgMemory',
  },
  email: {
    name: ['邮件', 'Email'],
    on: 'smtpEnable',
    events: 'smtpEnabledEvents',
    cpu: 'smtpCpu',
    memory: 'smtpMemory',
  },
  discord: {
    name: ['Discord', 'Discord'],
    on: 'discordBotEnable',
    events: 'discordEnabledEvents',
    cpu: 'discordCpu',
    memory: 'discordMemory',
  },
  wechat: {
    name: ['微信', 'WeChat'],
    on: 'wechatEnable',
    events: 'wechatEnabledEvents',
    cpu: 'wechatCpu',
    memory: 'wechatMemory',
  },
} as const satisfies Record<string, Record<string, unknown> & { name: Pair }>;
export type Channel = keyof typeof CHANNELS;
export const CHANNEL_IDS = Object.keys(CHANNELS) as Channel[];

const LEAK = 'sub.leak.detected';
export const EVENTS: readonly (readonly [id: string, name: Pair])[] = [
  ['outbound.down', ['出站不可用', 'Outbound down']],
  ['outbound.up', ['出站恢复', 'Outbound recovered']],
  ['node.down', ['服务器离线', 'Server offline']],
  ['node.up', ['服务器恢复', 'Server back online']],
  ['xray.crash', ['Xray 崩溃', 'Xray crashed']],
  ['cpu.high', ['CPU 使用率过高', 'High CPU usage']],
  ['memory.high', ['内存使用率过高', 'High memory usage']],
  ['login.attempt', ['面板登录', 'Panel sign-in']],
  ['client.traffic.high', ['用户流量突增', 'User traffic spike']],
  [LEAK, ['订阅链接疑似泄露', 'Subscription link may have leaked']],
];
const RANK = new Map(EVENTS.map(([id], i) => [id, i]));
const heard = (s: Settings, channel: Channel) =>
  textOf(s, CHANNELS[channel].events)
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
export const eventKey = (channel: Channel, id: string) => `events.${channel}.${id}`;
const event = (channel: Channel, id: string): Lens => ({
  get: (s: Settings) => heard(s, channel).includes(id),
  set(s: Settings, on): Settings {
    const all = heard(s, channel);
    if (all.includes(id) === Boolean(on)) return s;
    const next = on ? [...all, id] : all.filter((one) => one !== id);
    next.sort((a, b) => (RANK.get(a) ?? 99) - (RANK.get(b) ?? 99));
    const after = { ...s, [CHANNELS[channel].events]: next.join(',') };
    // The panel only keeps watch for leaks while somebody wants to hear of them.
    return id === LEAK
      ? { ...after, subLeakAlertEnable: CHANNEL_IDS.some((c) => heard(after, c).includes(LEAK)) }
      : after;
  },
});
/** Four numbers on the server, one on the page: how high is high does not depend on who is told. */
const shared = (which: 'cpu' | 'memory'): Lens => ({
  get(s: Settings) {
    const first = CHANNEL_IDS.find((c) => s[CHANNELS[c].on]) ?? 'telegram';
    return s[CHANNELS[first][which]];
  },
  set: (s: Settings, value): Settings => ({
    ...s,
    ...Object.fromEntries(CHANNEL_IDS.map((c) => [CHANNELS[c][which], value])),
  }),
});

/* ── Secrets ──────────────────────────────────────── */
const DOTS = '••••••••';
/** A secret never comes back from the server; dots stand for one that is there. */
export const secret = (key: string, isThere = (s: never) => Boolean(s[hasFlag(key)])): Lens => ({
  get: (s: Settings) => textOf(s, key) || (isThere(s as never) && !s[clearFlag(key)] ? DOTS : ''),
  set(s: Settings, value): Settings {
    const { [clearFlag(key)]: _old, ...rest } = s;
    const typed = String(value ?? '');
    if (typed === DOTS) return { ...rest, [key]: '' };
    const text = typed.replaceAll('•', '');
    const gone = !text && isThere(s as never);
    return { ...rest, [key]: text, ...(gone && { [clearFlag(key)]: true }) };
  },
});
const SECRETS = [
  'tgBotToken',
  'ldapPassword',
  'smtpPassword',
  'discordBotToken',
  'wechatWebhookURL',
  'wechatToken',
];

/* ── Settings kept as JSON text ───────────────────── */
const parsed = (s: Settings, key: string): unknown => {
  try {
    return JSON.parse(textOf(s, key) || 'null');
  } catch {
    return null;
  }
};
const MUX = { enabled: true, concurrency: 8, xudpConcurrency: 16, xudpProxyUDP443: 'reject' };
const inMux = (path: string): Lens => ({
  get: (s: Settings) => getIn(parsed(s, 'subJsonMux'), path),
  set: (s: Settings, value): Settings => ({
    ...s,
    subJsonMux: JSON.stringify(setIn(parsed(s, 'subJsonMux') ?? MUX, path, value)),
  }),
});
/** What the apps go by when nothing is set; writing it out would only pin today's defaults. */
const PROBE = {
  destination: 'https://www.google.com/generate_204',
  connectivity: '',
  interval: '1m',
  sampling: 2,
  timeout: '5s',
  httpMethod: 'HEAD',
};
type Probe = Record<keyof typeof PROBE, string | number>;
const probeOf = (s: Settings): Probe => {
  const kept = (parsed(s, 'subJsonObservatory') ?? {}) as Partial<Probe>;
  const set = Object.entries(kept).filter(([, value]) => value !== '' && value !== 0);
  return { ...PROBE, ...Object.fromEntries(set) };
};
const plainProbe = (p: Probe) =>
  JSON.stringify([
    p.destination,
    p.connectivity,
    secondsOf(p.interval),
    p.sampling,
    secondsOf(p.timeout),
    p.httpMethod,
  ]);
const inProbe = (key: keyof Probe, seconds = false): Lens => ({
  get: (s: Settings) => (seconds ? (secondsOf(probeOf(s)[key]) ?? '') : probeOf(s)[key]),
  set(s: Settings, value): Settings {
    const next = { ...probeOf(s), [key]: seconds && value ? `${value}s` : (value ?? '') } as Probe;
    const full = probeOf({ subJsonObservatory: JSON.stringify(next) });
    return {
      ...s,
      subJsonObservatory: plainProbe(full) === plainProbe(PROBE) ? '' : JSON.stringify(full),
    };
  },
});
type Sending = { outboundTag?: string; domain?: string[]; ip?: string[] } & Record<string, unknown>;
const sendings = (s: Settings) => {
  const all = parsed(s, 'subJsonRules');
  return (Array.isArray(all) ? all : []) as Sending[];
};
const isAddress = (one: string) =>
  /^!?(geoip|ext-ip):/i.test(one) || /^!?[\da-f.:]+(\/\d+)?$/i.test(one);
/** The sites and IPs one of the two ways out takes, one per line. */
const taken = (tag: 'direct' | 'block'): Lens => ({
  get: (s: Settings) =>
    sendings(s)
      .filter((rule) => rule.outboundTag === tag)
      .flatMap((rule) => [...(rule.domain ?? []), ...(rule.ip ?? [])])
      .join('\n'),
  set(s: Settings, value): Settings {
    const lines = String(value ?? '')
      .split(/[\n,，]+/)
      .map((one) => one.trim())
      .filter(Boolean);
    const rule = (name: string, all: string[]) =>
      all.length ? [{ type: 'field', outboundTag: tag, [name]: all }] : [];
    const mine = [
      ...rule(
        'domain',
        lines.filter((one) => !isAddress(one)),
      ),
      ...rule('ip', lines.filter(isAddress)),
    ];
    const rest = sendings(s).filter((one) => one.outboundTag !== tag);
    // What is blocked is looked at first, or a wider direct rule would let it through.
    const all = tag === 'block' ? [...mine, ...rest] : [...rest, ...mine];
    return { ...s, subJsonRules: all.length ? JSON.stringify(all) : '' };
  },
});

/* ── A form's words for all of it ─────────────────── */
const list = (key: string, by: string): Lens => ({
  get: (s: Settings) =>
    textOf(s, key)
      .split(',')
      .map((one) => one.trim())
      .filter(Boolean)
      .join(by),
  set: (s: Settings, value): Settings => ({
    ...s,
    [key]: String(value ?? '')
      .split(/[\s,，、]+/)
      .filter(Boolean)
      .join(','),
  }),
});
export const SETTING_LENSES: Lenses = {
  ...Object.fromEntries(SECRETS.map((key) => [key, secret(key)])),
  ...Object.fromEntries(
    CHANNEL_IDS.flatMap((channel) =>
      EVENTS.map(([id]) => [eventKey(channel, id), event(channel, id)]),
    ),
  ),
  tgCpu: shared('cpu'),
  tgMemory: shared('memory'),
  trustedProxyCIDRs: list('trustedProxyCIDRs', ', '),
  ipLimitAllowlist: list('ipLimitAllowlist', ', '),
  realityScanCandidates: list('realityScanCandidates', '\n'),
  ldapInboundTags: {
    get: (s: Settings) => textOf(s, 'ldapInboundTags').split(',').filter(Boolean),
    set: (s: Settings, value): Settings => ({
      ...s,
      ldapInboundTags: (value as string[]).join(','),
    }),
  },
  'subJsonMux.on': {
    get: (s: Settings) => Boolean(textOf(s, 'subJsonMux')),
    set: (s: Settings, on): Settings => ({
      ...s,
      subJsonMux: on ? textOf(s, 'subJsonMux') || JSON.stringify(MUX) : '',
    }),
    clears: ['subJsonMux.concurrency', 'subJsonMux.xudp', 'subJsonMux.quic'],
  },
  'subJsonMux.concurrency': inMux('concurrency'),
  'subJsonMux.xudp': inMux('xudpConcurrency'),
  'subJsonMux.quic': inMux('xudpProxyUDP443'),
  'subJsonObservatory.url': inProbe('destination'),
  'subJsonObservatory.connectivity': inProbe('connectivity'),
  'subJsonObservatory.every': inProbe('interval', true),
  'subJsonObservatory.timeout': inProbe('timeout', true),
  'subJsonObservatory.sampling': inProbe('sampling'),
  'subJsonObservatory.method': inProbe('httpMethod'),
  'subJsonRules.direct': taken('direct'),
  'subJsonRules.block': taken('block'),
  ...HAPP_LENSES,
};
export const settingSheet = (sheet: Sheet<Settings>): Sheet<Settings> =>
  through(sheet, SETTING_LENSES);

/* ── Saving ───────────────────────────────────────── */
export const refreshSettings = () =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: keys.settings.all() }),
    queryClient.invalidateQueries({ queryKey: keys.settings.defaults() }),
  ]);
const read = () => post<Settings>('/setting/all');

const tidied = (s: Settings): Settings => ({
  ...s,
  ...Object.fromEntries(
    ['webBasePath', 'subPath', 'subJsonPath', 'subClashPath'].map((key) => [
      key,
      normalizePath(textOf(s, key)),
    ]),
  ),
});

/** Restarts the panel around the page that is open: it stays where it is, or follows the panel
 *  to its new address. The core keeps running and nobody is signed out. */
async function restart(next: Settings): Promise<Saved> {
  const answer = PanelRestartSchema.safeParse(await post('/setting/restartPanel'));
  const root = window.X_UI_BASE_PATH || '/';
  const url = new URL(
    panelUrlAfterRestart(window.location.href, answer.success ? answer.data : undefined, {
      webBasePath: textOf(next, 'webBasePath'),
      webDomain: textOf(next, 'webDomain'),
    }),
  );
  const base = url.pathname.replace(/panel\/settings$/, '');
  url.pathname = base + window.location.pathname.slice(root.length);
  const stays = url.href === window.location.href;
  // What to remember is where the panel is, not the page that happens to be open.
  const scheme = url.protocol === window.location.protocol ? '' : `${url.protocol}//`;
  const home = `${scheme}${url.host}${base === '/' ? '' : base}`;
  if (!stays) {
    tell(L(`面板地址已改为 ${home}，正在跳转`, `The panel is moving to ${home}`));
  }
  // It starts to go down three seconds after the answer.
  const back = await PromiseUtil.waitForPanel(url.href, { delay: 4000, interval: 500 });
  if (stays) {
    await refreshSettings();
    return new Done(
      back
        ? L('已保存，面板已重启', 'Saved, and the panel has restarted')
        : L(
            '已保存，但面板尚未恢复，请在服务器上查看日志',
            'Saved, but the panel hasn’t come back. Check its log on the server.',
          ),
    );
  }
  // Another origin can’t be asked whether it is up, so it gets another moment.
  if (!back) await PromiseUtil.sleep(1500);
  forget('settings');
  window.location.replace(url.href);
  await PromiseUtil.sleep(10_000);
  return new Done(L(`面板地址已改为 ${home}`, `The panel is now at ${home}`));
}

async function save(now: Settings, base: Settings): Promise<Saved> {
  const next = tidied(now);
  try {
    const entries = await queryClient.ensureQueryData(entriesQuery).catch(() => []);
    const bad = settingTroubles(next, base, entries);
    if (Object.keys(bad).length) return bad;
    await post('/setting/update', next);
    const changed = Object.keys(next).filter((key) => !same(next[key], base[key]));
    if (changed.some(needsRestart)) return await restart(next);
    await refreshSettings();
    return true;
  } catch (e) {
    return (e instanceof Refused && pinned(e.raw, next)) || why(e);
  }
}

export function useSettingsSheet(): Sheet<Settings> | null {
  const { data } = useSettings();
  return useDraft<Settings>('settings', data, {
    name: L('设置', 'Settings'),
    save,
    fresh: read,
    risky,
    last: true,
  });
}
const risky = (changed: string[]) => changed.some(needsRestart);
