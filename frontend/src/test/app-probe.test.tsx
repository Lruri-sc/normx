import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';

import { probeNode, restartNode } from '@/app/data/nodes';
import { queryClient } from '@/queryClient';

let refusal = '';
const none = Object.fromEntries(
  ['active', 'client', 'depleted', 'disabled', 'inbound', 'online'].map((what) => [
    `${what}Count`,
    0,
  ]),
);
const server = setupServer(
  http.get('*/csrf-token', () => HttpResponse.json({ success: true, msg: '', obj: 't' })),
  http.post('*/nodes/probe/2', () =>
    HttpResponse.json({ success: false, msg: '测试失败', reason: refusal, obj: null }),
  ),
  http.get('*/nodes/overview', () =>
    HttpResponse.json({
      success: true,
      msg: '',
      obj: {
        nodes: [{ id: 2, name: '大阪', enable: true, status: 'online', latencyMs: 41 }],
        master: { counts: none },
        fleet: none,
      },
    }),
  ),
);
beforeAll(() => server.listen({ onUnhandledFrame: 'bypass' }));
afterAll(() => server.close());
afterEach(() => queryClient.clear());

// A slow server often reports in by itself while it is being asked, and the panel then drops the older answer.
it('takes what the server reported meanwhile', async () => {
  refusal = 'node changed or received a newer heartbeat while probing';
  expect(await probeNode(2)).toMatchObject({ status: 'online', latencyMs: 41 });
});

it('still passes on why a server could not be asked', async () => {
  refusal = 'record not found';
  await expect(probeNode(2)).rejects.toMatchObject({ raw: 'record not found' });
});

// Its report is written every other second, so right after a start it still tells of the stop.
it('waits for a started Xray to show up in what the server reports', async () => {
  const states = ['error', 'stop', 'running', 'running'];
  const seen: (string | undefined)[] = [];
  server.use(
    http.post('*/nodes/restartXray/2', () => HttpResponse.json({ success: true, msg: '' })),
    http.post('*/nodes/probe/2', () => {
      seen.push(states[seen.length]);
      const obj = { status: 'online', latencyMs: 1, xrayState: seen.at(-1) };
      return HttpResponse.json({ success: true, msg: '', obj });
    }),
  );
  vi.useFakeTimers({ toFake: ['setTimeout'], shouldAdvanceTime: true, advanceTimeDelta: 200 });
  await restartNode(2, 'xray').finally(() => vi.useRealTimers());
  expect(seen).toEqual(['error', 'stop', 'running']);
});
