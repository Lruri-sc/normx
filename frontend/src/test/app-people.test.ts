import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  boundHosts,
  later,
  nameTrouble,
  newLink,
  outgoing,
  patchOf,
  stateOf,
  troubles,
} from '@/app/data/people';
import type { Door, Person, PersonDoc } from '@/app/data/people';
import type { RawHost } from '@/api/queries/useRawHostsQuery';

const NOW = new Date(2026, 5, 15, 12).getTime();
const DAY = 86_400_000;
const GB = 1024 ** 3;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
});
afterEach(() => {
  vi.useRealTimers();
});

const docOf = (client: Partial<PersonDoc['client']> = {}, more: Partial<PersonDoc> = {}) =>
  ({
    client: { email: 'kevin', totalGB: 0, expiryTime: 0, enable: true, ...client },
    via: [1],
    links: [],
    addresses: {},
    ...more,
  }) as PersonDoc;
const doors = [
  { id: 1, protocol: 'vless' },
  { id: 6, protocol: 'wireguard' },
  { id: 7, protocol: 'amneziawg' },
] as Door[];

describe('what is sent for a changed person', () => {
  const patch = (next: PersonDoc, base: PersonDoc, used = 0) => patchOf(next, base, doors, used);

  // The panel keeps every field that is left out, so anything extra could undo another change.
  it('is only what changed', () => {
    const base = docOf({ comment: 'x', limitIp: 2, uuid: 'a' });
    expect(patch(docOf({ comment: 'y', limitIp: 2, uuid: 'b' }), base)).toEqual({
      comment: 'y',
      id: 'b',
    });
    expect(patch(base, base)).toEqual({});
  });

  it('lets someone back in when the new limit is enough, and only then', () => {
    const base = docOf({ totalGB: 5 * GB, enable: false });
    const more = (gb: number) => patch(docOf({ totalGB: gb * GB, enable: false }), base, 6 * GB);
    expect(more(10)).toEqual({ totalGB: 10 * GB, enable: true });
    expect(more(6)).toEqual({ totalGB: 6 * GB });
  });

  it('leaves someone switched off by hand switched off', () => {
    const base = docOf({ totalGB: 5 * GB, enable: false });
    expect(patch(docOf({ totalGB: 10 * GB, enable: false }), base, GB)).toEqual({
      totalGB: 10 * GB,
    });
  });

  // Without the addresses the server hands out new ones, and every device stops working.
  it('sends the tunnel addresses along with any change, by entrance', () => {
    const tunnel = { privateKey: 'priv', publicKey: 'pub', comment: '' };
    const more = { via: [1, 6, 7], addresses: { 6: '10.0.0.2/32, fd00::2/128', 7: '10.8.0.2/32' } };
    const sent = patch(docOf({ ...tunnel, comment: 'y' }, more), docOf(tunnel, more));
    expect(sent).toMatchObject({
      comment: 'y',
      allowedIPsByInbound: { 6: ['10.0.0.2/32', 'fd00::2/128'], 7: ['10.8.0.2/32'] },
      allowedIPs: ['10.0.0.2/32', 'fd00::2/128'],
    });
  });

  it('takes a reverse tag away with an empty value the server understands', () => {
    const base = docOf({ reverse: { tag: 'home' } } as never);
    expect(patch(docOf(), base)).toEqual({ reverse: null });
  });
});

describe('how someone is doing', () => {
  const around = { online: false, rate: 0, cut: false, soon: { days: 3, bytes: 5 * GB } };
  const of = (p: Partial<Person>, more = {}) => {
    const person = { id: 1, email: 'a', inboundIds: [1], enable: true, ...p } as Person;
    const { k, why } = stateOf(person, { ...around, ...more });
    return [k, why];
  };
  const used = (bytes: number) => ({ up: bytes, down: 0 }) as Person['traffic'];

  it('says what matters most first', () => {
    expect(of({ totalGB: 9 * GB, traffic: used(9 * GB), enable: false })).toEqual(['cut', 'quota']);
    expect(of({ expiryTime: NOW - 1, enable: false })).toEqual(['cut', 'until']);
    expect(of({ enable: false }, { online: true })).toEqual(['off', '']);
    expect(of({}, { cut: true, online: true })).toEqual(['cut', 'down']);
    expect(of({}, { online: true })).toEqual(['on', '']);
  });

  it('counts the last day as today, not as none', () => {
    const p = { id: 1, email: 'a', inboundIds: [1], expiryTime: NOW + 3600e3 } as Person;
    expect(stateOf(p, around).text).toBe('今天到期');
  });

  // The time is only kept by newer panels; whoever comes from an older one has used data and no time.
  it('never calls someone new who has used data before', () => {
    const says = (traffic?: Partial<Person['traffic']>) =>
      stateOf({ id: 1, email: 'a', inboundIds: [1], traffic } as Person, around).text;
    expect(says()).toBe('从未连接');
    expect(says(used(GB))).toBe('离线');
  });

  it('warns shortly before the end, and not when warnings are off', () => {
    const quota = { totalGB: 10 * GB, traffic: used(6 * GB) };
    const until = { expiryTime: NOW + 2 * DAY };
    expect(of(quota, { online: true })).toEqual(['need', 'quota']);
    expect(of(until, { online: true })).toEqual(['need', 'until']);
    const never = { online: true, soon: { days: 0, bytes: 0 } };
    expect([of(quota, never), of(until, never)]).toEqual([
      ['on', ''],
      ['on', ''],
    ]);
  });
});

