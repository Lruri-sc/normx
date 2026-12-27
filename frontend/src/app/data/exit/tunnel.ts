import type { OpenVPNFinding, OpenVPNPreflightReport } from '@/generated/types';

import { L, NB, T } from '../../ui/lang';
import type { Pair } from '../../ui/lang';

/** `第 3 行 fragment` */
export const placeOf = (f: OpenVPNFinding) =>
  [f.line > 0 && L(`第 ${f.line}${NB}行`, `Line ${f.line}`), f.directive].filter(Boolean).join(' ');

/** What is wrong with one line of a profile, said after naming it. */
const LINE: Record<string, Pair> = {
  unsupported_directive: ['不受支持', 'isn’t supported'],
  invalid_value: ['的值无效', 'has an invalid value'],
  invalid_syntax: ['格式错误', 'is malformed'],
  invalid_scope: ['位置错误', 'is in the wrong place'],
  conflicting_directive: ['与其他行冲突', 'conflicts with another line'],
  invalid_material: ['中的证书或密钥无效', 'contains an invalid certificate or key'],
  limit_exceeded: ['内容过长', 'is too long'],
  file_unavailable: [
    '引用了外部文件，请将文件内容直接粘贴到配置中',
    'refers to another file. Paste that file’s content into the profile.',
  ],
};
const UNREADABLE: Pair = [
  '无法解析，请确认是完整的 .ovpn 文件',
  'Can’t be parsed. Make sure it’s a complete .ovpn file.',
];
/** What is wrong with a profile as a whole. */
const WHOLE: Record<string, Pair> = {
  wireguard_profile_detected: [
    '这是 WireGuard 配置，请选择 WireGuard',
    'This is a WireGuard profile. Choose WireGuard instead.',
  ],
  credentials_required: ['用户名和密码须同时填写', 'Enter both the username and the password'],
  invalid_credentials: [
    '用户名或密码过长，或包含换行',
    'The username or password is too long, or contains a line break',
  ],
  credentials_require_auth: [
    '该配置不需要用户名和密码，请清空',
    'This profile doesn’t use a username and password. Clear them.',
  ],
  credentials_separate: [
    '请勿在配置中填写用户名和密码，请填写在下方',
    'Don’t put the username and password in the profile. Enter them below.',
  ],
  invalid_server_name: ['服务器证书名称无效', 'The server certificate name is invalid'],
  invalid_profile: UNREADABLE,
  profile_read: UNREADABLE,
  invalid_profile_mode: ['不支持此类配置', 'This type of profile isn’t supported'],
  invalid_configuration: ['无法使用该配置建立连接', 'Can’t connect with this profile'],
};
/** What stands in the way of a profile, in one sentence. */
export function profileTrouble(report: OpenVPNPreflightReport, profile: string): string {
  const f = report.terminal ?? report.entries.find((e) => e.capability === 'rejected');
  const code = f?.code ?? '';
  if (f && code === 'missing_required') {
    // Without a certificate of one’s own it has to be a name and a password, which are kept apart.
    if (f.directive !== 'cert') {
      return L(`缺少 ${f.directive}`, `${f.directive} is missing`);
    }
    return /^\s*auth-user-pass\b/m.test(profile)
      ? L('需要服务商提供的用户名和密码', 'The provider’s username and password are required')
      : L('缺少 cert 或 auth-user-pass', 'cert or auth-user-pass is missing');
  }
  const at = f ? placeOf(f) : '';
  if (at && LINE[code]) return `${at} ${T(LINE[code])}`;
  if (WHOLE[code]) return T(WHOLE[code]);
  return at
    ? L(`${at} 不可用（${code}）`, `${at} can’t be used (${code})`)
    : L(`该配置不可用（${code}）`, `This profile can’t be used (${code})`);
}

/** Why a tunnel is not up. The other side of a tunnel says very little about it. */
const DOWN: Record<string, Pair> = {
  'invalid configuration': ['配置无效', 'the profile is invalid'],
  'network failure': ['服务器无响应', 'the server isn’t responding'],
  'authentication failure': ['用户名或密码错误', 'wrong username or password'],
  'certificate verification failure': [
    '服务器证书验证失败',
    'the server’s certificate couldn’t be verified',
  ],
  'protocol failure': ['与服务器协商失败', 'negotiation with the server failed'],
  'data key packet limit exhausted': ['密钥已达使用上限', 'the key has reached its usage limit'],
  'OpenVPN data channel unavailable': [
    '数据通道建立失败',
    'the data channel couldn’t be established',
  ],
  'client is not connected': ['未连接', 'not connected'],
  'client operation already in progress': [
    '上次连接尚未结束',
    'the previous attempt hasn’t finished',
  ],
  'handshake admission capacity exhausted': ['服务器繁忙', 'the server is busy'],
  'client is closed': ['连接已关闭', 'the connection was closed'],
  'operation canceled': ['已取消', 'cancelled'],
  'operation timed out': ['连接超时', 'timed out'],
  'tunnel failure': ['隧道已断开', 'the tunnel was disconnected'],
  'tunnel unavailable': ['隧道建立失败', 'the tunnel couldn’t be established'],
  'peer requested a restart': ['服务器要求重新连接', 'the server asked to reconnect'],
  'peer stopped the session': ['服务器断开了连接', 'the server closed the connection'],
  'session cleanup failed': ['上次连接清理失败', 'cleaning up the previous connection failed'],
  'unsupported DNS policy': [
    '服务器下发的 DNS 设置不可用',
    'the DNS settings sent by the server can’t be used',
  ],
};
export const tunnelTrouble = (code: string) => (DOWN[code] ? T(DOWN[code]) : code);
