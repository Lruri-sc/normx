import { parseGeckoPacketSize } from '@/lib/xray/mask-settings';

import { L, NB } from '../ui/lang';
import type { Pair } from '../ui/lang';
import type { Json } from '../ui/path';
import type { Problems } from '../ui/sheet';
import { jsonTrouble } from './json';
import {
  beyond,
  isHostPort,
  isIp,
  isIpRule,
  isPorts,
  isRange,
  must,
  notIp,
  notRange,
  rising,
  span,
  stray,
  whole,
} from './checks';
import type { Limits } from './checks';
import { isBase64 } from './secrets';

export const MASKS: Record<string, Pair> = {
  salamander: ['Salamander', 'Salamander'],
  noise: ['噪声', 'Noise'],
  'header-custom': ['自定义头部', 'Custom header'],
  'mkcp-legacy': ['mKCP（旧版）', 'mKCP (legacy)'],
  xdns: ['xDNS（伪装为 DNS）', 'xDNS (looks like DNS)'],
  xicmp: ['xICMP（伪装为 ping）', 'xICMP (looks like ping)'],
  sudoku: ['Sudoku', 'Sudoku'],
  realm: ['Realm', 'Realm'],
  udphop: ['端口跳跃', 'Port hopping'],
  turn: ['TURN 中继', 'TURN relay'],
  fragment: ['分片', 'Fragment'],
  xmc: ['伪装为 Minecraft', 'Looks like Minecraft'],
  'proxy-protocol': ['PROXY 协议头', 'PROXY protocol header'],
  filter: ['IP 白名单', 'IP allowlist'],
};
export const maskName = (type: unknown) => L(...(MASKS[String(type)] ?? [String(type), '']));

const range = (value: unknown): [number, number] | null => {
  const match = /^(\d+)(?:-(\d+))?$/.exec(String(value ?? '').trim());
  return match ? [Number(match[1]), Number(match[2] ?? match[1])] : null;
};
const blank = (value: unknown) => String(value ?? '').trim() === '';
const VARIABLE = /^[A-Za-z_][A-Za-z0-9_]*$/;

type Check = (s: Json, put: (key: string, text: string | false | undefined) => void) => void;
const bytesOf = (value: unknown) => new TextEncoder().encode(String(value ?? '')).length;
const RELAY = ['server', 'username', 'password'];

const NUMBERS: Record<string, Limits> = {
  fragment: { maxSplit: span() },
  sudoku: { paddingMin: whole(0, 100), paddingMax: whole(0, 100) },
  xdns: {
    'domains.*.edns0': whole(512, 4096, 0),
    'domains.*.lenLimit': whole(0, 255),
    'domains.*.labelLimit': whole(0, 63),
    'resolvers.*.worker': whole(0),
    extraPoll: whole(0, 3),
  },
  realm: { 'portMapping.timeout': whole(0), 'portMapping.lifetime': whole(0) },
  turn: { timeout: whole(500, 30000, 0), lifetime: whole(60, 3600, 0), idle: whole(0) },
  xmc: {
    'paddings.*.length': rising(1),
    'paddings.*.delay': rising(),
    protocolVersion: whole(767, Infinity, 0),
  },
  noise: { reset: span(), 'noise.*.rand': span(), 'noise.*.delay': span() },
};
const PLAYER = /^\w{3,16}$/;
const badPlayer = () =>
  L(`3 到 16${NB}位字母、数字或下划线`, '3 to 16 letters, digits or underscores');
const badUuid = (value: unknown) =>
  !/^[\da-f]{32}$/i.test(String(value ?? '').replaceAll('-', '')) &&
  L(`32${NB}位十六进制`, '32 hexadecimal digits');
/** A place in the game's own naming scheme, whose "minecraft" half belongs to the game. */
const CHANNEL = /^(?!minecraft:|\.\.:)[a-z0-9_.-]+:[a-z0-9_./-]+$/;
const isPlainUrl = (text: string) => {
  try {
    const url = new URL(text);
    return /^https?:$/.test(url.protocol) && url.search === '' && url.hash === '';
  } catch {
    return false;
  }
};

