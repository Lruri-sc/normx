import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { delay, http, HttpResponse } from 'msw';

import { setupHttp, UNREACHED } from '@/api/http-init';
import { HttpUtil } from '@/utils';

import { CSRF_TOKEN } from './msw/handlers';
import { server } from './msw/server';

const ORIGIN = 'http://localhost';

// fetch rejects with a browser-specific TypeError ("Failed to fetch", "Load failed", ...)
// when the panel does not answer; the pages need one they can put into words.
describe('HttpUtil when the panel does not answer', () => {
  beforeEach(() => {
    vi.stubGlobal('document', { querySelector: () => null });
    window.X_UI_BASE_PATH = ORIGIN;
    setupHttp();
    server.use(
      http.get(`${ORIGIN}/csrf-token`, () => HttpResponse.json({ success: true, obj: CSRF_TOKEN })),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete window.X_UI_BASE_PATH;
  });

  it('reports a dropped connection with its own message, not the browser text', async () => {
    server.use(
      http.post(`${ORIGIN}/panel/api/test`, () => HttpResponse.error()),
      http.get(`${ORIGIN}/panel/api/test`, () => HttpResponse.error()),
    );

    const post = await HttpUtil.post('/panel/api/test', { a: 1 });
    const get = await HttpUtil.get('/panel/api/test');

    expect(post).toMatchObject({ success: false, msg: UNREACHED });
    expect(get).toMatchObject({ success: false, msg: UNREACHED });
  });

  it('reports a request that timed out the same way', async () => {
    server.use(
      http.post(`${ORIGIN}/panel/api/test`, async () => {
        await delay(500);
        return HttpResponse.json({ success: true });
      }),
    );

    const msg = await HttpUtil.post('/panel/api/test', undefined, { timeout: 20 });

    expect(msg).toMatchObject({ success: false, msg: UNREACHED });
  });

  // MSW cannot cut a body short without tripping undici, so fetch hands back the broken body.
  it.each([
    ['a timeout', new DOMException('The operation was aborted due to timeout', 'TimeoutError')],
    ['a dropped connection', new TypeError('terminated')],
  ])('reports %s while the body is still arriving the same way', async (_, failure) => {
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"success":'));
        controller.error(failure);
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(body, { headers: { 'Content-Type': 'application/json' } })),
    );

    const msg = await HttpUtil.get('/panel/api/test', undefined);

    expect(msg).toMatchObject({ success: false, msg: UNREACHED });
  });

  it('recognises the timeout without AbortSignal.any too', async () => {
    const any = Object.getOwnPropertyDescriptor(AbortSignal, 'any');
    Object.defineProperty(AbortSignal, 'any', { value: undefined, configurable: true });
    onTestFinished(() => {
      if (any) Object.defineProperty(AbortSignal, 'any', any);
    });
    server.use(
      http.post(`${ORIGIN}/panel/api/test`, async () => {
        await delay(500);
        return HttpResponse.json({ success: true });
      }),
    );

    const msg = await HttpUtil.post('/panel/api/test', undefined, {
      timeout: 20,
      signal: new AbortController().signal,
    });

    expect(msg).toMatchObject({ success: false, msg: UNREACHED });
  });

  it('does not report a request its caller aborted as an unanswered one', async () => {
    server.use(
      http.post(`${ORIGIN}/panel/api/test`, async () => {
        await delay(500);
        return HttpResponse.json({ success: true });
      }),
    );
    const request = new AbortController();

    const pending = HttpUtil.post('/panel/api/test', undefined, {
      signal: request.signal,
    });
    request.abort();
    const msg = await pending;

    expect(msg.success).toBe(false);
    expect(msg.msg).not.toBe(UNREACHED);
  });
});
