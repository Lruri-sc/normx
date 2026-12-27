import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, renderHook, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { useStatus, useTrack } from '@/app/data/server';
import { Home } from '@/app/pages/home';
import { SpotProvider } from '@/app/ui/spot';
import { topOf } from '@/app/ui/series';
import { queryClient } from '@/queryClient';

let status: object = {};
let disk: object[] = [];
/** What the server wrote down of the upload, every other second. */
let notes: (number | null)[] = [];
const to = (more: object) => ({ type: 'field', outboundTag: 'direct', ...more });
const core = {
  outbounds: [
    { tag: 'direct', protocol: 'freedom' },
    { tag: 'tokyo', protocol: 'vless', settings: { address: '127.0.0.1' } },
  ],
  routing: {
    rules: [
      { type: 'field', inboundTag: ['api'], outboundTag: 'api' },
      to({ ruleTag: 'xui-dns-allow', ip: ['1.1.1.1'] }),
      to({ domain: ['domain:a.com'] }),
    ],
    balancers: [{ tag: '东京组', selector: ['tokyo'] }],
  },
};
const ok = (obj: unknown) => HttpResponse.json({ success: true, msg: '', obj });
const server = setupServer(
  http.get('*/csrf-token', () => ok('t')),
  http.get('*/server/status', () =>
    ok({
      uptime: 100,
      logicalPro: 4,
      disk: { current: 10, total: 100 },
      xray: { state: 'running', errorMsg: '', version: '26.12.1' },
      ...status,
    }),
  ),
  http.get('*/inbounds/list/slim', () =>
    ok([{ id: 1, remark: '网页', port: 443, protocol: 'vless', tag: 'in-1', enable: true }]),
  ),
  http.get('*/server/history/diskUsage/10080', () => ok(disk)),
  http.get('*/server/history/netUp/2', () =>
    ok(notes.flatMap((v, i) => (v === null ? [] : [{ t: 1000 + i * 2, v }]))),
  ),
  http.post('*/panel/api/xray', () => ok(JSON.stringify({ xraySetting: core }))),
  http.all('*/panel/api/*', () => ok(null)),
);
beforeAll(() => server.listen({ onUnhandledFrame: 'bypass' }));
afterAll(() => server.close());
afterEach(() => {
  cleanup();
  queryClient.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  server.resetHandlers();
});
const open = (now: object, at = '/') => {
  status = now;
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider
        router={createMemoryRouter(
          [
            {
              path: '*',
              element: (
                <SpotProvider>
                  <Home />
                </SpotProvider>
              ),
            },
          ],
          { initialEntries: [at] },
        )}
      />
    </QueryClientProvider>,
  );
};

// The tile below turns orange over the same number, so “all is well” above it is a contradiction.
it('says so when there has been more to do than the server can take', async () => {
  open({ loads: [2, 6, 9.5] });
  expect(await screen.findByText('负载过高')).toBeTruthy();
  expect(document.body.textContent).toContain('最近 15\u00a0分钟平均负载 9.50，满载为 4');
});

it.each([
  ['a rush that has only just begun', { loads: [30, 5, 3.9] }],
  // There the load is that of the whole machine, and the cores are only this part of it.
  ['a container on a busy machine', { loads: [30, 30, 30], resourceScope: 'lxc' }],
])('makes nothing of %s', async (_, now) => {
  open(now);
  expect(await screen.findByText('一切正常')).toBeTruthy();
});

// The connections of a panel that has just been started went up from zero, which they had not.
it('has no trend for the time before anything was recorded', async () => {
  open({ tcpCount: 5, udpCount: 2 });
  await screen.findByRole('heading', { level: 1 });
  const trend = () => document.querySelector('.mini path')?.getAttribute('d') ?? '';
  await waitFor(() => expect(trend()).toMatch(/^M2[23]\d 16L/));
});

// The sentence that names the version gives way to what is wrong: a version that won’t start, say.
it.each([
  ['all is well', {}],
  ['the disk is almost full', { disk: { current: 95, total: 100 } }],
  ['the core has crashed', { xray: { state: 'error', errorMsg: 'x', version: '26.12.1' } }],
])('has one way to another version of the core while %s', async (_, now) => {
  open(now);
  await screen.findByRole('heading', { level: 1 });
  expect(screen.getAllByRole('button', { name: /26\.12\.1/ })).toHaveLength(1);
});

