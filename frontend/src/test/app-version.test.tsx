import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { page as config } from '@/app/pages/config';
import { Panel } from '@/app/panel';
import { discard } from '@/app/ui/sheet';
import { hush, tell, view } from '@/app/ui/view';
import { queryClient } from '@/queryClient';

/** The page was loaded from a panel of this version, and stays open from then on. */
const LOADED = '3.13.1';
const NEXT = '3.13.2';
let runs = LOADED;
const ok = (obj: unknown) => HttpResponse.json({ success: true, msg: '', obj });
const server = setupServer(
  http.get('*/server/status', () =>
    ok({ uptime: 100, xray: { state: 'running' }, panelVersion: runs }),
  ),
  http.get('*/server/getPanelUpdateInfo', () =>
    ok({ channel: 'stable', latestVersion: `v${NEXT}`, updateAvailable: runs !== NEXT }),
  ),
  http.post('*/setting/all', () => ok({ webPort: 2053, sessionMaxAge: 60 })),
  http.post('*/panel/api/xray', () =>
    ok(JSON.stringify({ xraySetting: { outbounds: [{ tag: 'direct', protocol: 'freedom' }] } })),
  ),
  http.all('*/panel/api/*', () => ok(null)),
);
beforeAll(() => server.listen({ onUnhandledFrame: 'bypass' }));
afterAll(() => server.close());

const real = window.location;
const assign = vi.fn();
beforeEach(() => {
  runs = LOADED;
  assign.mockClear();
  window.X_UI_BASE_PATH = '/way/';
  document.head.innerHTML = `<meta name="panel-version" content="${LOADED}">`;
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: new Proxy({} as Location, {
      get: (_, key) => (key === 'assign' ? assign : Reflect.get(real, key, real)),
    }),
  });
  // Only what is asked for again and again; an answer still takes the time it takes.
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
});
afterEach(() => {
  vi.useRealTimers();
  act(() => {
    discard();
    config.set({ typed: undefined });
    hush();
    view.set({ busy: '' });
  });
  queryClient.clear();
  Object.defineProperty(window, 'location', { configurable: true, value: real });
  delete window.X_UI_BASE_PATH;
  window.history.replaceState(null, '', '/');
});

const text = () => document.querySelector('main')?.textContent ?? '';
const open = async (at: string) => {
  window.history.replaceState(null, '', `/way/panel${at}`);
  render(<Panel />);
  await screen.findAllByRole('heading', { level: 1 });
};
/** Somebody updates the panel from a terminal, and the page that shows its version hears of it. */
const update = async () => {
  await waitFor(() => expect(text()).toContain(LOADED));
  runs = NEXT;
  await act(() => vi.advanceTimersByTimeAsync(2000));
  await waitFor(() => expect(text()).toContain(NEXT));
};
const press = (role: 'link' | 'button', name: string) =>
  fireEvent.click(screen.getByRole(role, { name }));

describe('a page that stays open while the panel is updated', () => {
  it.each([
    ['below the categories of the settings', '/settings/access'],
    ['next to the check for updates', '/settings/backup'],
    ['on the overview', '/'],
  ])('shows the version that runs now %s', async (_, at) => {
    await open(at);
    await update();
    expect(text()).not.toContain(LOADED);
  });

  it('no longer offers what has been installed meanwhile', async () => {
    await open('/settings/backup');
    press('button', '检查更新');
    expect(await screen.findByText(`有新版本 v${NEXT}，安装后将重启面板`)).toBeTruthy();
    await update();
    await waitFor(() => expect(text()).not.toContain('有新版本'));
    press('button', '检查更新');
    expect(await screen.findByText('已是最新版本')).toBeTruthy();
  });

  it('is the old interface, so the next page comes from the server', async () => {
    await open('/users');
    press('link', '设置');
    await update();
    expect(assign).not.toHaveBeenCalled();
    press('link', '用户');
    expect(assign.mock.calls).toEqual([['/way/panel/users']]);
    expect(real.pathname).toBe('/way/panel/settings');
  });

  // Loading a page anew ends all of these, and going to another one never did.
  it.each([
    [
      'something is unsaved',
      '/settings/access',
      async () => {
        fireEvent.change(await screen.findByLabelText(/^端口/), { target: { value: '2054' } });
        await screen.findByText(/1 项更改/);
      },
    ],
    [
      'half a document has been typed',
      '/network/config',
      async () => {
        const box = await screen.findByLabelText<HTMLTextAreaElement>('完整配置');
        await waitFor(() => expect(box.value).toContain('freedom'));
        fireEvent.change(box, { target: { value: '{ "log": ' } });
        await screen.findByRole('button', { name: '放弃' });
      },
    ],
    [
      'something is still running',
      '/settings/access',
      async () => act(() => view.set({ busy: 'x' })),
    ],
    [
      'the last thing done can be undone',
      '/settings/access',
      async () => {
        act(() => tell('已删除', '撤销', () => {}));
        await screen.findByRole('button', { name: '撤销' });
      },
    ],
  ])('is not left for good while %s', async (_, at, begin) => {
    await open(at);
    await begin();
    press('link', '设置');
    await update();
    press('link', '用户');
    await screen.findByRole('heading', { level: 1, name: '暂无用户' });
    expect(assign).not.toHaveBeenCalled();
    expect(real.pathname).toBe('/way/panel/users');
  });
});
