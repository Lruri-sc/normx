import { httpRequest } from '@/api/http-init';
import type { HttpRequestOptions, HttpResponse } from '@/api/http-init';

type RespEnvelope = { success?: unknown; msg?: unknown; reason?: unknown; obj?: unknown };
const text = (value: unknown) => (typeof value === 'string' ? value : '');

export class Msg<T = unknown> {
  success: boolean;
  msg: string;
  obj: T | null;
  /** What went wrong on its own, without the name of the request in front. */
  reason: string;

  constructor(success = false, msg = '', obj: T | null = null, reason = msg) {
    this.success = success;
    this.msg = msg;
    this.obj = obj;
    this.reason = reason;
  }
}

export class HttpUtil {
  static _respToMsg(resp: HttpResponse | undefined): Msg {
    if (!resp || !resp.data) {
      return new Msg(false, 'No response data');
    }
    const { data } = resp;
    if (typeof data === 'object' && 'success' in data) {
      const d = data as RespEnvelope;
      const msg = text(d.msg);
      return new Msg(Boolean(d.success), msg, d.obj ?? null, text(d.reason) || msg);
    }
    return typeof data === 'object' ? (data as Msg) : new Msg(false, 'unknown data:', data);
  }

  static _errorToMsg<T>(error: unknown): Msg<T> {
    const err = error as { response?: { data?: RespEnvelope & { message?: unknown } } } & Error;
    const data = err.response?.data;
    const msg = text(data?.msg) || text(data?.message) || err.message || 'Request failed';
    return new Msg<T>(false, msg, (data?.obj ?? null) as T | null, text(data?.reason) || msg);
  }

  static async _send<T>(
    method: string,
    url: string,
    data: unknown,
    options: HttpRequestOptions,
  ): Promise<Msg<T>> {
    try {
      return this._respToMsg(await httpRequest(method, url, data, options)) as Msg<T>;
    } catch (error) {
      return this._errorToMsg<T>(error);
    }
  }

  static async get<T = unknown>(url: string, params?: unknown, options: HttpRequestOptions = {}) {
    return this._send<T>('GET', url, undefined, { ...options, params });
  }

  static async post<T = unknown>(url: string, data?: unknown, options: HttpRequestOptions = {}) {
    return this._send<T>('POST', url, data, options);
  }

  static async delete<T = unknown>(url: string, options: HttpRequestOptions = {}) {
    return this._send<T>('DELETE', url, undefined, options);
  }
}

export class PromiseUtil {
  static async sleep(timeout: number): Promise<void> {
    await new Promise<void>((resolve) => {
      setTimeout(resolve, timeout);
    });
  }

  // After the restart delay, polls a same-origin target until it answers below 500; false on
  // timeout. connect-src 'self' blocks every other origin, so such a target gets the delay only.
  static async waitForPanel(
    url: string,
    { delay = 5000, interval = 2000, timeout = 90_000 } = {},
  ): Promise<boolean> {
    await PromiseUtil.sleep(delay);
    const target = new URL(url, window.location.href);
    if (target.origin !== window.location.origin) return false;
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      try {
        const res = await fetch(target, {
          cache: 'no-store',
          redirect: 'manual',
          mode: 'same-origin',
          signal: AbortSignal.timeout(Math.max(interval, 1000)),
        });
        if (res.type === 'opaqueredirect' || res.status < 500) return true;
      } catch {
        /* not listening yet */
      }
      await PromiseUtil.sleep(interval);
    }
    return false;
  }
}

export interface RandomSeqOptions {
  type?: 'default' | 'hex';
  hasNumbers?: boolean;
  hasLowercase?: boolean;
  hasUppercase?: boolean;
}

export class RandomUtil {
  static getSeq({
    type = 'default',
    hasNumbers = true,
    hasLowercase = true,
    hasUppercase = true,
  }: RandomSeqOptions = {}): string {
    let seq = '';

    switch (type) {
      case 'hex':
        seq += '0123456789abcdef';
        break;
      default:
        if (hasNumbers) seq += '0123456789';
        if (hasLowercase) seq += 'abcdefghijklmnopqrstuvwxyz';
        if (hasUppercase) seq += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
        break;
    }

    return seq;
  }

