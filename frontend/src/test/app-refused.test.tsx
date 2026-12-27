import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { post, why } from '@/app/api';
import { useSettingsSheet } from '@/app/data/settings';
import { setLang } from '@/app/ui/lang';
import { apply, forget } from '@/app/ui/sheet';
import { queryClient } from '@/queryClient';

import { FRESH } from './fresh-settings';

/** A panel that refuses whatever it is asked, for the reason a test gives it. */
let reason = '';
const ok = (obj: unknown = null) => HttpResponse.json({ success: true, msg: '', obj });
const no = () => HttpResponse.json({ success: false, msg: `保存 (${reason})`, reason, obj: null });
const server = setupServer(
  http.get('*/csrf-token', () => ok('t')),
  http.post('*/panel/api/setting/all', () => ok(FRESH)),
  http.post('*/panel/api/setting/defaultSettings', () => ok({})),
  http.get('*/panel/api/inbounds/list/slim', () => ok([])),
  http.post('*/panel/api/setting/update', no),
  http.post('*/panel/api/setting/testTgBot', no),
  http.post('*/panel/api/server/importDB', () => new HttpResponse('<html>', { status: 413 })),
);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());
afterEach(() => {
  act(() => forget('settings'));
  queryClient.clear();
  setLang('zh');
});

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
);

describe('what the panel refuses', () => {
  it('is put in words once, so no part of the reason is lost', async () => {
    setLang('en');
    reason = 'telegram API test failed: API unreachable: telego: getMe: dial tcp: i/o timeout';
    const refused = await post('/setting/testTgBot').catch((error: unknown) => error);
    expect(why(refused)).toBe('Can’t connect to Telegram: connection timed out');
  });

  it('is in words when a proxy in front of the panel says no', async () => {
    const refused = await post('/server/importDB').catch((error: unknown) => error);
    expect(why(refused)).toBe('文件过大，超出反向代理的限制');
  });

  // The words differ by language, so the row is found by what the server wrote.
  it.each([
    [
      "the panel's web listener cannot listen on 10.9.9.9: bind: can't assign requested address; use an address this server has",
      'webListen',
      '10.9.9.9',
      '本机没有该 IP',
    ],
    [
      "the panel's web listener cannot open port 443: listen tcp :443: bind: address already in use",
      'webPort',
      443,
      '该端口已被其他程序占用',
    ],
    [
      "the panel's web listener cannot open port 80: listen tcp :80: bind: permission denied",
      'webPort',
      80,
      '面板没有使用 1024 以下端口的权限',
    ],
    [
      "the panel's subscription listener cannot use port 443: it is already used by inbound 'CDN' (#2) on *",
      'subPort',
      443,
      '该端口已被入站“CDN”使用',
    ],
  ])('%s', async (said, key, value, words) => {
    reason = said;
    const { result } = renderHook(() => useSettingsSheet(), { wrapper });
    await waitFor(() => expect(result.current).not.toBeNull());
    act(() => result.current?.put(key, value));
    await act(async () => {
      await apply();
    });
    expect(result.current?.problem(key)).toBe(words);
  });
});
