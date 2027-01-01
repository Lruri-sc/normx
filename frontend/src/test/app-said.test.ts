import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { plain } from '@/app/reason';
import { lacking, SAID } from '@/app/said';

const go = (file: string) => readFileSync(`../internal/${file}`, 'utf8');
/** What the server writes, from the very text in its source: `%` marks what it fills in. */
const fill = (format: string, args: readonly string[]) => {
  const left = [...args];
  return format.replace(/%[sdqvw]/g, (kind) =>
    kind === '%q' ? JSON.stringify(left.shift()) : (left.shift() ?? ''),
  );
};

type Case = [file: string, format: string, args?: string[], shown?: string[]];
const CORE = 'infra/conf: failed to build > infra/conf: bad port';
const LATE = 'Get "https://a.example": context deadline exceeded';
const TIED = 'the inbound uses something of the server it runs on';
const CASES: Case[] = [
  ['web/controller/index.go', 'the panel could not end this session'],
  ['web/service/client_crud.go', 'email already in use: %s', ['kevin']],
  ['web/service/client_crud.go', 'Duplicate subId: %s', ['abc']],
  [
    'web/service/client_inbound_apply.go',
    'allowedIPs entry %s overlaps %s used by a client on %s',
    ['10.0.0.2/32', '10.0.0.2/32', 'wg'],
    ['10.0.0.2/32'],
  ],
  ['web/service/client_inbound_apply.go', 'amneziawg: forwardedPorts collides with %s', ['kevin']],
  [
    'amneziawgkern/preflight.go',
    'kernel mode unavailable: %s',
    ['nft not found in PATH (install nftables)'],
    ['nftables'],
  ],
  [
    'web/service/client_crud.go',
    'shadowsocks inbound method %s does not support multiple users, use a 2022-blake3-aes method',
    ['2022-blake3-chacha20-poly1305'],
    ['2022-blake3-chacha20-poly1305'],
  ],
  [
    'web/service/client_crud.go',
    'shadowsocks inbound password: %s needs a %d-byte key, base64 encoded',
    ['2022-blake3-aes-128-gcm', '16'],
    ['2022-blake3-aes-128-gcm', '16'],
  ],
  [
    'web/service/client_hwid.go',
    'device limit reached: remove a device or raise the limit before unblocking this one',
  ],
  ['web/service/client-wireguard-validation.go', 'wireguard: device limit reached (%d)', ['3']],
  [
    'web/service/client-wireguard-validation.go',
    'wireguard: device limit must be between 1 and %d',
    ['32'],
    ['32'],
  ],
  [
    'web/service/port_conflict.go',
    "%s (%s) already used by this panel's own %s on %s",
    ['port 2096', 'tcp', 'subscription server', '*'],
    ['2096'],
  ],
  [
    'web/service/port_conflict.go',
    '%s (%s) already used by inbound %s on %s',
    ['port 443', 'tcpudp', "'CDN' (#2)", '*'],
    ['443', 'CDN'],
  ],
  [
    'web/service/port_conflict.go',
    '%s (%s) already forwarded on inbound %s on %s by its client %s',
    ['port 8080', 'tcp', "'awg' (#7)", '*', 'kevin'],
    ['8080', 'kevin'],
  ],
  [
    'web/service/port_conflict.go',
    "TUIC port %d is inbound #%d's own internal relay port on 127.0.0.1; choose a different TUIC port",
    ['51000', '8'],
    ['51000'],
  ],
  [
    'web/service/inbound_tls.go',
    'TLS certificate %d %sFile: %w',
    ['1', 'certificate', 'file is missing on this host'],
  ],
  [
    'web/service/inbound_tls.go',
    'TLS certificate %d %sFile: %w',
    ['1', 'key', 'file is unreadable on this host'],
  ],
  ['web/service/inbound_tls.go', 'TLS certificate %d certificate has invalid PEM', ['1']],
  [
    'web/service/inbound_tls.go',
    'TLS certificate %d private key is invalid or does not match the certificate',
    ['1'],
  ],
  ['web/service/server.go', 'certificate file is not referenced by any inbound or panel setting'],
  [
    'web/service/inbound_core_build.go',
    'Xray-core refuses this inbound: %v',
    [CORE],
    ['：bad port'],
  ],
  [
    'web/service/inbound.go',
    'Inbound enable state changed during the edit. Reload the inbound and try again.',
  ],
  [
    'web/service/xray_disabled_outbounds.go',
    '%s, but it carries %s; select another outbound there first',
    ['this change removes "tokyo"', "the panel's own traffic"],
    ['tokyo', '面板出站'],
  ],
  [
    'web/service/xray_disabled_outbounds.go',
    '%s, but it carries %s; select another outbound there first',
    ['disabling this outbound leaves "tokyo" unavailable', 'node "大阪"'],
    ['tokyo', '大阪'],
  ],
  [
    'web/service/xray_disabled_outbounds.go',
    'xray template config invalid: at least one outbound must stay enabled',
  ],
  ['web/service/outbound_subscription.go', 'subscription has no valid URL'],
  ['web/service/outbound_subscription.go', 'http %d', ['403'], ['403']],
  [
    'web/service/outbound_subscription.go',
    'outbound subscription response body exceeds size limit',
  ],
  ['web/service/outbound/probe_http.go', 'Another outbound test is already running, please wait'],
  ['web/service/integration/nord.go', 'NordVPN API error: %s', ['401 Unauthorized']],
  ['web/service/integration/nord.go', 'NordVPN API error: %s', ['503 Down'], ['503']],
  ['web/service/integration/nord.go', 'failed to retrieve NordLynx private key'],
  ['web/service/integration/warp.go', 'warp set license failed: unexpected response: %s', ['{}']],
  [
    'web/service/integration/warp.go',
    'warp api %s %s returned status %d: %s',
    ['PUT', '/reg/x', '429', '{}'],
    ['429'],
  ],
  ['pia/auth.go', 'The PIA username or password was rejected.'],
  ['web/service/integration/pia.go', 'The PIA token has expired. Sign in again.'],
  [
    'web/service/integration/pia.go',
    'Enable NODE_TOKEN_ENCRYPTION before saving PIA credentials.',
    [],
    ['NODE_TOKEN_ENCRYPTION'],
  ],
  ['web/service/integration/pia.go', 'The PIA server list is not available.'],
  ['pia/register.go', 'The PIA server rejected WireGuard key registration.'],
  [
    'web/service/inbound_protocol.go',
    'node %q runs panel %s; %s',
    ['大阪', '3.1.0', 'tuic inbounds need 3.9.0 or newer'],
    ['大阪'],
  ],
  [
    'web/runtime/remote.go',
    'node %s does not support WireGuard client devices; upgrade its panel before adding devices',
    ['大阪'],
    ['大阪'],
  ],
  ['web/service/node_restart.go', 'node is disabled'],
  ['web/service/node.go', 'node is no longer enabled and online'],
  [
    'web/service/node.go',
    'the stored API token belongs to the server it was entered for: enter the API token of this one',
    [],
    ['令牌'],
  ],
  [
    'web/service/setting.go',
    'the connection pinned to outbound %q is refused: %w',
    ['tokyo', 'Xray on this panel is not running or has no such outbound'],
    ['tokyo', 'Xray 未运行'],
  ],
  [
    'web/service/setting.go',
    'Xray on this panel is not running or has no such outbound',
    [],
    ['Xray 未运行'],
  ],
  [
    'web/service/node.go',
    'installed version %s is newer than latest published stable %s; refusing implicit downgrade',
    ['3.14.0', '3.13.0'],
  ],
  [
    'web/service/node.go',
    'panel version %s does not support managed channel updates (requires v%s+ or dev+<commit>; update directly on the node)',
    ['3.1.0', '3.6.0'],
  ],
  [
    'web/service/panel/panel.go',
    "this panel runs from a Docker image and cannot update itself: update the image and recreate the container on the host, with 'docker compose pull && docker compose up -d'",
  ],
  ['web/service/panel/panel.go', 'a panel update is already in progress'],
  ['web/service/panel/panel.go', 'panel web update is supported only on Linux installations'],
  ['web/service/panel/panel.go', 'download panel updater: %w', [LATE], ['，连接超时']],
  [
    'web/service/server.go',
    'xray %s failed the config check and was not installed: %w',
    ['v26.1.1', CORE],
    ['Xray 26.1.1 不支持', '：bad port'],
  ],
  [
    'web/service/server.go',
    'xray %s is installed, but the restart failed: %w',
    ['v26.1.1', 'Xray exited during startup'],
    ['Xray 26.1.1，'],
  ],
  [
    'web/service/server.go',
    'Xray update aborted: the downloaded archive does not match the official SHA-256 checksum, so',
  ],
  ['web/service/server.go', 'download xray checksum: %w', [LATE], ['，连接超时']],
  [
    'web/service/server.go',
    'GitHub API returned status %d: %s',
    ['403', '403 rate limit exceeded'],
  ],
  ['web/service/panel/panel.go', 'no panel version has been released yet', [], ['暂无发布版本']],
  [
    'web/service/xray_disabled_outbounds.go',
    'outbound %q is disabled or unavailable, so the connection pinned to it is refused',
    ['tokyo'],
    ['tokyo'],
  ],
  ['web/service/xray_readiness.go', 'Xray exited during startup'],
  [
    'web/service/xray_readiness.go',
    'Xray did not become ready within %s: %s',
    ['15s', 'API not up'],
  ],
  [
    'web/service/xray_setting.go',
    'xray core rejects outbound \\"%s\\": %s',
    ['tokyo', CORE],
    ['tokyo', '：bad port'],
  ],
  ['web/service/xray.go', 'config refused: Xray rejected the candidate'],
  [
    'web/service/xray_geofile_fetch.go',
    'config refused: geo database %s could not be downloaded, retrying: %s',
    ['ads.dat', LATE],
    ['ads.dat', '，连接超时'],
  ],
  [
    'web/service/server.go',
    "Error downloading Geofile '%s': %w",
    ['geoip.dat', LATE],
    ['，连接超时'],
  ],
  [
    'web/service/server.go',
    'does not match the published SHA-256 checksum, so the download is corrupted',
  ],
  [
    'web/service/server.go',
    'This file is a PostgreSQL backup; it can only be restored on a panel running PostgreSQL',
    [],
    ['PostgreSQL'],
  ],
  [
    'web/service/server.go',
    'Invalid file: expected a SQLite database (.db) from Back Up or a SQLite migration dump (.dump)',
  ],
  ['web/service/server.go', 'Invalid or corrupt db file: %v', ['malformed']],
  [
    'web/service/panel_listener.go',
    'Restore refused: inbound %s in this backup cannot start, %s. ',
    ["'网页' (#1)", "port 2053 (tcp) already used by this panel's own web server on *"],
    ['网页', '2053'],
  ],
  [
    'web/service/server.go',
    'This file cannot be imported: %v',
    ['no such table'],
    ['no such table'],
  ],
  [
    'web/service/server.go',
    'Inbound migration failed and the original database was restored: %v',
    ['x'],
  ],
  [
    'web/service/server.go',
    'Imported DB but failed to start Xray: %v; the previous database was kept at %s',
    [CORE, '/etc/x-ui/x.db'],
    ['：bad port'],
  ],
  [
    'web/service/server.go',
    'pg_dump not found on the server; install the postgresql-client package to back up a PostgreSQL database',
    [],
    ['pg_dump', 'postgresql-client'],
  ],
  [
    'web/service/server.go',
    'This backup was created by a newer pg_dump than',
    [],
    ['postgresql-client'],
  ],
  ['web/service/server.go', 'pg_dump did not finish within %s;', ['10m0s']],
  ['web/service/setting.go', 'invalid two factor code'],
  ['web/service/panel/user.go', 'username can not be longer than %d bytes', ['64']],
  [
    'web/service/panel/api_token.go',
    'token %q has expired; create a new token from the panel or the API instead',
    ['备份脚本'],
  ],
  ['xray/process.go', 'xray is not running'],
  [
    'web/runtime/inbound_move_peer.go',
    'inbound move peer already has this port, tag or a different user of the same name',
    [],
    ['端口'],
  ],
  [
    'web/runtime/inbound_move_peer.go',
    'inbound move peer reply did not match the requested binding',
    [],
    ['面板已变更'],
  ],
  [
    'web/service/inbound_move_driver.go',
    'inbound has a fallback relationship that cannot move to another host',
    [],
    ['回落'],
  ],
  ['database/inboundmove/store.go', 'invalid inbound move plan', [], ['不支持迁移']],
  ['database/inboundmove/store.go', TIED, [], ['部分设置', '原服务器']],
  ['database/inboundmove/store.go', 'inbound move resource is reserved', [], ['正在迁移']],
  [
    'database/inboundmove/dispatch.go',
    'inbound move step already has a live dispatch',
    [],
    ['正在迁移'],
  ],
  ['database/inboundmove/store.go', 'inbound move identity changed', [], ['刚被修改']],
  [
    'web/service/inbound_move_rebind.go',
    'inbound move reservation was created before the panel restarted',
    [],
    ['重启'],
  ],
  ['database/inboundmove/store.go', 'inbound move phase does not allow this transition'],
  ['web/service/xray.go', 'Xray authorization changed during startup', [], ['请重试']],
  [
    'web/service/client_bulk_delete.go',
    'client or membership changed during bulk deletion; reload it and retry',
    [],
    ['请重试'],
  ],
  [
    'web/service/client_attach_binding.go',
    'client changed while attachment was in progress; reload it and retry',
    [],
    ['请重试'],
  ],
  [
    'web/service/client_external_link.go',
    'unsupported or invalid share link #%d: %v',
    ['2', 'unsupported link scheme'],
    ['第 2 条链接'],
  ],
  [
    'web/service/inbound.go',
    'Finalmask TCP mask %s is not supported with REALITY security',
    ['fragment'],
    ['fragment', 'REALITY'],
  ],
  [
    'web/service/inbound_tls.go',
    'TLS certificate %d %sFile: %w',
    ['1', 'certificate', 'expected a nonempty, bounded regular file'],
    ['不是有效的证书'],
  ],
  [
    'web/service/inbound_tls.go',
    'TLS certificate %d %sFile: %w',
    ['1', 'key', 'expected a nonempty, bounded regular file'],
    ['不是有效的私钥'],
  ],
  [
    'web/service/server.go',
    'tls handshake with %s failed: %s',
    ['a.example', 'remote error: tls: handshake failure'],
    ['a.example'],
  ],
  ['web/service/server.go', 'no certificate returned by %s', ['a.example'], ['a.example']],
  [
    'web/service/outbound_subscription.go',
    'dropped %d outbound(s): %s',
    ['2', `hk-1: ${CORE}`],
    ['2 个出站', 'hk-1', '，bad port'],
  ],
  [
    'web/service/setting.go',
    'Regular expression must not exceed %d characters',
    ['4096'],
    ['4096'],
  ],
  [
    'web/service/setting.go',
    'Regular expression is invalid: %v',
    ['error parsing regexp: missing closing ]: `[a`'],
    ['缺少 ]'],
  ],
  [
    'web/service/setting.go',
    'Regular expression is invalid: %v',
    ['error parsing regexp: invalid or unsupported Perl syntax: `(?=`'],
    ['(?='],
  ],
  ['pia/auth.go', 'Enter a valid PIA username and password.'],
  ['pia/http_helpers.go', "PIA's server identity could not be verified."],
  ['web/service/integration/pia.go', 'The PIA account changed. Try again.', [], ['请重试']],
  ['pia/register.go', 'PIA key registration returned malformed JSON.'],
  ['web/service/integration/pia.go', 'The selected PIA server was not found.', [], ['请更换']],
];

