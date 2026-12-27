import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/api/http-init', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/http-init')>()),
  httpRequest: vi.fn(),
}));

import { HttpError, httpRequest } from '@/api/http-init';
import { HttpUtil } from '@/utils';

const answer = (data: unknown) =>
  vi.mocked(httpRequest).mockResolvedValue({ ok: true, status: 200, statusText: 'OK', data });

describe('HttpUtil', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('unwraps an answer', async () => {
    answer({ success: true, msg: 'done', obj: { id: 1 } });
    expect(await HttpUtil.post('/x', { a: 1 })).toEqual({
      success: true,
      msg: 'done',
      obj: { id: 1 },
      reason: 'done',
    });
  });

  // `msg` starts with the name of the request, in the language of the server.
  it('keeps the reason of a refusal apart from its message', async () => {
    answer({ success: false, msg: 'Save (port in use)', reason: 'port in use', obj: null });
    expect(await HttpUtil.post('/x')).toMatchObject({ success: false, reason: 'port in use' });
  });

  it('takes the reason out of the body of a failed request', async () => {
    const body = { success: false, msg: 'Save (bad input)', reason: 'bad input' };
    vi.mocked(httpRequest).mockRejectedValue(new HttpError(400, 'Bad Request', body));
    expect(await HttpUtil.post('/x')).toMatchObject({ success: false, reason: 'bad input' });
  });

  it('falls back to the message when a failed request says no more', async () => {
    vi.mocked(httpRequest).mockRejectedValue(new HttpError(502, 'Bad Gateway', '<html>'));
    expect(await HttpUtil.get('/x')).toMatchObject({
      success: false,
      reason: 'Request failed with status 502',
    });
  });

  it('does not take an empty body for a success', async () => {
    answer('');
    expect(await HttpUtil.get('/x')).toMatchObject({ success: false, msg: 'No response data' });
  });
});