  static randomInteger(min: number, max: number): number {
    const range = max - min + 1;
    const randomBuffer = new Uint32Array(1);
    window.crypto.getRandomValues(randomBuffer);
    return Math.floor((randomBuffer[0] / (0xffffffff + 1)) * range) + min;
  }

  static randomSeq(count: number, options: RandomSeqOptions = {}): string {
    const seq = this.getSeq(options);
    const seqLength = seq.length;
    const randomValues = new Uint32Array(count);
    window.crypto.getRandomValues(randomValues);
    return Array.from(randomValues, (v) => seq[v % seqLength]).join('');
  }

  static randomShortIds(): string[] {
    const lengths = [2, 4, 6, 8, 10, 12, 14, 16].sort(() => Math.random() - 0.5);
    return lengths.map((len) => this.randomSeq(len, { type: 'hex' }));
  }

  static randomLowerAndNum(len: number): string {
    return this.randomSeq(len, { hasUppercase: false });
  }

  static randomUUID(): string {
    if (window.location.protocol === 'https:') {
      return window.crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const randomValues = new Uint8Array(1);
      window.crypto.getRandomValues(randomValues);
      const randomValue = randomValues[0] % 16;
      const calculatedValue = c === 'x' ? randomValue : (randomValue & 0x3) | 0x8;
      return calculatedValue.toString(16);
    });
  }

  static randomShadowsocksPassword(method: string = '2022-blake3-aes-256-gcm'): string {
    const length = method === '2022-blake3-aes-128-gcm' ? 16 : 32;
    const array = new Uint8Array(length);
    window.crypto.getRandomValues(array);
    return Base64.alternativeEncode(String.fromCharCode(...array));
  }

  static randomBase64(length: number = 16): string {
    const array = new Uint8Array(length);
    window.crypto.getRandomValues(array);
    return Base64.alternativeEncode(String.fromCharCode(...array));
  }

  static randomBase32String(length: number = 16): string {
    const array = new Uint8Array(length);
    window.crypto.getRandomValues(array);

    const base32Chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    let result = '';
    let bits = 0;
    let buffer = 0;

    for (let i = 0; i < array.length; i++) {
      buffer = (buffer << 8) | array[i];
      bits += 8;

      while (bits >= 5) {
        bits -= 5;
        result += base32Chars[(buffer >>> bits) & 0x1f];
      }
    }

    if (bits > 0) {
      result += base32Chars[(buffer << (5 - bits)) & 0x1f];
    }

    return result;
  }

  static randomURLPath(length: number = 16): string {
    return `/${this.randomLowerAndNum(length)}`;
  }
}

export class Wireguard {
  static gf(init?: ArrayLike<number>): Float64Array {
    const r = new Float64Array(16);
    if (init) {
      for (let i = 0; i < init.length; ++i) r[i] = init[i];
    }
    return r;
  }

  static pack(o: Uint8Array, n: Float64Array): void {
    let b: number;
    const m = this.gf();
    const t = this.gf();
    for (let i = 0; i < 16; ++i) t[i] = n[i];
    this.carry(t);
    this.carry(t);
    this.carry(t);
    for (let j = 0; j < 2; ++j) {
      m[0] = t[0] - 0xffed;
      for (let i = 1; i < 15; ++i) {
        m[i] = t[i] - 0xffff - ((m[i - 1] >> 16) & 1);
        m[i - 1] &= 0xffff;
      }
      m[15] = t[15] - 0x7fff - ((m[14] >> 16) & 1);
      b = (m[15] >> 16) & 1;
      m[14] &= 0xffff;
      this.cswap(t, m, 1 - b);
    }
    for (let i = 0; i < 16; ++i) {
      o[2 * i] = t[i] & 0xff;
      o[2 * i + 1] = t[i] >> 8;
    }
  }

  static carry(o: Float64Array): void {
    for (let i = 0; i < 16; ++i) {
      o[(i + 1) % 16] += (i < 15 ? 1 : 38) * Math.floor(o[i] / 65536);
      o[i] &= 0xffff;
    }
  }

  static cswap(p: Float64Array, q: Float64Array, b: number): void {
    const c = ~(b - 1);
    let t: number;
    for (let i = 0; i < 16; ++i) {
      t = c & (p[i] ^ q[i]);
      p[i] ^= t;
      q[i] ^= t;
    }
  }

