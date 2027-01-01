import { count, join, L, list, T } from './ui/lang';
import type { Pair } from './ui/lang';

/** What the panel's own checks say, written for its log and in English only. `found` is what the
 *  pattern caught; `cause` is why something could not be reached, with its comma, or nothing. */
type Words = (found: string[], cause: string) => string;

const same =
  (...pair: Pair): Words =>
  () =>
    T(pair);
/** Xray and Go name every layer on the way down; the last one is what went wrong. */
export const last = (chain: string) =>
  (chain.trim().split(' > ').at(-1) ?? chain).replace(/^[\w/]+: /, '').trim();

const FAR_TOO_OLD: Words = ([name]) =>
  L(`“${name}”的面板版本过低，请先更新`, `the panel on “${name}” is too old. Update it first.`);
const taken = (port: string, by: string) =>
  L(`端口 ${port} 已被“${by}”占用`, `port ${port} is already used by “${by}”`);

/** What an exit is still needed for, when the server will not let go of it. */
function errand(consumer: string): string {
  const [, kind, name] = /^(node|inbound) "(.*)"$/.exec(consumer) ?? [];
  if (kind === 'node') return L(`服务器“${name}”`, `the server “${name}”`);
  if (kind === 'inbound') return L(`入站“${name}”`, `the inbound “${name}”`);
  return /geodata/.test(consumer)
    ? L('Geo 数据更新', 'geo data updates')
    : L('面板出站', 'the panel’s own traffic');
}

/** What an inbound has of its server: the panel's word for it, and the name its form gives it. */
const LOCAL: Record<string, Pair> = {
  'REALITY target': ['目标网站', 'Target'],
  masterKeyLog: ['主密钥日志', 'Master key log'],
  echConfigList: ['ECH 配置', 'ECH config'],
  'hysteria masquerade': ['伪装', 'Masquerade'],
  'xdrive service': ['存储服务', 'Storage service'],
  finalmask: ['Realm', 'Realm'],
  'fallback dest': ['回落', 'Fallbacks'],
  'domainFronting ip': ['回落地址', 'Fallback address'],
};

type Hurdles = Record<string, readonly [RegExp, Pair]>;
/** What keeps AmneziaWG out of the system kernel: the server's words for it, and what to do. */
const HURDLES: Hurdles = {
  root: [/not running as root/, ['面板需以 root 身份运行', 'the panel must run as root']],
  ipv6: [/IPv6 egress/, ['需关闭 IPv6', 'IPv6 must be off']],
  portForwarding: [
    /port forwarding/,
    ['需清除用户的端口转发', 'port forwarding must be cleared for all users'],
  ],
  routeThroughXray: [/routeThroughXray/, ['不能通过 Xray 路由', 'it can’t be routed through Xray']],
  listenAddress: [/listen address/, ['监听 IP 需留空', 'the listen IP must be empty']],
};
const TOOLS: Hurdles = {
  awg: [/\bawg not found/, ['amneziawg-tools', 'amneziawg-tools']],
  ip: [/\bip not found/, ['iproute2', 'iproute2']],
  module: [/module is not installed/, ['AmneziaWG 内核模块', 'the AmneziaWG kernel module']],
  nft: [/\bnft not found/, ['nftables', 'nftables']],
};
/** By its code; one of the commands that are missing goes by its own name. */
export function lacking(codes: readonly string[]): string {
  const named = (all: Hurdles) => codes.flatMap((code) => (all[code] ? T(all[code][1]) : []));
  const tools = list(named(TOOLS));
  return join(...named(HURDLES), tools && L(`需安装 ${tools}`, `${tools} must be installed`));
}

/** What Go says of a pattern it cannot read, where naming the spot is not enough. */
const SLIPS: Record<string, (where: string) => string> = {
  'missing closing ]': () => L('缺少 ]', 'missing ]'),
  'missing closing )': () => L('缺少 )', 'missing )'),
  'unexpected )': () => L('多余的 )', 'extra )'),
  'trailing backslash at end of expression': () => L('不能以 \\ 结尾', 'can’t end with \\'),
  'missing argument to repetition operator': (sign) =>
    L(`${sign} 前缺少内容，如 .${sign}`, `nothing before ${sign}, use .${sign} for example`),
};

