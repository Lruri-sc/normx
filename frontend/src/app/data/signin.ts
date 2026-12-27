import { httpRequest } from '@/api/http-init';

interface Said {
  success?: boolean;
  obj?: unknown;
}
const ask = async (url: string, form: Record<string, string> = {}) =>
  (await httpRequest('POST', url, form)).data as Said | undefined;

/** Whether the digits of an authenticator are asked for on top of the password. */
export const needsCode = async () => Boolean((await ask('/getTwoFactorEnable'))?.obj);

/** The server says only yes or no: which part was wrong is written to its log, not told here. */
export const signIn = async (username: string, password: string, twoFactorCode = '') =>
  Boolean((await ask('/login', { username, password, twoFactorCode }))?.success);

/** After this many wrong tries in a row the server refuses even the right ones for a while. */
export const TRIES = 5;
export const WAIT = 15;
