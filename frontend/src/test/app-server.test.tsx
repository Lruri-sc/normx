import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';

import { useServerSheet } from '@/app/data/server-doc';
import { useNodes } from '@/app/data/nodes';
import { apply, forget } from '@/app/ui/sheet';
import { queryClient } from '@/queryClient';

/** A panel that stores another way out before it tries it, and any other change only after. */
let node: Record<string, unknown>;
const none = Object.fromEntries(
  ['active', 'client', 'depleted', 'disabled', 'inbound', 'online'].map((what) => [
    `${what}Count`,
    0,
  ]),
);
const ok = (obj: unknown = null) => HttpResponse.json({ success: true, msg: '', obj });
const server = setupServer(
  http.get('*/csrf-token', () => ok('t')),
  http.get('*/nodes/overview', () => ok({ nodes: [node], master: { counts: none }, fleet: none })),
  http.post('*/nodes/update/2', async ({ request }) => {
    const next = (await request.json()) as typeof node;
    if (next.outboundTag !== node.outboundTag) node = { ...node, ...next };
    return HttpResponse.json({
      success: false,
      msg: '修改节点',
      reason: 'Get "https://o.test:2053/panel/api/server/status": context deadline exceeded',
      obj: null,
    });
  }),
);
beforeAll(() => server.listen({ onUnhandledFrame: 'bypass' }));
afterAll(() => server.close());
afterEach(() => {
  cleanup();
  forget('server:2');
  queryClient.clear();
});

async function change(key: string, value: unknown) {
  node = {
    id: 2,
    name: '大阪',
    address: 'o.test',
    scheme: 'https',
    port: 2053,
    basePath: '/',
    tlsVerifyMode: 'verify',
    hasApiToken: true,
    enable: true,
    outboundTag: '',
    status: 'online',
  };
  const { result } = renderHook(() => useServerSheet(useNodes().nodes[0]), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
  await waitFor(() => expect(result.current?.now.name).toBe('大阪'));
  act(() => result.current!.put(key, value));
  return act(() => apply());
}

it('says another way out is stored even when nothing is reached that way', async () => {
  const { saved, failed, said } = await change('outboundTag', 'tokyo');
  expect([saved, failed]).toEqual([['大阪'], []]);
  expect(said).toContain('连接超时');
});

it('says any other change that fails was not stored', async () => {
  const { saved, failed } = await change('port', 2054);
  expect(saved).toEqual([]);
  expect(failed).toEqual([{ name: '大阪', why: expect.stringContaining('连接超时') }]);
});