describe('more time', () => {
  const p = (expiryTime: number) => ({ expiryTime }) as Person;
  it('counts from the end date, or from now once that has passed', () => {
    expect(later(p(NOW + 5 * DAY), 30)).toBe(NOW + 35 * DAY);
    expect(later(p(NOW - 90 * DAY), 30)).toBe(NOW + 30 * DAY);
  });
  // A negative number is a length that starts with the first connection.
  it('makes a term that has not begun longer', () => {
    expect(later(p(-30 * DAY), 30)).toBe(-60 * DAY);
  });
});

describe('what cannot be saved', () => {
  it.each([
    ['林晚', ''],
    ['kevin@home', ''],
    ['  ', '请填写名称'],
    ['..', '名称无效'],
    ['a/b', '名称不能包含空格和斜杠'],
    ['a b', '名称不能包含空格和斜杠'],
  ])('the name %j', (name, trouble) => {
    expect(nameTrouble(name)).toBe(trouble);
  });

  it.each([
    ['25', true],
    ['20-30', true],
    ['0', true],
    ['30-20', false],
    ['025', false],
    ['70000', false],
    ['off', false],
  ])('keepalive %s: %s', async (keepAlive, fine) => {
    const bad = await troubles(docOf({ keepAlive } as never));
    expect('beat' in bad).toBe(!fine);
  });

  // Every device beyond the first is in the list; with no limit written, five are allowed.
  it.each([
    [2, 3, ''],
    [2, 32, ''],
    [2, 0, ''],
    [2, 2, '已有 3\u00a0台设备，请先移除部分设备'],
    [5, undefined, '已有 6\u00a0台设备，请先移除部分设备'],
    [0, 33, '范围：1\u00a0到 32'],
    [0, 1.5, '范围：1\u00a0到 32'],
  ])('with %d more WireGuard devices, room for %s', async (more, wgDeviceLimit, trouble) => {
    const had = docOf({ wgDeviceLimit: 9, wireguardDevices: Array(more).fill({}) });
    const now = { ...had, client: { ...had.client, wgDeviceLimit } };
    expect((await troubles(now, had))['client.wgDeviceLimit'] ?? '').toBe(trouble);
  });

  // The server reads a negative one as no limit at all.
  it('a limit below nothing', async () => {
    const bad = await troubles(docOf({ limitIp: 0, limitHwid: -2, resetMax: -1, totalGB: -5 }));
    expect(Object.keys(bad)).toEqual(['client.limitHwid', 'client.resetMax', 'client.totalGB']);
  });

  // Older panels stored whatever was typed; that must not block changing something else.
  it('something odd only when it is new', async () => {
    const odd = docOf({ keepAlive: 'off', limitHwid: -1 } as never);
    expect(await troubles(odd, odd)).toEqual({});
  });
});

it('forgets the addresses of an entrance they leave', () => {
  const hosts = [
    { id: 10, inboundId: 1 },
    { id: 20, inboundId: 6 },
  ] as RawHost[];
  const bound = { clientHostRuleIds: [10, 20, 99] } as Partial<PersonDoc['client']>;
  const base = docOf(bound, { via: [1, 6] });
  expect(boundHosts(docOf(bound, { via: [1] }), base, hosts)).toEqual([10, 99]);
  expect(boundHosts(base, base, hosts)).toEqual([10, 20, 99]);
});

it('sends links tidied up, and leaves empty rows out', () => {
  const links = ['  https://a.example/sub ', 'vless://x@y:1', ' '].map(newLink);
  expect(outgoing(links).map((l) => [l.kind, l.value])).toEqual([
    ['subscription', 'https://a.example/sub'],
    ['link', 'vless://x@y:1'],
  ]);
});
