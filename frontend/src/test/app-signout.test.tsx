import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { Panel } from '@/app/panel';
import { discard, hasChanges } from '@/app/ui/sheet';
import { hush, view } from '@/app/ui/view';
import { queryClient } from '@/queryClient';

const ok = (obj: unknown) => HttpResponse.json({ success: true, msg: '', obj });
const refused = () =>
  HttpResponse.json({
    success: false,
    msg: 'Something went wrong',
    reason: 'the panel could not end this session',
    obj: null,
  });
let logout: () => Response;
const server = setupServer(
  http.get('*/csrf-token', () => ok('t')),
  http.get('*/server/status', () => ok({ uptime: 100, xray: { state: 'running' } })),
  http.post('*/setting/all', () => ok({ webPort: 2053, sessionMaxAge: 60 })),
  http.post('*/logout', () => logout()),
  http.all('*/panel/api/*', () => ok(null)),
);
beforeAll(() => server.listen({ onUnhandledFrame: 'bypass' }));
afterAll(() => server.close());

const real = window.location;
const replace = vi.fn();
beforeEach(() => {
  replace.mockClear();
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: new Proxy({} as Location, {
      get: (_, key) => (key === 'replace' ? replace : Reflect.get(real, key, real)),
    }),
  });
});
afterEach(() => {
  act(() => {
    discard();
    hush();
    view.set({ busy: '' });
  });
  queryClient.clear();
  Object.defineProperty(window, 'location', { configurable: true, value: real });
  window.history.replaceState(null, '', '/');
});

// Leaving the page would hide that the session still runs, with every copy of its cookie.
it.each([
  ['could not end the session', refused, '退出失败，请重试'],
  ['is not there', () => HttpResponse.error(), '面板无响应，请确认面板正在运行'],
])('stays on the page while the panel %s, and leaves once it did', async (_, answer, words) => {
  window.history.replaceState(null, '', '/panel/settings/account');
  render(<Panel />);
  fireEvent.click(await screen.findByRole('switch', { name: 'LDAP 同步' }));
  const leave = () => fireEvent.click(screen.getByRole('button', { name: /^退出登录/ }));

  logout = answer;
  leave();
  expect(await screen.findByText(words)).toBeTruthy();
  expect(replace).not.toHaveBeenCalled();
  expect(hasChanges()).toBe(true);

  logout = () => HttpResponse.json({ success: true });
  leave();
  await waitFor(() => expect(replace.mock.calls).toEqual([['/']]));
  expect(hasChanges()).toBe(false);
});
