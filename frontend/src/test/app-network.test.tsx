import { QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, RouterProvider } from 'react-router';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';

import { Home } from '@/app/pages/home';
import { Network } from '@/app/pages/network';
import { forget } from '@/app/ui/sheet';
import { queryClient } from '@/queryClient';

// Lines are drawn between places on the screen, and there is no screen here.
vi.mock('@/app/pages/network/wires', () => ({ Wires: () => null }));

/** The network as one server knows it: which rules there are, and which exits got no answer. */
let rules: object[] = [];
let silent: string[] = [];
const vless = (tag: string) => ({ tag, protocol: 'vless', settings: { address: '127.0.0.1' } });
const ok = (obj: unknown) => HttpResponse.json({ success: true, msg: '', obj });
const server = setupServer(
  http.get('*/csrf-token', () => ok('t')),
  http.post('*/panel/api/xray', () =>
    ok(
      JSON.stringify({
        xraySetting: {
          outbounds: [{ tag: 'direct', protocol: 'freedom' }, vless('tokyo'), vless('osaka')],
          routing: { rules, balancers: [{ tag: '东京组', selector: ['tokyo', 'osaka'] }] },
          observatory: { subjectSelector: ['tokyo', 'osaka'] },
        },
      }),
    ),
  ),
  http.get('*/inbounds/list/slim', () =>
    ok([{ id: 1, remark: '网页', port: 443, protocol: 'vless', tag: 'in-1', enable: true }]),
  ),
  http.get('*/server/xrayObservatory', () =>
    ok(silent.map((tag) => ({ tag, alive: false, lastTryTime: 1 }))),
  ),
  http.get('*/server/status', () =>
    ok({ uptime: 100, xray: { state: 'running', errorMsg: '', version: '26.12.1' } }),
  ),
  http.post('*/xray/balancerStatus', () => ok({})),
  http.all('*/panel/api/*', () => ok(null)),
);
beforeAll(() => server.listen({ onUnhandledFrame: 'bypass' }));
afterAll(() => server.close());
afterEach(() => {
  cleanup();
  forget('core');
  queryClient.clear();
});

const toTokyo = { type: 'field', domain: ['domain:a.com'], outboundTag: 'tokyo' };
const show = (page: ReactNode, now: { rules: object[]; silent: string[] }) => {
  ({ rules, silent } = now);
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={createMemoryRouter([{ path: '*', element: page }])} />
    </QueryClientProvider>,
  );
};
const titleWith = async (now: { rules: object[]; silent: string[] }) => {
  show(<Network />, now);
  if (silent.length) await waitFor(() => expect(screen.getAllByText('不可用')).toBeTruthy());
  return (await screen.findByRole('heading', { level: 1 })).textContent;
};

it('names an exit out of reach only while something uses it', async () => {
  expect(await titleWith({ rules: [toTokyo], silent: ['osaka'] })).toBe('运行正常');
  cleanup();
  queryClient.clear();
  expect(await titleWith({ rules: [toTokyo], silent: ['osaka', 'tokyo'] })).toBe(
    'tokyo\u00a0不可用',
  );
});

it('takes a group for unreachable only when every exit in it is', async () => {
  const toGroup = { type: 'field', domain: ['domain:a.com'], balancerTag: '东京组' };
  expect(await titleWith({ rules: [toGroup], silent: ['osaka'] })).toBe('运行正常');
  cleanup();
  queryClient.clear();
  expect(await titleWith({ rules: [toGroup], silent: ['osaka', 'tokyo'] })).toBe('东京组不可用');
});

it('is not called “all is well” on the front page while what is in use is out of reach', async () => {
  show(<Home />, { rules: [toTokyo], silent: ['osaka'] });
  expect(await screen.findByText('一切正常')).toBeTruthy();
  cleanup();
  queryClient.clear();
  show(<Home />, { rules: [toTokyo], silent: ['tokyo'] });
  expect(await screen.findByText('tokyo\u00a0不可用', { normalizer: (s) => s })).toBeTruthy();
});
