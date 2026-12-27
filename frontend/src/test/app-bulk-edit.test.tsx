import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';

import { EditPeople } from '@/app/pages/people/edit';
import { view } from '@/app/ui/view';
import { queryClient } from '@/queryClient';

let asked: unknown;
const ok = (obj: unknown = null) => HttpResponse.json({ success: true, msg: '', obj });
const server = setupServer(
  http.get('*/csrf-token', () => ok('t')),
  http.post('*/setting/defaultSettings', () => ok({})),
  http.get('*/clients/list', () =>
    ok(['林晚', '陈默', '小满'].map((email, i) => ({ id: i + 1, email, enable: true }))),
  ),
  http.get('*/inbounds/options', () => ok([])),
  http.post('*/clients/bulkAdjust', async ({ request }) => {
    asked = await request.json();
    return ok({ skipped: [] });
  }),
);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());
afterEach(() => {
  cleanup();
  queryClient.clear();
});

// It used to say 0: the number of mistakes in the form had taken the name of the number of users.
it('says how many users it changed', async () => {
  const router = createMemoryRouter(
    [
      { path: '/users/edit', element: <EditPeople /> },
      { path: '/users', element: <p>用户页</p> },
    ],
    { initialEntries: ['/users/edit?ids=1,2'] },
  );
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  const send = await screen.findByRole('button', { name: '应用到 2\u00a0个用户' });
  const days = screen.getByLabelText(/^延长有效期/);
  fireEvent.focus(days);
  fireEvent.change(days, { target: { value: '30' } });
  fireEvent.blur(days);
  await waitFor(() => expect(send).toHaveProperty('disabled', false));
  fireEvent.click(send);
  await screen.findByText('用户页');
  expect(asked).toMatchObject({ emails: ['林晚', '陈默'], addDays: 30 });
  expect(view.get().toast?.text).toBe('已更新 2\u00a0个用户');
});
