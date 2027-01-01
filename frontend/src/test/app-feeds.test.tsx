import { act, render, renderHook, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';

import { newFeed, useFeedSheet } from '@/app/data/feeds';
import type { Feed } from '@/app/data/feeds';
import { FeedsPage, feedState } from '@/app/pages/network/feeds';
import { setLang } from '@/app/ui/lang';
import { apply, forget } from '@/app/ui/sheet';
import { queryClient } from '@/queryClient';

/** The panel as far as subscriptions go: it keeps a list, and moves one place at a time. */
let list: Feed[] = [];
const asked: string[] = [];
const root = '*/panel/api/xray/outbound-subs';
const ok = (obj: unknown = null) => HttpResponse.json({ success: true, msg: '', obj });
const at = (id: unknown) => list.findIndex((f) => f.id === Number(id));
const fields = async (request: Request) => Object.fromEntries(await request.formData()) as object;
const server = setupServer(
  http.get('*/csrf-token', () => ok('t')),
  http.post('*/panel/api/xray', () => ok(null)),
  http.post('*/panel/api/setting/defaultSettings', () => ok({})),
  http.get('*/panel/api/nodes/overview', () => ok(null)),
  http.get(root, () => ok(list)),
  http.post(root, async ({ request }) => {
    const id = 10 + list.length;
    asked.push(`add ${id}`);
    list = [...list, { ...((await fields(request)) as Feed), id }];
    return ok({ id });
  }),
  http.post(`${root}/:id/del`, ({ params }) => {
    asked.push(`del ${String(params.id)}`);
    list = list.filter((f) => f.id !== Number(params.id));
    return ok();
  }),
  http.post(`${root}/:id/move`, ({ params }) => {
    const i = at(params.id);
    asked.push(`up ${String(params.id)}`);
    [list[i - 1], list[i]] = [list[i], list[i - 1]];
    return ok();
  }),
  http.post(`${root}/:id/refresh`, ({ params }) => {
    asked.push(`fetch ${String(params.id)}`);
    return HttpResponse.json({ success: false, msg: 'timeout' });
  }),
  http.post(`${root}/:id`, ({ params }) => {
    asked.push(`save ${String(params.id)}`);
    return ok();
  }),
);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());
afterEach(() => {
  setLang('zh');
  act(() => forget('feeds'));
  queryClient.clear();
});

const feed = (id: number): Feed => ({ ...newFeed(), key: undefined, id, url: `https://a/${id}` });
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

// The order decides which exit takes what no rule has caught, so it has to end up as shown.
it('ends with the subscriptions on the page, in the order of the page', async () => {
  list = [feed(1), feed(2), feed(3)];
  const { result } = renderHook(useFeedSheet, { wrapper });
  await waitFor(() => expect(result.current?.now.feeds).toHaveLength(3));
  const [one, , three] = result.current?.now.feeds ?? [];
  const fresh = { ...newFeed(), url: 'https://a/new' };
  act(() => result.current?.put('feeds', [fresh, three, { ...one, remark: '家' }]));

  let outcome: Awaited<ReturnType<typeof apply>> | undefined;
  await act(async () => {
    outcome = await apply();
  });

  expect(list.map((f) => f.id)).toEqual([12, 3, 1]);
  // Only what is new, or comes from somewhere else, is fetched again; here nothing answers.
  expect(asked.filter((a) => /del|add|save|fetch/.test(a))).toEqual([
    'del 2',
    'add 12',
    'save 1',
    'fetch 12',
  ]);
  expect(outcome).toMatchObject({ saved: ['出站订阅'], failed: [] });
});

// The panel would quietly make it ten minutes.
it('asks for a pause between updates that can be', async () => {
  list = [feed(1), { ...feed(2), updateInterval: 30 }];
  const { result } = renderHook(useFeedSheet, { wrapper });
  await waitFor(() => expect(result.current?.now.feeds).toHaveLength(2));
  act(() => result.current?.put('feeds.0.updateInterval', -60));
  await act(async () => void (await apply()));
  expect(result.current?.problem('feeds.0.updateInterval')).toBe('不能小于 1\u00a0分钟');
  expect(result.current?.problem('feeds.1.updateInterval')).toBeUndefined();
});

// The English half was once the source of a call, quotes and all: “count(f.outboundCount …)”.
it('counts what a subscription brought in either language', () => {
  const brought = { ...feed(1), outboundCount: 2, lastUpdated: 0 };
  const { container, rerender } = render(<>{feedState(brought)}</>);
  expect(container.textContent).toMatch(/^2\u00a0个出站/);
  setLang('en');
  rerender(<>{feedState(brought)}</>);
  expect(container.textContent).toMatch(/^2\u00a0outbounds/);
});

it('says in words why a subscription could not be fetched', () => {
  const lastError = 'Get sub.example.com: context deadline exceeded';
  const { container } = render(<>{feedState({ ...feed(1), lastError })}</>);
  expect(container.textContent).toBe('连接超时');
});

it.each([
  ['dropped 1 outbound(s): NAS: it connects to the private/internal address', 2, false],
  ['only the first 5000 links of the document are loaded', 5000, false],
  ['dropped 1 outbound(s): NAS: it connects to the private/internal address', 0, true],
  // What an earlier update brought is still in use.
  ['Get sub.example.com: context deadline exceeded', 2, true],
])('heads the page with a failed update only when it was one: %s, %i in use', async (...told) => {
  const [lastError, outboundCount, failed] = told;
  list = [{ ...feed(1), remark: 'Trip', lastError, outboundCount }];
  const router = createMemoryRouter([{ path: '/', element: <FeedsPage /> }]);
  render(<RouterProvider router={router} />, { wrapper });
  await screen.findByText('Trip');
  expect(screen.queryAllByText('Trip 更新失败')).toHaveLength(failed ? 1 : 0);
});
