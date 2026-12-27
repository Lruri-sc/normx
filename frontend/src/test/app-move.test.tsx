import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest';

import { MoveEntry } from '@/app/pages/entry/move';
import { view } from '@/app/ui/view';
import { queryClient } from '@/queryClient';

/** A panel with one entrance and one other server, which may or may not know this panel. */
let known: boolean;
let admin: boolean;
let needs: string;
let scheme: string;
let move: { phase: string; step: string } | null;
let on: number | null;
let at: number;
const ok = (obj: unknown = null) => HttpResponse.json({ success: true, msg: '', obj });
const no = (reason: string, obj: unknown = null) =>
  HttpResponse.json({ success: false, msg: '无法迁移。', reason, obj }, { status: 409 });
const holds = (what: string) => no(`needs ${what}`, { nodeId: at, needs: what });
const none = Object.fromEntries(
  ['active', 'client', 'depleted', 'disabled', 'inbound', 'online'].map((what) => [
    `${what}Count`,
    0,
  ]),
);
const entry = {
  id: 7,
  protocol: 'vless',
  remark: '网页',
  tag: 'in-443-tcp',
  port: 443,
  listen: '',
  enable: true,
  settings: { clients: [] },
  streamSettings: { network: 'tcp', security: 'none' },
  sniffing: {},
};
const server = setupServer(
  http.get('*/csrf-token', () => ok('t')),
  http.post('*/setting/defaultSettings', () => ok({ serverName: '东京' })),
  http.get('*/nodes/overview', () =>
    ok({
      nodes: [{ id: 2, name: '大阪', address: 'o.test', scheme, enable: true, status: 'online' }],
      master: { counts: none },
      fleet: none,
    }),
  ),
  http.get('*/inbounds/list/slim', () => ok([{ ...entry, nodeId: on }])),
  http.get('*/inbounds/get/7', () => ok(entry)),
  http.get('*/hosts/byInbound/7', () => ok([])),
  http.get('*/inbounds/7/fallbacks', () => ok([])),
  http.get('*/clients/list', () => ok([])),
  http.get('*/inbounds/move/7/status', () =>
    ok(move && { operationId: 'op', inboundId: 7, sourceNodeId: 0, targetNodeId: 2, ...move }),
  ),
  http.post('*/inbounds/move/7/preview', () => {
    if (needs) return holds(needs);
    return known ? ok({ snapshotDigest: 'seen' }) : holds('enroll');
  }),
  http.post('*/inbounds/move/enroll/2', () => {
    if (!admin) return holds('token');
    known = true;
    return ok();
  }),
  http.post('*/inbounds/move/7/reserve', async ({ request }) => {
    const { snapshotDigest } = (await request.json()) as { snapshotDigest: string };
    if (snapshotDigest !== 'seen') return no('inbound move identity changed');
    move = { phase: 'reserved', step: '' };
    return ok({ operationId: 'op', ...move });
  }),
  http.post('*/inbounds/move/operation/op/start', () => {
    move = { phase: 'executing', step: 'capture_source' };
    return ok();
  }),
);
beforeAll(() => server.listen({ onUnhandledFrame: 'bypass' }));
afterAll(() => server.close());
beforeEach(() => {
  [known, admin, needs, scheme, move, on, at] = [false, true, '', 'https', null, null, 2];
});
afterEach(() => {
  cleanup();
  queryClient.clear();
});

function open() {
  const router = createMemoryRouter(
    [
      { path: '/network/entries/:id/move', element: <MoveEntry /> },
      { path: '/network/entries/:id', element: <p>入站页</p> },
    ],
    { initialEntries: ['/network/entries/7/move'] },
  );
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
}
const press = async (name: string) => {
  await waitFor(() =>
    expect(screen.getByRole('button', { name })).toHaveProperty('disabled', false),
  );
  fireEvent.click(screen.getByRole('button', { name }));
};

// Either panel forgets the other when it restarts, so this is the usual state, not a rare one.
it('introduces the two servers to each other as part of the move', async () => {
  open();
  await press('开始迁移');
  await screen.findByRole('button', { name: '迁移中…' });
  expect(move).toEqual({ phase: 'executing', step: 'capture_source' });
});

it('leads to the token when the server does not let it move anything', async () => {
  admin = false;
  open();
  await press('开始迁移');
  const link = await screen.findByRole('link', { name: '更换令牌' });
  expect(link.getAttribute('href')).toBe('/servers/2?at=apiToken');
  expect(move).toBeNull();
});

it.each([
  ['https', 'http', '修改连接设置', '/servers/2?at=scheme'],
  ['https', 'https', '修改连接设置', '/servers/2?at=tlsVerifyMode'],
  ['update', 'https', '更新面板', '/servers/2'],
  ['core', 'https', '启动 Xray', '/servers/2'],
  ['core', 'https', '启动 Xray', '/', 0],
])(
  'needing %s over %s, it leads to where that is changed',
  async (what, how, name, to, who = 2) => {
    [needs, scheme, at] = [what, how, who];
    open();
    expect((await screen.findByRole('link', { name })).getAttribute('href')).toBe(to);
  },
);

// The list has it under its new server by then, which turns “the other server” around.
it('says where it went once it is there', async () => {
  open();
  await press('开始迁移');
  await screen.findByRole('button', { name: '迁移中…' });
  [move, on] = [{ phase: 'completed', step: '' }, 2];
  await screen.findByText('入站页', undefined, { timeout: 4000 });
  expect(view.get().toast?.text).toContain('已迁移到大阪');
});
