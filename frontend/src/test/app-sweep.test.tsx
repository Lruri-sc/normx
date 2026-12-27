import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';

import { changeAll } from '@/app/data/people';
import type { Person, Sweep } from '@/app/data/people';

/** Two users, and a panel that adjusts them the way the real one does. */
interface One {
  days: number;
  devices: number;
  links: string[];
  via: number[];
}
let users: Record<string, One> = {};
const ok = (obj: unknown = null) => HttpResponse.json({ success: true, msg: '', obj });
interface Asked {
  emails: string[];
  addDays?: number;
  limitHwid?: number;
  externalLinks?: { value: string }[];
  inboundIds?: number[];
}
const asked = async (request: Request) => (await request.json()) as Asked;
const server = setupServer(
  http.get('*/csrf-token', () => ok('t')),
  http.post('*/clients/bulkAdjust', async ({ request }) => {
    const { emails, addDays = 0, limitHwid, externalLinks } = await asked(request);
    if (externalLinks && (addDays || limitHwid !== undefined)) {
      return HttpResponse.json({ success: false, msg: 'cannot be combined', obj: null });
    }
    const skipped: object[] = [];
    for (const email of emails) {
      const one = users[email];
      if (limitHwid !== undefined) one.devices = limitHwid;
      one.links.push(...(externalLinks ?? []).map((l) => l.value));
      if (!one.days && addDays) skipped.push({ email, reason: 'unlimited expiry' });
      else if (one.days + addDays < 0) {
        skipped.push({ email, reason: 'reduction exceeds remaining time' });
      } else one.days += addDays;
    }
    return ok({ skipped });
  }),
  http.post('*/clients/bulkAttach', async ({ request }) => {
    const { emails, inboundIds = [] } = await asked(request);
    for (const email of emails) users[email].via.push(...inboundIds);
    return ok();
  }),
);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());
beforeEach(() => {
  users = {
    林晚: { days: 40, devices: 2, links: [], via: [1] },
    陈默: { days: 5, devices: 3, links: [], via: [1] },
    小满: { days: 0, devices: 0, links: [], via: [1] },
  };
});

const all = () => Object.keys(users).map((email) => ({ email })) as Person[];
const NOTHING: Sweep = {
  addDays: 0,
  addBytes: 0,
  flow: '',
  adTag: '',
  zero: false,
  join: [],
  leave: [],
  links: [],
};

// One wrong request here is a mistake made for everybody at once.
it('changes what was asked for all of them, and nothing else', async () => {
  const links = [{ kind: 'link', value: 'vless://a@b.com:443' }] as Sweep['links'];
  expect(await changeAll(all(), { ...NOTHING, addDays: 30, links, join: [2] })).toEqual([]);
  const link = ['vless://a@b.com:443'];
  expect(users).toEqual({
    林晚: { days: 70, devices: 2, links: link, via: [1, 2] },
    陈默: { days: 35, devices: 3, links: link, via: [1, 2] },
    小满: { days: 0, devices: 0, links: link, via: [1, 2] },
  });
});

it('names whoever could not be changed, but not those who have no end date to move', async () => {
  const left = await changeAll(all(), { ...NOTHING, addDays: -10 });
  expect(left).toEqual(['陈默：缩短的时间超过剩余有效期']);
  expect(Object.values(users).map((one) => one.days)).toEqual([30, 5, 0]);
});