/** What the core would refuse, and take the whole config down with it. */
const CHECKS: Record<string, Check> = {
  fragment(s, put) {
    const packets = String(s.packets ?? '');
    const span = range(packets);
    put(
      'packets',
      packets !== '' &&
        packets !== 'tlshello' &&
        !(span && span[0] > 0 && span[1] >= span[0]) &&
        L('请输入 tlshello 或范围，如 1-3', 'Enter tlshello or a range, such as 1-3'),
    );
    const lengths = (s.lengths as string[] | undefined) ?? [];
    const last = range(lengths.at(-1));
    put(
      'lengths',
      (!last || last[0] <= 0 || lengths.some((l) => !range(l))) &&
        L(
          '请输入字节范围，如 100-200，最后一段须大于 0',
          'Enter a byte range such as 100-200. The last one must be above 0.',
        ),
    );
    put(
      'delays',
      ((s.delays as string[] | undefined) ?? []).some((d) => !range(d)) &&
        L('请输入毫秒范围，如 10-20', 'Enter milliseconds, such as 10-20'),
    );
  },
  salamander(s, put) {
    put('password', bytesOf(s.password) < 4 && L(`至少 4${NB}字节`, 'At least 4 bytes'));
    put(
      'packetSize',
      s.packetSize !== undefined &&
        !parseGeckoPacketSize(s.packetSize) &&
        L('请输入范围，如 512-1200，最大 2048', 'Enter a range such as 512-1200, up to 2048'),
    );
  },
  xmc(s, put) {
    const [data, padding] = [
      String(s.dataChannel || 'xmc:data'),
      String(s.paddingChannel || 'xmc:pad'),
    ];
    for (const [key, name] of [
      ['dataChannel', data],
      ['paddingChannel', padding],
    ]) {
      put(
        key,
        !CHANNEL.test(name) &&
          L(
            '格式：xmc:data，仅限小写，冒号前不能是 minecraft',
            'Format: xmc:data. Lowercase only, and not “minecraft” before the colon.',
          ),
      );
    }
    put(
      'paddingChannel',
      data === padding && L('不能与数据通道相同', 'Can’t be the same as the data channel'),
    );
    ((s.paddings as Json[] | undefined) ?? []).forEach((p, i) =>
      put(`paddings.${i}.length`, blank(p.length) && must()),
    );
    if (s.yggdrasil) {
      const own = s.yggdrasil as Json;
      put('yggdrasil.api', blank(own.api) && must());
      put(
        'yggdrasil.api',
        !isPlainUrl(String(own.api)) &&
          L('请输入完整的 URL，不含 ? 和 #', 'Enter a full URL without ? or #'),
      );
      for (const [key, other] of [
        ['username', 'password'],
        ['password', 'username'],
      ]) {
        put(`yggdrasil.${key}`, blank(own[key]) && !blank(own[other]) && must());
      }
      put(
        'yggdrasil.player',
        !blank(own.player) && !PLAYER.test(String(own.player)) && badPlayer(),
      );
      ((own.allow as Json[] | undefined) ?? []).forEach((p, i) =>
        put(`yggdrasil.allow.${i}.uuid`, badUuid(p.uuid)),
      );
      return;
    }
    put('password', blank(s.password) && must());
    put('password', bytesOf(s.password) > 113 && L(`最多 113${NB}字节`, 'At most 113 bytes'));
    const profiles = (s.profiles as Json[] | undefined) ?? [];
    put(
      'profiles',
      !profiles.length && L('至少需要一个完整的玩家', 'At least one complete player is required'),
    );
    profiles.forEach((p, i) => {
      put(`profiles.${i}.username`, !PLAYER.test(String(p.username ?? '')) && badPlayer());
      put(`profiles.${i}.uuid`, badUuid(p.uuid));
      put(`profiles.${i}.texturesValue`, blank(p.texturesValue) && must());
      put(`profiles.${i}.texturesSignature`, blank(p.texturesSignature) && must());
    });
  },
  xdns(s, put) {
    const domains = (s.domains as Json[] | undefined) ?? [];
    put('domains', !domains.length && L('至少需要一个域名', 'At least one domain is required'));
    domains.forEach((d, i) => {
      put(`domains.${i}.names`, !((d.names as string[] | undefined) ?? []).length && must());
      const letters = String(d.alphabet ?? '').toLowerCase();
      put(
        `domains.${i}.alphabet`,
        letters !== '' &&
          !(/^[a-z\d]{32}$/.test(letters) && new Set(letters).size === 32) &&
          L(
            `需要 32${NB}个不重复的字母或数字，不区分大小写`,
            'Exactly 32 different letters or digits, case-insensitive',
          ),
      );
    });
    ((s.resolvers as Json[] | undefined) ?? []).forEach((r, i) => {
      const addrs = (r.addrs as string[] | undefined) ?? [];
      put(`resolvers.${i}.addrs`, !addrs.length && must());
      put(
        `resolvers.${i}.addrs`,
        addrs.some((a) => a.includes('://') && !/^(tcp|udp|https):\/\//i.test(a)) &&
          L('仅支持 udp://、tcp:// 或 https://', 'Only udp://, tcp:// and https:// are supported'),
      );
    });
  },
  xicmp(s, put) {
    put('ips', stray((s.ips as string[] | undefined) ?? [], isIp, notIp));
  },
  filter(s, put) {
    for (const key of ['allowedSourceIPs', 'blockedSourceIPs']) {
      put(key, stray((s[key] as string[] | undefined) ?? [], isIpRule, notRange));
    }
  },
  realm(s, put) {
    put(
      'url',
      !/^realm(\+http)?:\/\/.+@.+\/.+/.test(String(s.url ?? '')) &&
        L('格式：realm://令牌@主机:端口/编号', 'Format: realm://token@host:port/id'),
    );
    const stun = (s.stunServers as string[] | undefined) ?? [];
    put('stunServers', !stun.length && must());
    put(
      'stunServers',
      stray(stun, isHostPort, (odd) =>
        L(
          `“${odd}”缺少端口，示例：stun.l.google.com:19302`,
          `“${odd}” has no port. Example: stun.l.google.com:19302`,
        ),
      ),
    );
  },
  udphop(s, put) {
    put('mode', blank(s.mode) && L('至少选择一种', 'Select at least one'));
    const every = range(s.interval);
    put(
      'interval',
      !blank(s.interval) &&
        (!every || every[0] < 5) &&
        L(`不能小于 5${NB}秒，示例：5-10`, 'At least 5 seconds, such as 5-10'),
    );
    const ports = String(s.remotePorts ?? '').trim();
    put(
      'remotePorts',
      ports !== '' && !isPorts(ports.split(',')) && L('格式：20000-50000', 'Format: 20000-50000'),
    );
    put('remoteIPs', stray((s.remoteIPs as string[] | undefined) ?? [], isRange, notRange));
  },
  turn(s, put) {
    const servers = (s.servers as Json[] | undefined) ?? [];
    put('servers', !servers.length && L('至少需要一个', 'At least one is required'));
    servers.forEach((one, i) => {
      for (const key of RELAY) put(`servers.${i}.${key}`, blank(one[key]) && must());
    });
  },
  noise(s, put) {
    pieces(s.noise, 'noise', put);
  },
  'header-custom'(s, put) {
    for (const side of ['client', 'server']) pieces(s[side], side, put);
    for (const side of ['clients', 'servers', 'errors']) {
      ((s[side] as unknown[] | undefined) ?? []).forEach((group, i) =>
        pieces(group, `${side}.${i}`, put),
      );
    }
  },
};
function pieces(value: unknown, at: string, put: Parameters<Check>[1]) {
  ((value as Json[] | undefined) ?? []).forEach((piece, i) => {
    const name = `${at}.${i}`;
    for (const key of ['reuse', 'capture']) {
      put(
        `${name}.${key}`,
        piece[key] !== undefined &&
          !VARIABLE.test(String(piece[key])) &&
          L(
            '仅限字母、数字和下划线，不能以数字开头',
            'Letters, digits and underscores only, not starting with a digit',
          ),
      );
    }
    const made = piece.transform as Json | string | undefined;
    put(`${name}.transform`, typeof made === 'string' && jsonTrouble(made, true));
    put(
      `${name}.transform`,
      typeof made === 'object' &&
        !(made.op && Array.isArray(made.args) && made.args.length) &&
        L('缺少 op 或 args', '“op” or “args” is missing'),
    );
    const ends = range(piece.randRange);
    put(
      `${name}.randRange`,
      !blank(piece.randRange) &&
        !(ends && ends.every((n) => n <= 255)) &&
        L('范围：0-255', 'Must be within 0-255'),
    );
    const text = String(piece.packet ?? '').trim();
    put(
      `${name}.packet`,
      (piece.type === 'hex' &&
        !/^([\da-f]{2})*$/i.test(text) &&
        L('十六进制数，位数须为偶数', 'Hexadecimal digits, in pairs')) ||
        (piece.type === 'base64' &&
          !isBase64(text) &&
          L('不是有效的 Base64', 'Not valid Base64')) ||
        (piece.type === 'exp' && text === '' && must()),
    );
  });
}
/* ── The QUIC underneath ──────────────────────────── */
const WINDOWS = ['initStream', 'maxStream', 'initConnection', 'maxConnection'];
const QUIC: Limits = {
  maxIdleTimeout: whole(4, 120, 0),
  keepAlivePeriod: whole(2, 60, 0),
  maxIncomingStreams: whole(8, Infinity, 0),
  ...Object.fromEntries(WINDOWS.map((w) => [`${w}ReceiveWindow`, whole(16384, Infinity, 0)])),
};
/** Bits a second for each unit; the core counts in thousands. */
const UNITS = ['', 'k', 'm', 'g', 't'];
const LEAST = 65536;
/** Bytes a second, read the way the core does. */
function speedOf(value: unknown): number {
  const text = String(value ?? '')
    .trim()
    .toLowerCase();
  if (!text) return 0;
  const [, number, unit = ''] = /^(\d+(?:\.\d+)?|\.\d+)\s*([kmgt]?)(?:b|bps)?$/.exec(text) ?? [];
  return number ? Math.floor((Number(number) * 1000 ** UNITS.indexOf(unit)) / 8) : NaN;
}
function quicTroubles(q: Json): Problems {
  const bad = beyond(q, QUIC);
  for (const key of ['brutalUp', 'brutalDown']) {
    const speed = speedOf(q[key]);
    if (speed !== 0 && !(speed >= LEAST)) {
      bad[key] = L('格式：100 mbps，最低 0.6 mbps', 'Format: 100 mbps, 0.6 mbps or more');
    }
  }
  if (q.congestion === 'force-brutal' && !speedOf(q.brutalUp)) bad.brutalUp ??= must();
  return bad;
}

export function maskTroubles(finalmask: Json | undefined, prefix: string): Problems {
  const bad: Problems = {};
  for (const kind of ['tcp', 'udp']) {
    ((finalmask?.[kind] as Json[] | undefined) ?? []).forEach((mask, i) => {
      const at = `${prefix}.${kind}.${i}.settings`;
      const settings = (mask.settings as Json | undefined) ?? {};
      const type = String(mask.type);
      CHECKS[type]?.(settings, (key, text) => {
        if (text) bad[`${at}.${key}`] ??= text;
      });
      for (const [key, text] of Object.entries(beyond(settings, NUMBERS[type] ?? {}))) {
        bad[`${at}.${key}`] ??= text;
      }
    });
  }
  const quic = finalmask?.quicParams as Json | undefined;
  for (const [key, text] of Object.entries(quic ? quicTroubles(quic) : {})) {
    bad[`${prefix}.quicParams.${key}`] = text;
  }
  return bad;
}
