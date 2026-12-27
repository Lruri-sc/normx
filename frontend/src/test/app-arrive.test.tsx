import { act, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createRoot } from 'react-dom/client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { setupHttp } from '@/api/http-init';
import { arrive } from '@/app/arrive';
import { queryClient } from '@/queryClient';

const HERE = '/assets/index-1.js';
const meta = (name: string, content: string) => `<meta name="${name}" content="${content}">`;
/** The page the server has for whoever is signed in. */
const panel = (file = HERE) =>
  `<!doctype html><html><head>${meta('csrf-token', 'new')}${meta('panel-version', '3.99.1')}${meta(
    'db-type',
    'postgres',
  )}<script type="module" src="${file}"></script></head><body><div id="app"></div></body></html>`;
const door = '<!doctype html><html><head><script type="module" src="/assets/login-1.js"></script>';
let page: () => Response;
let tokens: (string | null)[] = [];
const html = (text: string) => HttpResponse.html(text);
const ok = (obj: unknown) => HttpResponse.json({ success: true, msg: '', obj });
const server = setupServer(
  http.get('*/panel/api/server/status', () => ok({ uptime: 100, xray: { state: 'running' } })),
  http.all('*/panel/api/*', ({ request }) => {
    if (request.method === 'POST') tokens.push(request.headers.get('X-CSRF-Token'));
    return ok(null);
  }),
  http.get('*/panel*', () => page()),
);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

const real = window.location;
const reload = vi.fn();
let app: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(() => {
  page = () => html(panel());
  tokens = [];
  reload.mockClear();
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: new Proxy({} as Location, {
      get: (_, key) => (key === 'reload' ? reload : Reflect.get(real, key, real)),
    }),
  });
  document.head.innerHTML = `${meta('csrf-token', 'old')}<link rel="prefetch" href="${HERE}">`;
  setupHttp();
  app = document.body.appendChild(document.createElement('div'));
  root = createRoot(app);
  act(() => root.render('登录'));
});
afterEach(() => {
  act(() => root.unmount());
  app.remove();
  queryClient.clear();
  Object.defineProperty(window, 'location', { configurable: true, value: real });
});
const comeIn = (at: string) => {
  window.history.replaceState(null, '', at);
  return act(() => arrive(root));
};

describe('the login page turns into the panel', () => {
  it('under the address of the panel, with what only the page of the panel is told', async () => {
    await comeIn('/');
    expect(real.pathname).toBe('/panel/');
    expect(await screen.findByRole('heading', { level: 1, name: '暂无入站' })).toBeTruthy();
    expect(app.textContent).toContain('3.99.1');
    expect(screen.getByRole('button', { name: '下载 SQLite 格式' })).toBeTruthy();
    // The one the login page came with died when the session began.
    await waitFor(() => expect(tokens.length).toBeGreaterThan(0));
    expect(new Set(tokens)).toEqual(new Set(['new']));
    expect(reload).not.toHaveBeenCalled();
  });

  it('at the page that was asked for', async () => {
    await comeIn('/panel/settings/backup?at=tgBotBackup');
    expect(real.pathname + real.search).toBe('/panel/settings/backup?at=tgBotBackup');
    expect(await screen.findByRole('link', { name: '设置' })).toHaveProperty('ariaCurrent', 'page');
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('the page is loaded anew', () => {
  it.each([
    [
      'the panel was updated while the login page was open',
      () => html(panel('/assets/index-2.js')),
    ],
    ['the browser did not keep the session', () => html(door)],
    ['the panel went away again', () => HttpResponse.error()],
    ['a proxy in between answers instead', () => new HttpResponse('busy', { status: 502 })],
  ])('when %s', async (_, answer) => {
    page = answer;
    await comeIn('/');
    expect(reload).toHaveBeenCalledTimes(1);
    expect(app.textContent).toBe('登录');
    expect(real.pathname).toBe('/');
  });
});
