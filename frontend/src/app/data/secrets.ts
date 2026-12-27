import { L, NB } from '../ui/lang';
import { must, textOf } from './checks';

/** 32 bytes, written as hexadecimal or as either kind of Base64. */
export function isKey(text: string): boolean {
  const bare = text.replace(/=+$/, '');
  return (
    /^[\da-f]{64}$/i.test(text) ||
    (bare.length === 43 && (/^[A-Za-z\d+/]+$/.test(bare) || /^[\w-]+$/.test(bare)))
  );
}
export const notKey = () =>
  L(
    `密钥不完整，通常为 44${NB}个字符，以 = 结尾`,
    'Incomplete key. It usually has 44 characters and ends in “=”.',
  );

/** A key that is there but cannot be one. */
export const keyTrouble = (value: unknown) =>
  textOf(value) !== '' && !isKey(textOf(value)) && notKey();

export const notBase64 = () => L('不是有效的 Base64', 'Not valid Base64');
export const isBase64 = (text: string) =>
  text.length % 4 === 0 && /^[A-Za-z\d+/]*={0,2}$/.test(text);
/** How many bytes the 2022 ciphers take, no more and no less. The older ones take any word. */
const SIZES: Record<string, number> = {
  '2022-blake3-aes-128-gcm': 16,
  '2022-blake3-aes-256-gcm': 32,
  '2022-blake3-chacha20-poly1305': 32,
};
const bytesOf = (word: string) =>
  isBase64(word)
    ? (word.replace(/=+$/, '').length * 3) >> 2
    : new TextEncoder().encode(word).length;
/** Several belong together with a colon between: one for the server, then one for the user. */
export function passwordTrouble(cipher: string, password: string): string | undefined {
  if (!password) return must();
  const size = SIZES[cipher];
  if (!size || password.split(':').every((word) => bytesOf(word) === size)) return undefined;
  const length = Math.ceil(size / 3) * 4;
  return L(
    `该加密方式的密码必须为 ${length}${NB}个字符（${size}${NB}字节的 Base64）`,
    `This cipher requires a password of ${length} characters (${size} bytes in Base64)`,
  );
}