describe('what the panel refuses, in words', () => {
  // Reworded on the server, a reason would come up in English again without a word of warning.
  it.each(CASES)('%s: %s', (file, format, args = [], shown = []) => {
    const source = go(file);
    for (const part of format.split(/%[sdqvw]/)) expect(source).toContain(part.trim());
    const error = fill(format, args).replaceAll('\\"', '"');
    const words = plain(error);
    expect(words).toMatch(/[\u4e00-\u9fff]/);
    for (const one of shown) expect(words).toContain(one);
  });

  it('knows nothing the server never says', () => {
    const errors = CASES.map(([, format, args = []]) => fill(format, args).replaceAll('\\"', '"'));
    const idle = SAID.filter(([pattern]) => !errors.some((error) => pattern.test(error)));
    expect(idle.map(([pattern]) => String(pattern))).toEqual([]);
  });

  it('names each thing that keeps AmneziaWG out of the system kernel, once', () => {
    const [, describe] = go('amneziawgkern/preflight.go').split('func describe(');
    const known = [...describe.matchAll(/append\(out, (?:fmt\.Sprintf\()?"((?:[^"\\]|\\.)*)/g)];
    const reasons = known.flatMap(([, text]) =>
      text.startsWith('%s ') ? ['awg', 'ip'].map((tool) => fill(text, [tool])) : text,
    );
    expect(plain(`kernel mode unavailable: ${reasons.join('; ')}`)).toBe(
      '系统内核模式不可用，面板需以 root 身份运行，需关闭 IPv6，需清除用户的端口转发，不能通过 Xray 路由，监听 IP 需留空，需安装 amneziawg-tools、iproute2、AmneziaWG 内核模块、nftables',
    );
    expect(lacking(['root', 'nft'])).toBe('面板需以 root 身份运行，需安装 nftables');
  });

  it('names the setting that ties an inbound to its server, whichever of the two refused it', () => {
    const refusal = 'a pushed inbound may not set REALITY target to "127.0.0.1:2053" on this node';
    const peer = `${TIED}: POST /panel/api/inboundMovePeer/preflight: HTTP 422: `;
    for (const error of [`${TIED}\n${refusal}`, peer + JSON.stringify(`${TIED}\n${refusal}`)]) {
      expect(plain(error)).toBe('该入站的“目标网站”仅在原服务器上有效，请先修改，迁移后再重新设置');
    }
    const variables = 'an inbound must not refer to environment variables ("env:")';
    expect(go('web/service/inbound_push_guard.go')).toContain(variables);
    expect(plain(`${TIED}\n${variables}`)).toContain('环境变量');
  });

  it('has a name for everything of a server that an inbound can be tied to', () => {
    const guard = go('web/service/inbound_push_guard.go');
    const fields = [...guard.matchAll(/(?:\b(?:add|object)\(|fallbackReach = )"([^"]+)"/g)];
    const named = fields.map(([, field]) =>
      plain(`${TIED}\na pushed inbound may not set ${field} to "x" on this node`),
    );
    expect(new Set(named).size).toBe(8);
    const unnamed = named.filter((words) => !/^该入站的“.+”仅在原服务器上有效/.test(words));
    expect(unnamed).toEqual([]);
  });

  it('says which servers of a subscription were left out, and why', () => {
    const reasons = go('web/service/outbound_subscription.go').matchAll(
      /"(its? [^"]+ off|its port [^"]+)"/g,
    );
    const left = [...reasons].map(([, why]) => plain(`dropped 2 outbound(s): hk-1: ${why}`));
    expect([...new Set(left)].sort()).toEqual([
      '已忽略 2 个出站：“hk-1”使用了 Xray 自身的端口',
      '已忽略 2 个出站：“hk-1”需允许内网地址',
    ]);
  });

  it('names what else an exit is for', () => {
    const error =
      'this change removes "tokyo", but it carries inbound "in-443-tcp"; select another outbound there first';
    expect(plain(error)).toBe('“tokyo”正在使用中：入站“in-443-tcp”');
  });
});
