import { describe, expect, it } from 'vitest';

import type { Entry } from '@/app/data/entries';
import { eventKey, needsRestart, SETTING_LENSES } from '@/app/data/settings';
import type { Settings } from '@/app/data/settings';
import { isSchedule, pinned, settingTroubles } from '@/app/data/settings-check';

import { FRESH } from './fresh-settings';

const bad = (change: Settings, base = FRESH, entries: Entry[] = []) =>
  settingTroubles({ ...base, ...change }, base, entries);
const rows = (...of: Parameters<typeof bad>) => Object.keys(bad(...of)).sort();

describe('settings the server would refuse, or take and then not work with', () => {
  it('accepts what a fresh panel has', () => {
    expect(bad({})).toEqual({});
  });

  it('keeps the panel and the subscriptions off the same port, on both rows', () => {
    expect(rows({ subPort: 2053 })).toEqual(['subPort', 'webPort']);
    const apart = { subPort: 2053, webListen: '10.0.0.1', subListen: '10.0.0.2' };
    expect(rows(apart)).toEqual([]);
  });

  it('names the entrance that is on a port, only while that port is being changed', () => {
    const home = { id: 1, port: 8443, remark: '网页', protocol: 'vless', listen: '' };
    const entries = [{ ...home, settings: {}, streamSettings: { network: 'tcp' } }] as never[];
    expect(bad({ webPort: 8443 }, FRESH, entries).webPort).toContain('网页');
    const there = { ...FRESH, webPort: 8443 };
    expect(rows({ sessionMaxAge: 60 }, there, entries)).toEqual([]);
  });

  it('does not let two formats answer on the same path, and only counts those that are on', () => {
    const same = { subJsonPath: 'sub' };
    expect(rows({ ...same, subJsonEnable: true })).toEqual(['subJsonPath']);
    expect(rows(same)).toEqual([]);
    expect(rows({ subPath: '/assets/x/' })).toEqual(['subPath']);
  });

  it('wants both halves of a certificate', () => {
    expect(rows({ webCertFile: '/a.pem' })).toEqual(['webKeyFile']);
    expect(rows({ subKeyFile: '/a.key' })).toEqual(['subCertFile']);
  });

  // A secret is never sent back, so an empty field may well be a filled one.
  it('asks a channel for its token when it is switched on, unless the server has one', () => {
    const on = { tgBotEnable: true, tgBotChatId: '1' };
    expect(rows(on)).toEqual(['tgBotToken']);
    expect(rows(on, { ...FRESH, hasTgBotToken: true })).toEqual([]);
    expect(rows({ ...on, clearTgBotToken: true }, { ...FRESH, hasTgBotToken: true })).toEqual([
      'tgBotToken',
    ]);
  });

  it('keeps what a JSON subscription tells the apps within what Xray takes', () => {
    const mux = (concurrency: number, xudpConcurrency: number) =>
      rows({ subJsonMux: JSON.stringify({ enabled: true, concurrency, xudpConcurrency }) });
    expect([mux(-1, 1024), mux(1025, -2)]).toEqual([
      [],
      ['subJsonMux.concurrency', 'subJsonMux.xudp'],
    ]);
    expect(rows({ subJsonObservatory: '{"sampling":2000}' })).toEqual([
      'subJsonObservatory.sampling',
    ]);
  });

  it('finds the odd one in a list of ranges', () => {
    expect(bad({ trustedProxyCIDRs: '10.0.0.0/8,10.0.0.0/33' }).trustedProxyCIDRs).toContain(
      '10.0.0.0/33',
    );
    expect(rows({ trustedProxyCIDRs: '127.0.0.1/32,::1/128' })).toEqual([]);
  });

  it('takes only the address of a WeCom group bot, or any https address for a webhook', () => {
    const bot = 'https://qyapi.weixin.qq.com/cgi-bin/webhook/send?key=abc';
    expect(rows({ wechatWebhookURL: bot })).toEqual([]);
    const own = { wechatWebhookURL: 'https://a.example/hook' };
    expect(rows(own)).toEqual(['wechatWebhookURL']);
    expect(rows({ ...own, wechatMode: 'webhook' })).toEqual([]);
  });

  it.each([
    ['@daily', true],
    ['@every 1h30m', true],
    ['0 30 8 * * *', true],
    ['30 8 * * mon-fri', true],
    ['*/5 * * * *', true],
    ['8:30', false],
    ['@every 6', false],
    ['0 61 8 * * *', false],
    ['30 8 * *', false],
  ])('the schedule %s: %s', (text, fine) => {
    expect(isSchedule(text)).toBe(fine);
  });

  it('puts a certificate the server cannot use next to its own row', () => {
    const s = { subCertFile: '/c.pem', subKeyFile: '/k.pem' };
    const refused = (why: string) =>
      pinned(`cert file </c.pem> or key file </k.pem> invalid: ${why}`, s);
    expect(refused('open /k.pem: no such file or directory')).toEqual({
      subKeyFile: '服务器上不存在该文件',
    });
    expect(refused('tls: private key does not match public key')).toEqual({
      subKeyFile: '私钥与证书不匹配',
    });
    expect(refused('tls: failed to find any PEM data in certificate input')).toEqual({
      subCertFile: '不是有效的证书文件',
    });
  });
});

