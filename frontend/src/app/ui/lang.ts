import { useSyncExternalStore } from 'react';

import { CookieManager } from '@/utils';

/** Every string of the interface is written as [Chinese, English], so neither can go missing. */
export type Pair = readonly [string, string];
export type Lang = 'zh' | 'en';
export type LangScope = 'lang' | 'subLang';

const NB = '\u00a0';
const HAN = /[\u4e00-\u9fff]/;
const subs = new Set<() => void>();
let scope: LangScope = 'lang';
let now: Lang = 'zh';

const detect = (): Lang => {
  const saved = CookieManager.getCookie(scope) || CookieManager.getCookie('lang');
  return (saved || navigator.language || '').toLowerCase().startsWith('zh') ? 'zh' : 'en';
};

export function startLang(where: LangScope = 'lang') {
  scope = where;
  now = detect();
  document.documentElement.lang = now === 'zh' ? 'zh-CN' : 'en';
}

export function setLang(next: Lang) {
  now = next;
  CookieManager.setCookie(scope, next === 'zh' ? 'zh-CN' : 'en-US', 365);
  document.documentElement.lang = next === 'zh' ? 'zh-CN' : 'en';
  for (const run of subs) run();
}

export const lang = () => now;
export const zh = () => now === 'zh';
export const L = <A, B = A>(a: A, b: B): A | B => (now === 'zh' ? a : b);
export const T = (pair: Pair) => pair[now === 'zh' ? 0 : 1];
export const same2 = (text: string): Pair => [text, text];

export function useLang(): Lang {
  return useSyncExternalStore(
    (run) => {
      subs.add(run);
      return () => {
        subs.delete(run);
      };
    },
    lang,
    lang,
  );
}

export { NB };
export const nb = (text: string) => text.replaceAll(' ', NB);

/** Between Chinese and Latin text there is one space, between Chinese characters none. */
export const pre = (text: string) => (HAN.test(text.charAt(0)) ? '' : NB);
export const post = (text: string) => (HAN.test(text.charAt(text.length - 1)) ? '' : NB);
export const list = (names: string[]) =>
  zh()
    ? names.join('、')
    : names.length > 1
      ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
      : (names[0] ?? '');

const width = (text: string) => [...text].reduce((sum, c) => sum + (c > '\u2e7f' ? 2 : 1), 0);
/** The names themselves, or how many there are once they would take up more than a line. */
export const named = (names: string[], many: (n: number) => string) =>
  names.length < 2 || width(list(names)) <= 28 ? list(names) : many(names.length);

export const count = (n: number, one: string, many = `${one}s`) =>
  `${n}${NB}${n === 1 ? one : many}`;
export const comma = () => L('，', ', ');
export const stop = () => L('。', '.');
/** A reason on its own: starts with a capital where there are any. One sentence takes no stop. */
export function sentence(text: string): string {
  const said = text.trim();
  const one = said.replace(/[。.]$/, '');
  const whole = /[。！？]|[.!?]\s/.test(one) || /[。.]$/.test(one) ? said : one;
  return whole.charAt(0).toUpperCase() + whole.slice(1);
}
export const join = (...parts: (string | false | null | undefined)[]) =>
  parts.filter(Boolean).join(comma());