it('opens what a link from the search page asks for', async () => {
  open({}, '/?at=stop');
  expect(await screen.findByText('所有连接将立即断开')).toBeTruthy();
});
it('has nothing to stop when the core is not running', async () => {
  open({ xray: { state: 'stop', errorMsg: '', version: '26.12.1' } }, '/?at=stop');
  await screen.findByRole('heading', { level: 1, name: 'Xray 已停止' });
  expect(screen.queryByText('所有连接将立即断开')).toBeNull();
});

// The panel keeps rules of its own out of sight; counting them sends people looking for one more.
it('counts the rules and exits one finds after the tap', async () => {
  open({});
  const count = (name: string) => screen.getByText(name).nextSibling?.textContent;
  await waitFor(() => expect(count('出站')).toMatch(/\d/));
  expect([count('规则'), count('出站')]).toEqual(['2', '3']);
});

// A week’s picture of a server that was set up this morning would be all but empty.
it.each([
  ['a week', [0, 6.5 * 86400], '查看 7 天趋势'],
  ['half a day', [0, 10080, 4 * 10080], '查看 24 小时趋势'],
  ['a moment', [0], '查看 1 小时趋势'],
])('offers the picture that %s of notes can fill', async (_, notes, offer) => {
  disk = notes.map((t) => ({ t, v: 95 }));
  open({ disk: { current: 95, total: 100 } });
  expect(await screen.findByRole('button', { name: offer })).toBeTruthy();
});

it('draws what goes over the ceiling over it, instead of cutting it off', () => {
  const load = { id: 'load', step: 60, last: 0, limit: 14 };
  expect(topOf({ ...load, a: [3, null, 9] })).toBe(14);
  expect(topOf({ ...load, a: [3, 77, 9] })).toBe(77);
});

describe('the last two minutes', () => {
  const sixty = Array.from({ length: 60 }, (_, i) => i * i);
  /** Every picture there was, one after the other. */
  let pictures: string[] = [];
  const picture = (values: (number | null)[]) =>
    String([...Array(60).fill(null), ...values].slice(-60));
  let clock = Date.now();
  /** So long after what was read before that something has been missed. */
  const later = (written: typeof notes, up: number) => {
    notes = written;
    status = { netIO: { up, down: 0 } };
    clock += 60_000;
    vi.useFakeTimers({ toFake: ['Date'], now: clock });
  };
  const watch = () => {
    pictures = [];
    renderHook(
      () => {
        useStatus();
        const now = String(useTrack('net', 'live')?.a);
        if (pictures.at(-1) !== now) pictures.push(now);
      },
      {
        wrapper: ({ children }) => (
          <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
        ),
      },
    );
  };

  // What is read first is among the notes of the server as well. Taken twice, the picture ended in a step.
  it.each([
    ['are up to date', [5, 7, 9], 9, [5, 7, 9]],
    ['have gone on since', [15, 17, 19, 14], 19, [15, 17, 19]],
    ['do not have it yet', [25, 27], 29, [25, 27, 29]],
    ['miss a moment', [35, null, 39], 39, [35, 37, 39]],
    // The server never hands out more than these, and room for more stayed empty at the edge.
    ['go back as far as they can', sixty, 59 * 59, sixty],
  ])('go on from the notes of the server where they %s', async (_, written, up, values) => {
    later(written, up);
    watch();
    await waitFor(() => expect(pictures.at(-1)).toBe(picture(values)));
  });

  // Whoever came back to this page saw the picture vanish and grow again.
  it('stay as they were until the server has told what was missed', async () => {
    later([5, 7], 7);
    watch();
    await waitFor(() => expect(pictures.at(-1)).toBe(picture([5, 7])));
    later([8, 6], 6);
    await queryClient.refetchQueries();
    await waitFor(() => expect(pictures.at(-1)).toBe(picture([8, 6])));
    expect(pictures.at(-2)).toBe(picture([5, 7]));
  });

  // One answer that never comes must not hold up what is read here every other second.
  it('go on from what is read here when the server keeps its notes to itself', async () => {
    server.use(http.get('*/server/history/*/2', () => new Promise<never>(() => {})));
    vi.spyOn(AbortSignal, 'timeout').mockImplementation(() => {
      const patience = new AbortController();
      setTimeout(() => patience.abort(), 20);
      return patience.signal;
    });
    later([], 9);
    watch();
    await waitFor(() => expect(pictures.at(-1)).toBe(picture([9])));
  });
});
