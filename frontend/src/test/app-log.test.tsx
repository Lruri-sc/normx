import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';

import { Log } from '@/app/pages/log';
import { hush, view } from '@/app/ui/view';
import { queryClient } from '@/queryClient';

let lines: string[] = [];
const ok = (obj: unknown) => HttpResponse.json({ success: true, msg: '', obj });
const server = setupServer(
  http.get('*/csrf-token', () => ok('t')),
  http.post('*/server/logs/:count', () => ok(lines)),
  http.all('*/panel/api/*', () => ok(null)),
);
beforeAll(() => server.listen({ onUnhandledFrame: 'bypass' }));
afterAll(() => server.close());
afterEach(() => {
  cleanup();
  hush();
  queryClient.clear();
});

const first = '2026/12/26 04:00:00 INFO - Web server running';
const later = '2026/12/26 04:01:00 INFO - Xray restarted';

// Without a word, a press that brings the same lines back looks like a dead one.
it.each([
  ['nothing', [first], '暂无新日志'],
  ['a line', [later, first], undefined],
])('says so only when a refresh brings %s new', async (_, next, said) => {
  lines = [first];
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={createMemoryRouter([{ path: '*', element: <Log /> }])} />
    </QueryClientProvider>,
  );
  await screen.findByText('Web server running');
  lines = next;
  await act(async () => screen.getByRole('button', { name: '刷新' }).click());
  if (next.includes(later)) await screen.findByText('Xray restarted');
  expect(view.get().toast?.text).toBe(said);
});