describe('settings the server writes another way', () => {
  type Both = { get: (s: Settings) => unknown; set: (s: Settings, v: unknown) => Settings };
  const lens = (key: string) => SETTING_LENSES[key] as Both;
  const token = lens('tgBotToken');

  it('shows dots for a secret the server has, and sends nothing for them', () => {
    const s = { tgBotToken: '', hasTgBotToken: true };
    const dots = token.get(s);
    expect(dots).toMatch(/^•+$/);
    expect(token.set(s, dots)).toEqual(s);
  });

  it('clears a secret only when it is emptied, and takes that back with the dots', () => {
    const s = { tgBotToken: '', hasTgBotToken: true };
    const gone = token.set(s, '');
    expect(gone).toEqual({ ...s, clearTgBotToken: true });
    expect(token.get(gone)).toBe('');
    expect(token.set(gone, token.get(s))).toEqual(s);
  });

  it('never saves the dots typed around', () => {
    const s = { tgBotToken: '', hasTgBotToken: true };
    expect(token.set(s, '••••••••12:ab')).toEqual({ ...s, tgBotToken: '12:ab' });
  });

  it('adds an event for one channel, and watches for leaks while anybody wants to know', () => {
    const leak = (channel: 'telegram' | 'email') => lens(eventKey(channel, 'sub.leak.detected'));
    const s = { tgEnabledEvents: 'node.down,cpu.high' };
    const one = leak('telegram').set(s, true);
    expect(one).toMatchObject({
      tgEnabledEvents: 'node.down,cpu.high,sub.leak.detected',
      subLeakAlertEnable: true,
    });
    const two = leak('email').set(one, true);
    expect(leak('telegram').set(two, false).subLeakAlertEnable).toBe(true);
    expect(leak('telegram').set(one, false).subLeakAlertEnable).toBe(false);
  });

  // The apps have defaults of their own; writing them out would freeze today's.
  it('writes nothing once the test settings are back to what the apps do by themselves', () => {
    const every = lens('subJsonObservatory.every');
    const slower = every.set({ subJsonObservatory: '' }, 300);
    expect(JSON.parse(String(slower.subJsonObservatory))).toMatchObject({ interval: '300s' });
    expect(every.set(slower, 60).subJsonObservatory).toBe('');
  });

  it('sorts what goes direct into sites and addresses, and looks at blocked first', () => {
    const direct = lens('subJsonRules.direct').set({}, 'geosite:cn\ngeoip:cn，1.1.1.1/32');
    const both = lens('subJsonRules.block').set(direct, 'geosite:category-ads-all');
    expect(JSON.parse(String(both.subJsonRules))).toEqual([
      { type: 'field', outboundTag: 'block', domain: ['geosite:category-ads-all'] },
      { type: 'field', outboundTag: 'direct', domain: ['geosite:cn'] },
      { type: 'field', outboundTag: 'direct', ip: ['geoip:cn', '1.1.1.1/32'] },
    ]);
    expect(lens('subJsonRules.direct').get(both)).toBe('geosite:cn\ngeoip:cn\n1.1.1.1/32');
  });
});

it.each([
  ['webPort', true],
  ['subPort', true],
  ['subJsonObservatory.every', true],
  ['subShowIdentityOnAllLinks', false],
  ['events.telegram.node.down', false],
  ['subLeakAlertEnable', false],
  ['serverName', false],
])('changing %s restarts the panel: %s', (key, restarts) => {
  expect(needsRestart(key)).toBe(restarts);
});