  static add(o: Float64Array, a: Float64Array, b: Float64Array): void {
    for (let i = 0; i < 16; ++i) o[i] = (a[i] + b[i]) | 0;
  }

  static subtract(o: Float64Array, a: Float64Array, b: Float64Array): void {
    for (let i = 0; i < 16; ++i) o[i] = (a[i] - b[i]) | 0;
  }

  static multmod(o: Float64Array, a: Float64Array, b: Float64Array): void {
    const t = new Float64Array(31);
    for (let i = 0; i < 16; ++i) {
      for (let j = 0; j < 16; ++j) t[i + j] += a[i] * b[j];
    }
    for (let i = 0; i < 15; ++i) t[i] += 38 * t[i + 16];
    for (let i = 0; i < 16; ++i) o[i] = t[i];
    this.carry(o);
    this.carry(o);
  }

  static invert(o: Float64Array, i: Float64Array): void {
    const c = this.gf();
    for (let a = 0; a < 16; ++a) c[a] = i[a];
    for (let a = 253; a >= 0; --a) {
      this.multmod(c, c, c);
      if (a !== 2 && a !== 4) this.multmod(c, c, i);
    }
    for (let a = 0; a < 16; ++a) o[a] = c[a];
  }

  static clamp(z: Uint8Array): void {
    z[31] = (z[31] & 127) | 64;
    z[0] &= 248;
  }

  static generatePublicKey(privateKey: Uint8Array): Uint8Array {
    let r: number;
    const z = new Uint8Array(32);
    const a = this.gf([1]);
    const b = this.gf([9]);
    const c = this.gf();
    const d = this.gf([1]);
    const e = this.gf();
    const f = this.gf();
    const _121665 = this.gf([0xdb41, 1]);
    const _9 = this.gf([9]);
    for (let i = 0; i < 32; ++i) z[i] = privateKey[i];
    this.clamp(z);
    for (let i = 254; i >= 0; --i) {
      r = (z[i >>> 3] >>> (i & 7)) & 1;
      this.cswap(a, b, r);
      this.cswap(c, d, r);
      this.add(e, a, c);
      this.subtract(a, a, c);
      this.add(c, b, d);
      this.subtract(b, b, d);
      this.multmod(d, e, e);
      this.multmod(f, a, a);
      this.multmod(a, c, a);
      this.multmod(c, b, e);
      this.add(e, a, c);
      this.subtract(a, a, c);
      this.multmod(b, a, a);
      this.subtract(c, d, f);
      this.multmod(a, c, _121665);
      this.add(a, a, d);
      this.multmod(c, c, a);
      this.multmod(a, d, f);
      this.multmod(d, b, _9);
      this.multmod(b, e, e);
      this.cswap(a, b, r);
      this.cswap(c, d, r);
    }
    this.invert(c, c);
    this.multmod(a, a, c);
    this.pack(z, a);
    return z;
  }

  static generatePresharedKey(): Uint8Array {
    const privateKey = new Uint8Array(32);
    window.crypto.getRandomValues(privateKey);
    return privateKey;
  }

  static generatePrivateKey(): Uint8Array {
    const privateKey = this.generatePresharedKey();
    this.clamp(privateKey);
    return privateKey;
  }

  static encodeBase64(dest: Uint8Array, src: Uint8Array): void {
    const input = Uint8Array.from([
      (src[0] >> 2) & 63,
      ((src[0] << 4) | (src[1] >> 4)) & 63,
      ((src[1] << 2) | (src[2] >> 6)) & 63,
      src[2] & 63,
    ]);
    for (let i = 0; i < 4; ++i) {
      dest[i] =
        input[i] +
        65 +
        (((25 - input[i]) >> 8) & 6) -
        (((51 - input[i]) >> 8) & 75) -
        (((61 - input[i]) >> 8) & 15) +
        (((62 - input[i]) >> 8) & 3);
    }
  }

  static keyToBase64(key: Uint8Array): string {
    let i: number;
    const base64 = new Uint8Array(44);
    for (i = 0; i < 32 / 3; ++i) {
      this.encodeBase64(base64.subarray(i * 4), key.subarray(i * 3));
    }
    this.encodeBase64(base64.subarray(i * 4), Uint8Array.from([key[i * 3 + 0], key[i * 3 + 1], 0]));
    base64[43] = 61;
    return String.fromCharCode.apply(null, Array.from(base64));
  }