export const SAID: readonly (readonly [RegExp, Words])[] = [
  // Users
  [/^(?:email already in use|Duplicate email):/, same('名称已存在', 'name already in use')],
  [
    /^(?:subId already in use|Duplicate subId):/,
    same('订阅 ID 已存在', 'subscription ID already in use'),
  ],
  [
    /allowedIPs entry (\S+) overlaps/,
    ([ip]) => L(`${ip} 已分配给其他用户`, `${ip} is assigned to another user`),
  ],
  [
    /forwardedPorts collides with/,
    same('端口已转发给其他用户', 'one of the ports is already forwarded to another user'),
  ],
  [
    /shadowsocks inbound method (\S+) does not support multiple users/,
    ([method]) =>
      L(
        `${method} 仅支持单用户，请先将入站的加密方式改为 2022-blake3-aes`,
        `${method} supports only one user. Change the inbound’s method to 2022-blake3-aes first.`,
      ),
  ],
  [
    /shadowsocks inbound password: (\S+) needs a (\d+)-byte key/,
    ([method, long]) =>
      L(
        `入站密码无效，${method} 需要 ${long} 字节的 Base64`,
        `invalid inbound password: ${method} requires ${long} bytes in Base64`,
      ),
  ],
  [
    /device limit reached/,
    same(
      '设备数量已达上限，请移除设备或提高上限',
      'device limit reached. Remove a device or raise the limit.',
    ),
  ],
  [
    /device limit must be between 1 and (\d+)/,
    ([most]) => L(`设备数量范围：1 到 ${most}`, `the device limit must be 1 to ${most}`),
  ],
  [
    /client(?: or membership)? changed (?:while|during)/,
    same('数据已被其他操作修改，请重试', 'it was changed elsewhere. Try again.'),
  ],
  [
    /^unsupported or invalid share link #(\d+)/,
    ([at]) => L(`第 ${at} 条链接无法识别`, `link ${at} isn’t recognized`),
  ],
  // Signing out
  [
    /^the panel could not end this session/,
    same('退出失败，请重试', 'you couldn’t be signed out. Try again.'),
  ],
  // Backups; what is wrong with one may be a port, so these come before the entrances.
  [
    /^This file is a PostgreSQL backup/,
    same(
      '这是 PostgreSQL 备份，只能在使用 PostgreSQL 的面板上恢复',
      'this is a PostgreSQL backup and can only be restored to a panel on PostgreSQL',
    ),
  ],
  [/^Invalid file: expected/, same('不是有效的面板备份', 'not a valid panel backup')],
  [
    /^(?:Invalid or corrupt db file|Error rebuilding a SQLite database|pg_restore cannot read)/,
    same('备份文件已损坏', 'the backup file is damaged'),
  ],
  [
    /^Restore refused: inbound '(.+?)'.* cannot start, (?:relay )?port (\d+)/,
    ([name, port]) =>
      L(
        `备份中的入站“${name}”与面板都使用端口 ${port}，请先修改其中一个`,
        `the inbound “${name}” in the backup and the panel both use port ${port}. Change one of them first.`,
      ),
  ],
  [
    /^This file cannot be imported: ([\s\S]+)/,
    ([detail]) => L(`备份无法使用：${detail}`, `the backup can’t be used: ${detail}`),
  ],
  [
    /^Inbound migration failed and the original database was restored/,
    same(
      '备份导入失败，已恢复原数据',
      'the backup couldn’t be imported. The previous data was restored.',
    ),
  ],
  [
    /^(?:Imported|Restored) DB but failed to start Xray: ([\s\S]+?)(?:; the previous|$)/,
    ([chain]) =>
      L(
        `数据已恢复，但 Xray 启动失败：${last(chain)}`,
        `the data was restored, but Xray failed to start: ${last(chain)}`,
      ),
  ],
  [
    /^(pg_dump|pg_restore|psql) not found on the server/,
    ([tool]) =>
      L(
        `服务器上没有 ${tool}，请先安装 postgresql-client`,
        `${tool} isn’t on the server. Install postgresql-client first.`,
      ),
  ],
  [
    /^This backup was created by/,
    same(
      '备份由更高版本的 PostgreSQL 创建，请先升级服务器上的 postgresql-client',
      'the backup was made by a newer PostgreSQL. Update postgresql-client on the server first.',
    ),
  ],
  [/^pg_dump did not finish/, same('数据库无响应', 'the database isn’t responding')],
  // Entrances
  [
    /port (\d+) \([a-z/]+\) already used by this panel's own/,
    ([port]) => L(`端口 ${port} 已被面板占用`, `port ${port} is used by the panel`),
  ],
  [
    /port (\d+) \([a-z/]+\) already used by inbound '(.+?)'(?: \(#\d+\))? on/,
    ([port, name]) => taken(port, name),
  ],
  [
    /port (\d+) \([a-z/]+\) already forwarded on inbound .+ by its client (.+)/,
    ([port, name]) => taken(port, name),
  ],
  [
    /port (\d+) is inbound #\d+'s own .*relay port/,
    ([port]) =>
      L(
        `端口 ${port} 由面板内部使用，请更换`,
        `port ${port} is reserved by the panel. Choose another.`,
      ),
  ],
  [
    /TLS certificate \d+ certificateFile: file is (?:missing|unreadable) on this host/,
    same('无法读取证书文件，请检查路径', 'the certificate file can’t be read. Check its path.'),
  ],
  [
    /TLS certificate \d+ keyFile: file is (?:missing|unreadable) on this host/,
    same('无法读取私钥文件，请检查路径', 'the private key file can’t be read. Check its path.'),
  ],
  [
    /TLS certificate \d+ certificateFile: expected a nonempty/,
    same('该路径不是有效的证书文件', 'the file at this path isn’t a valid certificate'),
  ],
  [
    /TLS certificate \d+ keyFile: expected a nonempty/,
    same('该路径不是有效的私钥文件', 'the file at this path isn’t a valid private key'),
  ],
  [
    /TLS certificate \d+ certificate has invalid PEM/,
    same('证书内容不完整', 'the certificate is incomplete'),
  ],
  [
    /TLS certificate \d+ private key is invalid or does not match/,
    same('私钥与证书不匹配', 'the private key doesn’t match the certificate'),
  ],
  [
    /^certificate file is not referenced by/,
    same('请先应用该路径，再读取证书', 'apply this path before reading the certificate'),
  ],
  [
    /^Finalmask TCP mask (.+?) is not supported with REALITY/,
    ([mask]) => L(`${mask} 不能与 REALITY 同时使用`, `${mask} can’t be used with REALITY`),
  ],
  [
    /Xray-core refuses this inbound: ([\s\S]+)/,
    ([chain]) =>
      L(`Xray 拒绝了该入站：${last(chain)}`, `Xray rejected this inbound: ${last(chain)}`),
  ],
  [
    /^Inbound enable state changed during the edit/,
    same('该入站已被其他操作修改，请重新保存', 'it was changed elsewhere. Save again.'),
  ],
  [/^(?:local )?xray is not running/, same('Xray 未运行', 'Xray isn’t running')],
  // Moving one to another server
  [
    /^inbound move peer already has this port/,
    same(
      '目标服务器上已有该端口或同名用户',
      'the target server already has this port, or a user with the same name',
    ),
  ],
  [
    /^inbound has a fallback relationship/,
    same('该入站存在回落关系，请先解除', 'this inbound has a fallback. Remove it first.'),
  ],
  [/^invalid inbound move plan/, same('不支持迁移此类入站', 'this type of inbound can’t be moved')],
  [
    /^the inbound uses something of the server it runs on(?:[^]*?(?:may not set (.+?) to |(environment variables)))?/,
    ([field, variables]) => {
      const named = LOCAL[field] && `“${T(LOCAL[field])}”`;
      const what = variables
        ? L('环境变量', 'an environment variable it uses')
        : named || L('部分设置', 'one of its settings');
      return L(
        `该入站的${what}仅在原服务器上有效，请先修改，迁移后再重新设置`,
        `${what} only works on the server the inbound is on now. Change it first, and set it again after the move.`,
      );
    },
  ],
  [
    /^inbound move (?:resource is reserved|step already has a live dispatch)/,
    same('该入站正在迁移', 'this inbound is already being moved'),
  ],
  [
    /^inbound move (?:identity changed|source no longer matches)/,
    same('该入站刚被修改，请重试', 'this inbound was just changed. Try again.'),
  ],
  [
    /^inbound move reservation was created before the panel restarted/,
    same(
      '面板在迁移过程中重启，请取消后重新开始',
      'the panel restarted during the move. Cancel it and start again.',
    ),
  ],
  [
    /^inbound move peer reply did not match/,
    same(
      '目标服务器上的面板已变更，请在其页面测试连接',
      'a different panel answered. Test the connection on the server’s page.',
    ),
  ],
  [/^inbound move/, same('迁移失败，请重试', 'the move failed. Try again.')],
  // Exits
  [
    /"(.+)"(?: to another outbound| unavailable)?, but it carries (.+); select another outbound/,
    ([tag, consumer]) =>
      L(`“${tag}”正在使用中：${errand(consumer)}`, `“${tag}” is used by ${errand(consumer)}`),
  ],
  [
    /at least one outbound must stay enabled/,
    same('至少保留一个启用的出站', 'at least one outbound must stay enabled'),
  ],
  [
    /^tls handshake with (\S+) failed/,
    ([host], cause) =>
      L(`与 ${host} 的 TLS 握手失败${cause}`, `the TLS handshake with ${host} failed${cause}`),
  ],
  [
    /^no certificate returned by\s+(\S+)/,
    ([host]) => L(`${host} 未返回证书`, `${host} returned no certificate`),
  ],
  [
    /^(?:subscription has no valid URL|invalid subscription URL:)/,
    same('地址无效', 'invalid address'),
  ],
  [/^http (\d{3})$/, ([code]) => L(`对方返回 HTTP ${code}`, `the server returned HTTP ${code}`)],
  [
    /^dropped (\d+) outbound\(s\): (.*?): ([^]+)/,
    ([n, tag, cause]) => {
      const why = /allowPrivate is off/.test(cause)
        ? L('需允许内网地址', ' needs private addresses to be allowed')
        : /its port belongs to Xray's own/.test(cause)
          ? L('使用了 Xray 自身的端口', ' uses one of Xray’s own ports')
          : L(`无效，${last(cause)}`, ` is invalid: ${last(cause)}`);
      return L(
        `已忽略 ${n} 个出站：“${tag}”${why}`,
        `${count(Number(n), 'outbound')} skipped: “${tag}”${why}`,
      );
    },
  ],
  [
    /outbound subscription response body exceeds/,
    same('返回的内容过大', 'the response is too large'),
  ],
  [
    /^Another outbound test is already running/,
    same('其他测试正在进行，请稍后重试', 'another test is running. Try again in a moment.'),
  ],
  // Members' services
  [/^NordVPN API error: 401/, same('NordVPN 令牌无效', 'the NordVPN token is invalid')],
  [
    /^NordVPN API error: (\d{3})/,
    ([code]) => L(`NordVPN 返回 HTTP ${code}`, `NordVPN returned HTTP ${code}`),
  ],
  [
    /^failed to retrieve NordLynx private key/,
    same('NordVPN 未返回密钥', 'NordVPN returned no key'),
  ],
  [/^warp set license failed/, same('Cloudflare 许可证无效', 'the Cloudflare license is invalid')],
  [
    /^warp api \S+ \S+ returned status (\d{3})/,
    ([code]) => L(`Cloudflare 返回 HTTP ${code}`, `Cloudflare returned HTTP ${code}`),
  ],
  [
    /^The PIA username or password was rejected/,
    same('PIA 用户名或密码错误', 'wrong PIA username or password'),
  ],
  [
    /^(?:Sign in with a PIA account first|The PIA (?:token|authentication token)|The saved PIA credentials)/,
    same('请重新登录 PIA', 'sign in to PIA again'),
  ],
  [
    /^Enable NODE_TOKEN_ENCRYPTION before/,
    same(
      '面板未启用加密，无法保存 PIA 登录信息，请先设置 NODE_TOKEN_ENCRYPTION',
      'the panel can’t store PIA credentials without encryption. Set NODE_TOKEN_ENCRYPTION first.',
    ),
  ],
  [
    /^Enter a valid PIA username and password/,
    same('请填写用户名和密码', 'enter the username and the password'),
  ],
  [
    /^The PIA account changed/,
    same('PIA 账户已变更，请重试', 'the PIA account was just changed. Try again.'),
  ],
  [
    /^PIA's server identity could not be verified/,
    same(
      'PIA 服务器证书验证失败，已中止连接',
      'the PIA server’s certificate couldn’t be verified, so the connection was stopped',
    ),
  ],
  [
    /^PIA (?:authentication |key registration )?returned/,
    same('PIA 返回的数据异常，请稍后重试', 'PIA returned an unexpected response. Try again later.'),
  ],
  [
    /^The selected PIA (?:WireGuard )?server/,
    same(
      '该 PIA 服务器已不可用，请更换',
      'this PIA server is no longer available. Choose another.',
    ),
  ],
  [
    /^The PIA (?:server|region)[- ]list/,
    same('PIA 未返回可用的服务器列表', 'PIA returned no usable server list'),
  ],
  [
    /^The PIA server rejected WireGuard key registration/,
    same('该 PIA 服务器拒绝了密钥，请更换', 'this PIA server rejected the key. Choose another.'),
  ],
  // Servers
  [
    /^the stored API token belongs to the server it was entered for/,
    same(
      '地址或证书验证已更改，请重新填写令牌',
      'the address or certificate check changed. Enter the token again.',
    ),
  ],
  [
    /(?:outbound "(.+?)" is refused: )?Xray on this panel is not running or has no such outbound/,
    ([name]) =>
      name
        ? L(
            `本机 Xray 未运行，或出站“${name}”不可用`,
            `Xray isn’t running on this server, or the outbound “${name}” is unavailable`,
          )
        : L(
            '本机 Xray 未运行，或所选出站不可用',
            'Xray isn’t running on this server, or the outbound is unavailable',
          ),
  ],
  [/^node "(.*?)" (?:runs panel|has not reported its panel version)/, FAR_TOO_OLD],
  [/^node (.+?) does not support/, FAR_TOO_OLD],
  [
    /^(?:node .+ is disabled|node is disabled)$/,
    same('该服务器已停用，请先启用', 'this server is disabled. Enable it first.'),
  ],
  [/^node is no longer enabled and online/, same('该服务器当前离线', 'this server is offline')],
  [
    /^installed version \S+ is newer than latest published stable/,
    same(
      '当前版本高于最新正式版，不会降级',
      'the installed version is newer than the latest stable release and won’t be downgraded',
    ),
  ],
  [
    /^panel version \S+ does not support managed channel updates/,
    same('面板版本过低，请在该服务器上手动更新', 'the panel is too old. Update it on that server.'),
  ],
  [
    /this panel runs from a Docker image/,
    same(
      '面板运行在 Docker 中，请在服务器上更新镜像',
      'the panel runs in Docker. Update the image on the server.',
    ),
  ],
  [
    /^a panel update is already in progress/,
    same('已有更新正在进行', 'an update is already in progress'),
  ],
  [
    /^panel web update is supported only on Linux/,
    same('仅支持在 Linux 上更新面板', 'only panels on Linux can be updated here'),
  ],
  [
    /^(?:failed to start panel update job|download panel updater|panel updater)/,
    (_, cause) => L(`更新启动失败${cause}`, `the update couldn’t start${cause}`),
  ],
  [
    /no panel version has been released yet/,
    same('暂无发布版本', 'no version has been released yet'),
  ],
  [
    /outbound "(.+?)" is disabled or unavailable, so the connection pinned to it is refused/,
    ([name]) =>
      L(`出站“${name}”已停用或不可用`, `the outbound “${name}” is disabled or unavailable`),
  ],
  // Xray
  [
    /^xray v?(\S+) failed the config check and was not installed: ([\s\S]+)/,
    ([version, chain]) =>
      L(
        `Xray ${version} 不支持当前配置，未更换版本：${last(chain)}`,
        `Xray ${version} doesn’t accept the current configuration, so the version wasn’t changed: ${last(chain)}`,
      ),
  ],
  [
    /^xray v?(\S+) is installed, but the restart failed: ([\s\S]+)/,
    ([version, chain]) =>
      L(
        `已更换为 Xray ${version}，但启动失败：${last(chain)}`,
        `Xray ${version} was installed, but failed to start: ${last(chain)}`,
      ),
  ],
  [
    /^Xray update aborted: the downloaded archive does not match/,
    same(
      '下载文件校验失败，未更换版本',
      'the download failed verification, so the version wasn’t changed',
    ),
  ],
  [
    /^(?:download xray|xray checksum)/,
    (_, cause) => L(`Xray 下载失败${cause}`, `the Xray download failed${cause}`),
  ],
  [
    /^GitHub API (?:error|returned)/,
    same(
      '无法从 GitHub 获取版本，请稍后重试',
      'couldn’t get the versions from GitHub. Try again later.',
    ),
  ],
  [
    /^Xray (?:exited during startup|process did not start)/,
    same('Xray 启动失败', 'Xray failed to start'),
  ],
  [
    /^Xray authorization changed during startup/,
    same('启动期间用户发生变更，请重试', 'a user was changed during startup. Try again.'),
  ],
  [/^Xray did not become ready within/, same('Xray 启动超时', 'Xray didn’t become ready in time')],
  [
    /xray core rejects outbound "([^"]*)": ([\s\S]+)/,
    ([tag, chain]) =>
      L(
        `Xray 拒绝了出站“${tag}”：${last(chain)}`,
        `Xray rejected the outbound “${tag}”: ${last(chain)}`,
      ),
  ],
  [
    /config refused: Xray rejected the candidate/,
    same(
      'Xray 拒绝了该配置，未作任何更改',
      'Xray rejected this configuration. Nothing was changed.',
    ),
  ],
  // Data files; a configuration waiting for one is refused as well, so these come first.
  [
    /geo database (.+?) could not be downloaded/,
    ([files], cause) => L(`${files} 下载失败${cause}`, `${files} couldn’t be downloaded${cause}`),
  ],
  [
    /does not match the published SHA-256 checksum/,
    same(
      '下载文件校验失败，未更换文件',
      'the download failed verification, so the file wasn’t replaced',
    ),
  ],
  [
    /(?:Error (?:downloading Geofile|resolving Geofile release)|Failed to download Geofile)/,
    (_, cause) => L(`Geo 数据下载失败${cause}`, `the geo data couldn’t be downloaded${cause}`),
  ],
  [
    /config refused: ([\s\S]+)/,
    ([cause]) => L(`Xray 拒绝了该配置：${cause}`, `Xray rejected this configuration: ${cause}`),
  ],
  [
    /^Regular expression must not exceed (\d+) characters/,
    ([most]) => L(`内容过长，最多 ${most} 个字符`, `is too long. ${most} characters at most.`),
  ],
  [
    /^Regular expression is invalid: error parsing regexp: ([^:]+)(?:: `([\s\S]*)`)?/,
    ([slip, where = '']) => {
      const why = SLIPS[slip]?.(where) ?? L(`不支持“${where}”`, `“${where}” isn’t supported`);
      return L(`不是有效的正则表达式：${why}`, `isn’t a valid regular expression: ${why}`);
    },
  ],
  [
    /^kernel mode unavailable: ([\s\S]+)/,
    ([reasons]) => {
      const all = Object.entries({ ...HURDLES, ...TOOLS });
      const codes = all.filter(([, [pattern]]) => pattern.test(reasons)).map(([code]) => code);
      return join(
        L('系统内核模式不可用', 'system kernel mode isn’t available'),
        lacking(codes) || last(reasons),
      );
    },
  ],
  // The panel itself
  [/^invalid (?:two factor|2fa) code/, same('验证码错误', 'wrong code')],
  [/^username can not be longer than/, same('用户名过长', 'the username is too long')],
  [/^token ".*" has expired/, same('已过期，请重新生成', 'it has expired. Create a new one.')],
];
