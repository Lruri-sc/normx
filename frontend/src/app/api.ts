import { HttpError, httpRequest, NetworkError } from '@/api/http-init';
import type { HttpRequestOptions } from '@/api/http-init';
import { HttpUtil } from '@/utils';
import type { Msg } from '@/utils';

import { plain } from './reason';
import { L, sentence } from './ui/lang';
import { during, tell } from './ui/view';

/** The panel said no. `message` is why, in words, after whose it is; `raw` is what it wrote and
 *  `about` what it sent along. */
export class Refused extends Error {
  raw: string;
  about: unknown;
  constructor(raw = '', whose = '', about: unknown = null) {
    const words = plain(raw) || L('未返回原因', 'no reason was given');
    super(whose ? whose + L('：', ': ') + words : words);
    this.raw = raw;
    this.about = about;
  }
}

const ROOT = '/panel/api';
const open = <T>(msg: Msg<T>): T => {
  if (!msg?.success) throw new Refused(msg?.reason, '', msg?.obj);
  return msg.obj as T;
};

export const get = async <T>(url: string, params?: unknown, options?: HttpRequestOptions) =>
  open<T>(await HttpUtil.get<T>(ROOT + url, params, options));
export const post = async <T>(url: string, form?: unknown, options?: HttpRequestOptions) =>
  open<T>(await HttpUtil.post<T>(ROOT + url, form, options));
export const json = async <T>(url: string, body: unknown, options?: HttpRequestOptions) =>
  post<T>(url, body, { ...options, headers: { 'Content-Type': 'application/json' } });
export const del = async <T>(url: string, options?: HttpRequestOptions) =>
  open<T>(await HttpUtil.delete<T>(ROOT + url, options));

/** Lies outside of the API, as the sign-in does. */
export const endSession = async () => open(await HttpUtil.post('/logout'));

/** The few routes that take neither a form nor a plain POST. */
export async function revise<T>(method: 'PATCH' | 'PUT', url: string, body?: unknown): Promise<T> {
  const answer = await httpRequest(method, ROOT + url, body, {
    headers: { 'Content-Type': 'application/json' },
  }).catch((error: unknown) => {
    throw new Refused(HttpUtil._errorToMsg(error).reason);
  });
  return open<T>(HttpUtil._respToMsg(answer) as Msg<T>);
}

/** Why something failed, as a sentence. All but a missing answer was put in words where it began. */
export function why(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  const unanswered = error instanceof HttpError || error instanceof NetworkError;
  return sentence(unanswered ? plain(text) : text);
}
export const fail = (error: unknown) => tell(why(error), L('关闭', 'Dismiss'), () => {});

/** Presses that change something: one at a time, with the result said at the bottom. */
export async function act<R>(
  id: string,
  run: () => Promise<R>,
  done?: string | ((result: R) => string),
): Promise<{ ok: true; result: R } | { ok: false }> {
  const answer = await during(id, async () => {
    try {
      const result = await run();
      const text = typeof done === 'function' ? done(result) : done;
      if (text) tell(text);
      return { ok: true as const, result };
    } catch (error) {
      fail(error);
      return { ok: false as const };
    }
  });
  return answer ?? { ok: false };
}
/** Does it, says so, and offers the way back. */
export async function undoable(
  id: string,
  run: () => Promise<unknown>,
  text: string | (() => string),
  back: () => Promise<unknown>,
) {
  const { ok } = await act(id, run);
  if (ok) {
    tell(
      typeof text === 'string' ? text : text(),
      L('撤销', 'Undo'),
      () => void act(id, back, L('已撤销', 'Undone')),
    );
  }
  return ok;
}