  static keyFromBase64(encoded: string): Uint8Array {
    const binaryStr = atob(encoded);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }
    return bytes;
  }

  static generateKeypair(secretKey: string = ''): { publicKey: string; privateKey: string } {
    const privateKey =
      secretKey.length > 0 ? this.keyFromBase64(secretKey) : this.generatePrivateKey();
    const publicKey = this.generatePublicKey(privateKey);
    return {
      publicKey: this.keyToBase64(publicKey),
      privateKey: secretKey.length > 0 ? secretKey : this.keyToBase64(privateKey),
    };
  }
}

export function deriveWireguardPublicKey(secretKey: unknown): string {
  if (typeof secretKey !== 'string' || !secretKey) return '';
  try {
    const privateKey = Wireguard.keyFromBase64(secretKey);
    if (privateKey.length !== 32) return '';
    return Wireguard.keyToBase64(Wireguard.generatePublicKey(privateKey));
  } catch {
    return '';
  }
}

export class ClipboardManager {
  static async copyText(content: unknown = ''): Promise<boolean> {
    const text = String(content ?? '');
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch {}
    }
    return ClipboardManager._legacyCopy(text);
  }

  static _legacyCopy(text: string): boolean {
    const span = document.createElement('span');
    span.textContent = text;
    span.style.whiteSpace = 'pre';
    span.style.position = 'absolute';
    span.style.left = '-9999px';
    span.style.top = '0';

    document.body.appendChild(span);

    const selection = window.getSelection();
    if (!selection) {
      document.body.removeChild(span);
      return false;
    }

    const prevSelection = selection.rangeCount > 0 ? selection.getRangeAt(0) : null;

    selection.removeAllRanges();
    const range = window.document.createRange();
    range.selectNodeContents(span);
    selection.addRange(range);

    let ok = false;
    try {
      const exec = (document as unknown as Record<string, unknown>)['execCommand'];
      if (typeof exec === 'function') {
        ok = (exec as (cmd: string) => boolean).call(document, 'copy');
      }
    } catch {}

    selection.removeAllRanges();
    if (prevSelection) {
      selection.addRange(prevSelection);
    }

    document.body.removeChild(span);
    return ok;
  }
}

export class Base64 {
  static encode(content: string = '', safe: boolean = false): string {
    if (safe) {
      return Base64.encode(content).replace(/\+/g, '-').replace(/=/g, '').replace(/\//g, '_');
    }
    return window.btoa(String.fromCharCode(...new TextEncoder().encode(content)));
  }

  static alternativeEncode(content: string): string {
    return window.btoa(content);
  }

  static decode(content: string = ''): string {
    const normalized = content.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
    return new TextDecoder().decode(Uint8Array.from(window.atob(padded), (c) => c.charCodeAt(0)));
  }
}

export class CookieManager {
  static getCookie(cname: string): string {
    const name = cname + '=';
    const ca = document.cookie.split(';');
    for (let c of ca) {
      c = c.trim();
      if (c.indexOf(name) === 0) {
        return decodeURIComponent(c.substring(name.length, c.length));
      }
    }
    return '';
  }

  static setCookie(cname: string, cvalue: string, exdays?: number): void {
    let expires = '';
    if (exdays) {
      const d = new Date();
      d.setTime(d.getTime() + exdays * 24 * 60 * 60 * 1000);
      expires = 'expires=' + d.toUTCString() + ';';
    }
    document.cookie = cname + '=' + encodeURIComponent(cvalue) + ';' + expires + 'path=/';
  }
}

export class FileManager {
  // Typed text/plain, Android's MediaStore saves peer.conf as peer.conf.txt;
  // octet-stream carries no extension of its own, so the given name is kept.
  static downloadTextFile(
    content: BlobPart,
    filename: string = 'file.txt',
    options: BlobPropertyBag = { type: 'application/octet-stream' },
  ): void {
    const link = window.document.createElement('a');
    link.download = filename;
    link.style.border = '0';
    link.style.padding = '0';
    link.style.margin = '0';
    link.style.position = 'absolute';
    link.style.left = '-9999px';
    link.style.top = `${window.pageYOffset || window.document.documentElement.scrollTop}px`;
    link.href = URL.createObjectURL(new Blob([content], options));
    link.click();
    URL.revokeObjectURL(link.href);
    link.remove();
  }
}
