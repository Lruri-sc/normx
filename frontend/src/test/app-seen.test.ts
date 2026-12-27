import { describe, expect, it } from 'vitest';

import type { Door, Person, Seen } from '@/app/data/people';
import { inOrder, matches, passes, usage } from '@/app/pages/people/seen';

const GB = 1024 ** 3;
const DAY = 864e5;
const person = (more: Partial<Person>): Person =>
  ({ id: 1, email: 'a', inboundIds: [], ...more }) as Person;
const used = (gb: number, lastOnline = 0) =>
  ({ up: 0, down: gb * GB, lastOnline }) as unknown as Person['traffic'];

describe('the order of the list', () => {
  const online = new Set(['林晚', '周舟']);
  const state = (p: Person) => ({ online: online.has(p.email) }) as Seen;
  const names = (people: Person[], sort: Parameters<typeof inOrder>[2], up: boolean) =>
    inOrder(people, state, sort, up).map((p) => p.email);

  // Speeds change every second; if they decided the order, rows would jump under the pointer.
  it('keeps everyone online on top in the order of their names', () => {
    const people = [
      person({ email: 'old', traffic: used(0, 100) }),
      person({ email: '周舟', traffic: used(9, 1) }),
      person({ email: 'new', traffic: used(0, 900) }),
      person({ email: '林晚', traffic: used(1, 2) }),
    ];
    expect(names(people, 'seen', true)).toEqual(['林晚', '周舟', 'new', 'old']);
  });

  it('puts those without an end date after everyone who has one', () => {
    const people = [
      person({ email: 'never' }),
      person({ email: 'first-use', expiryTime: -30 * DAY }),
      person({ email: 'late', expiryTime: 2000 }),
      person({ email: 'soon', expiryTime: 1000 }),
    ];
    expect(names(people, 'until', true)).toEqual(['soon', 'late', 'first-use', 'never']);
  });

  it('counts numbers in names as numbers', () => {
    const people = ['p10', 'p9'].map((email) => person({ email }));
    expect(names(people, 'name', true)).toEqual(['p9', 'p10']);
  });
});

describe('looking for someone', () => {
  const p = person({ email: 'Kevin', comment: '同事', uuid: 'ab12-cd34', subId: 'zz9f' });

  it('reads the name and the note, whatever the case', () => {
    expect([matches(p, 'kev'), matches(p, '同'), matches(p, 'lin')]).toEqual([true, true, false]);
  });

  it('takes a secret only once it can hardly be an accident', () => {
    expect([matches(p, 'ab1'), matches(p, 'ab12')]).toEqual([false, true]);
  });
});

describe('the filters', () => {
  const doors = [
    { id: 1, protocol: 'vless' },
    { id: 2, protocol: 'trojan', nodeId: 7 },
  ] as Door[];

  it('looks at one entrance at a time for its server and its protocol', () => {
    const p = person({ inboundIds: [1, 2] });
    expect(passes(p, { server: 0, protocol: 'vless' }, doors)).toBe(true);
    expect(passes(p, { server: 9 }, doors)).toBe(false);
    expect(passes(person({ inboundIds: [1] }), { server: 7 }, doors)).toBe(false);
  });

  it('includes all of the last day, and leaves out those who never end', () => {
    const day = new Date(2026, 5, 20).getTime();
    const until = (expiryTime: number) => passes(person({ expiryTime }), { to: day }, doors);
    expect([until(day + 23 * 36e5), until(day + DAY), until(0)]).toEqual([true, false, false]);
  });
});

// “1.2 TB of 2 TB” and “900 GB of 2 TB” are hard to compare; one unit is not.
it.each([
  [12, 100, '12 / 100 GB'],
  [0.5, 100, '0.5 / 100 GB'],
  [900, 2048, '0.9 / 2 TB'],
  [120, 100, '120 / 100 GB'],
  [3, 0, '3 GB'],
])('%d GB of %d: %s', (gb, quota, text) => {
  const p = person({ traffic: used(gb), totalGB: quota * GB });
  expect(usage(p).replaceAll('\u00A0', ' ')).toBe(text);
});
