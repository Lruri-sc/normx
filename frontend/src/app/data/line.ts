import { validateSessionIDRoom } from '@/lib/xray/xhttp-session-id';

import { L } from '../ui/lang';
import type { Json } from '../ui/path';
import type { Problems } from '../ui/sheet';
import { beyond, span, under, whole } from './checks';
import type { Limits } from './checks';
import { maskTroubles } from './masks';

const REUSE = ['maxConcurrency', 'maxConnections', 'cMaxReuseTimes', 'hMaxRequestTimes'];
const reuse = (at: string): Limits =>
  Object.fromEntries([...REUSE, 'hMaxReusableSecs'].map((key) => [`${at}.xmux.${key}`, span()]));
const LIMITS: Record<string, Limits> = {
  hysteria: { 'hysteriaSettings.masquerade.statusCode': whole(100, 599, 0) },
  masque: reuse('masqueSettings'),
  xhttp: {
    'xhttpSettings.xPaddingBytes': span(1),
    'xhttpSettings.scMaxEachPostBytes': span(1, Infinity, 0),
    'xhttpSettings.scMinPostsIntervalMs': span(),
    'xhttpSettings.scStreamUpServerSecs': span(-1),
    'xhttpSettings.uplinkChunkSize': span(),
    ...reuse('xhttpSettings'),
  },
};

/** What an entrance and an exit check alike about the connection; the keys are those of the rows. */
export function lineTroubles(stream: Json, at: string): Problems {
  const network = String(stream.network ?? '');
  const bad = beyond(stream, {
    'sockopt.mark': whole(0, 2 ** 31 - 1),
    'sockopt.happyEyeballs.interleave': whole(1),
    ...LIMITS[network],
    ...(stream.security === 'tls' && { 'tlsSettings.certificates.*.ocspStapling': whole(0) }),
  });
  if (network === 'kcp') {
    const { mtu, maxSendingWindow: most } = (stream.kcpSettings ?? {}) as Json;
    if (Number(most) < Number(mtu)) {
      bad['kcpSettings.maxSendingWindow'] = L('不能小于 MTU', 'Can’t be less than the MTU');
    }
  }
  if (network === 'xhttp') {
    const xhttp = (stream.xhttpSettings ?? {}) as Json;
    const table = String(xhttp.sessionIDTable ?? '');
    const long = String(xhttp.sessionIDLength ?? '');
    if (/[^ -~]/.test(table)) {
      bad['xhttpSettings.sessionIDTable'] = L(
        '仅支持英文字母、数字和符号',
        'Only ASCII letters, digits and symbols are allowed',
      );
    } else if (table && (!/^\d+(-\d+)?$/.test(long) || validateSessionIDRoom(table, long))) {
      bad['xhttpSettings.sessionIDLength'] = L(
        '组合数量不足，请增加长度，如 16-32',
        'Too few combinations. Use a longer one, such as 16-32.',
      );
    }
  }
  return {
    ...under(at, bad),
    ...maskTroubles(stream.finalmask as Json | undefined, `${at}.finalmask`),
  };
}
