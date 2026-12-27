import { L } from '../../ui/lang';
import type { Json } from '../../ui/path';
import type { Problems } from '../../ui/sheet';
import {
  beyond,
  each,
  isHostPort,
  isIp,
  isIpRule,
  isListen,
  isNetwork,
  isPorts,
  isRange,
  must,
  notIp,
  notNetwork,
  notRange,
  portless,
  span,
  stray,
  textOf,
  under,
  whole,
} from '../checks';
import type { Findings } from '../checks';
import { many } from '../rules';
import { isBase64, keyTrouble, notBase64, passwordTrouble } from '../secrets';
import { tuningTroubles } from '../wg';
import type { ExitValues } from './model';

const peerTroubles = (peer: Json, secret: string): Findings => ({
  publicKey: keyTrouble(peer.publicKey),
  [secret]: keyTrouble(peer[secret]),
  endpoint:
    textOf(peer.endpoint) !== '' &&
    !isHostPort(textOf(peer.endpoint)) &&
    portless('203.0.113.7:51820'),
  allowedIPs: stray(many(peer.allowedIPs), isRange, notRange),
});
function isIpPort(text: string): boolean {
  const [, ip = ''] = /^\[?(.+?)\]?:\d+$/.exec(text) ?? [];
  return isIp(ip) && isHostPort(text);
}

function payloadTrouble({ type, packet }: Json): string | false | undefined {
  const text = textOf(packet);
  if (type === 'rand') return beyond({ text: text || 0 }, { text: span(1) }).text;
  if (type === 'hex') {
    return (
      !/^([\da-f]{2})*$/i.test(text) &&
      L('十六进制数，位数须为偶数', 'Hexadecimal digits, in pairs')
    );
  }
  return type === 'base64' && !/^[\w+/-]*=*$/.test(text) && notBase64();
}
/** How the first packets are split. Without any of the three numbers it is switched off. */
function cutTroubles(cut: Json): Findings {
  const packets = textOf(cut.packets);
  if (![cut.length, cut.interval, cut.maxSplit].some(textOf)) return {};
  return {
    ...beyond(cut, { length: span(1), interval: span(), maxSplit: span() }),
    packets:
      !/^(tlshello|[1-9]\d*(-\d+)?)?$/.test(packets) &&
      L('请输入范围（如 1-3）或 tlshello', 'Enter a range such as 1-3, or tlshello'),
    ...(!textOf(cut.length) && { length: must() }),
    ...(!textOf(cut.interval) && { interval: must() }),
  };
}
/** What the reader wrote as the answer to a refused connection. */
const replyTrouble = (own: boolean, data: unknown) => own && !isBase64(textOf(data)) && notBase64();

/** What only one protocol asks for, by the row it is about. */
const CHECKS: Record<string, (s: Json) => Findings> = {
  shadowsocks: ({ method, password }) => ({
    password: passwordTrouble(textOf(method), textOf(password)),
  }),
  vless: ({ encryption }) => ({
    encryption:
      !/^(none|mlkem768x25519plus\..+)?$/.test(textOf(encryption)) &&
      L('请输入 none，或服务端提供的完整内容', 'Enter none, or the full value from the server'),
  }),
  wireguard: (s) => {
    const reserved = many(s.reserved);
    return {
      ...each('peers', s.peers, (peer) => ({
        ...peerTroubles(peer, 'psk'),
        ...beyond(peer, { keepAlive: whole(0, 65535) }),
      })),
      secretKey: keyTrouble(s.secretKey),
      address: stray(many(s.address), isRange, notRange),
      remoteDNS: stray(many(s.remoteDNS), isIp, notIp),
      reserved:
        reserved.length > 0 &&
        !(reserved.length === 3 && reserved.every((n) => /^\d+$/.test(n) && Number(n) < 256)) &&
        L(
          '需要 3 个 0 到 255 的数，用逗号分隔',
          'Three numbers from 0 to 255, separated by commas',
        ),
    };
  },
  amneziawg: (s) => ({
    ...tuningTroubles(s),
    ...each('peers', s.peers, (peer) => peerTroubles(peer, 'presharedKey')),
    secretKey: keyTrouble(s.secretKey),
    address:
      (!many(s.address).length && must()) ||
      stray(many(s.address), isNetwork, notNetwork('10.8.1.2/32')),
    dns: stray(many(s.dns), (one) => isIp(one) || isIpPort(one), notIp),
  }),
  masque: ({ remoteDNS }) => ({ remoteDNS: stray(many(remoteDNS), isIp, notIp) }),
  freedom: (s) => ({
    redirect: textOf(s.redirect) !== '' && !isListen(textOf(s.redirect)) && portless(':443'),
    ...under('fragment', cutTroubles((s.fragment ?? {}) as Json)),
    ...each('noises', s.noises, (noise) => ({
      ...beyond(noise, { delay: span() }),
      packet: payloadTrouble(noise),
    })),
    ...each('finalRules', s.finalRules, (rule) => ({
      ...beyond(rule, { delay: span() }),
      ip: stray(many(rule.ip), isIpRule, notRange),
      port: !isPorts(many(rule.port)) && L('格式：443, 8000-9000', 'Format: 443, 8000-9000'),
      customResponseData: replyTrouble(rule.replyType === 'custom', rule.customResponseData),
    })),
  }),
  blackhole: ({ type, customResponseData }) => ({
    customResponseData: replyTrouble(type === 'custom', customResponseData),
  }),
  dns: (s) =>
    each('rules', s.rules, (rule) => ({
      ...beyond(rule, { rCode: whole(0, 65535) }),
      qType:
        !isPorts(many(rule.qType)) && L('请输入数字，如 1, 28', 'Enter numbers, such as 1, 28'),
    })),
};

export const ownTroubles = (v: ExitValues): Problems =>
  under('v.settings', CHECKS[v.protocol]?.(v.settings as Json) ?? {});
