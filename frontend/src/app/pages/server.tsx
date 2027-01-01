import { useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';

import { act, fail } from '../api';
import { plain } from '../reason';
import { follow, useCoreSheet, useShared } from '../data/core';
import { useEntries } from '../data/entries';
import {
  coreDown,
  isDown,
  nodeName,
  nodeNow,
  probeNode,
  restartNode,
  useNodes,
} from '../data/nodes';
import type { NodeRecord } from '../data/nodes';
import { entryName } from '../data/protocols';
import {
  addServer,
  dressed,
  fetchEntriesOf,
  fetchPin,
  followKey,
  followSheet,
  freshServer,
  refusal,
  removeServer,
  serverTroubles,
  sharedNow,
  useFarEntries,
  useServerSheet,
  wayTroubles,
} from '../data/server-doc';
import type { FarEntry, ServerDoc } from '../data/server-doc';
import { Slot } from '../ui/choose';
import { Form } from '../ui/form';
import type { Option, Rows } from '../ui/form';
import { grouped } from '../ui/format';
import { count, join, L, NB, post, pre } from '../ui/lang';
import type { Pair } from '../ui/lang';
import { either } from '../ui/lens';
import { Act, Acts, Btn, cls, Fact, Facts, Lede, Line, Note, Spec } from '../ui/parts';
import { forget, useBlank } from '../ui/sheet';
import type { Problems, Sheet } from '../ui/sheet';
import { Detail } from '../ui/shell';
import { marked, tell, view } from '../ui/view';
import { seen } from './looking';
import { useWays } from './prefs/ways';
import { LastWords } from './stopped';
import { UpdateServers } from './update';

const NEED: Pair = ['必填', 'Required'];
const HOW: Option[] = [
  ['verify', ['验证证书', 'Verify certificate']],
  ['pin', ['固定证书指纹', 'Pin certificate']],
  ['mtls', ['双向 TLS（mTLS）', 'Mutual TLS (mTLS)']],
  ['skip', ['跳过验证', 'Skip verification']],
];
const HOW_NOTE: Partial<Record<ServerDoc['tlsVerifyMode'], Pair>> = {
  skip: [
    '存在中间人攻击风险，令牌可能被窃取',
    'Vulnerable to man-in-the-middle attacks. The token could be stolen.',
  ],
  mtls: [
    '请先将本机证书添加到目标服务器',
    'Add this server’s certificate to the target server first',
  ],
  pin: ['适用于自签名证书', 'For self-signed certificates'],
};

const where = (s: ServerDoc): Rows => [
  ['name', 'text', ['名称', 'Name'], '', null, NEED],
  [
    'address',
    'text',
    ['地址', 'Address'],
    '',
    s.id ? null : ['可直接粘贴目标服务器的完整面板地址', 'You can paste the full panel URL'],
    s.id ? ['example.com', 'example.com'] : NEED,
  ],
  [
    'scheme',
    'pick',
    ['协议', 'Protocol'],
    'https',
    s.scheme === 'http'
      ? [
          '令牌将以明文传输，仅建议在内网使用',
          'The token is sent unencrypted. Use it only on a private network.',
        ]
      : null,
    [
      ['https', ['HTTPS', 'HTTPS']],
      ['http', ['HTTP', 'HTTP']],
    ],
  ],
  ['port', 'num', ['端口', 'Port']],
  ['basePath', 'text', ['路径', 'Path'], '/'],
  ['allowPrivateAddress', 'sw', ['允许内网地址', 'Allow private addresses'], false],
  ['remark', 'text', ['备注', 'Note'], '', null, ['无', 'None']],
];
const trust = (s: ServerDoc): Rows => {
  const mutual = s.tlsVerifyMode === 'mtls' && s.scheme === 'https';
  return [
    [
      'apiToken',
      'secret',
      ['API 令牌', 'API token'],
      '',
      mutual
        ? ['仅更新面板时需要', 'Only needed to update the panel']
        : [
            '在目标服务器的“设置 › 开发者”中生成，权限选择“同步并管理服务器”',
            'Generate it on the target server under Settings › Developer, with the “Sync and manage server” scope',
          ],
      mutual ? ['选填', 'Optional'] : NEED,
    ],
    s.scheme === 'https' && [
      'tlsVerifyMode',
      'pick',
      ['证书验证', 'Certificate check'],
      'verify',
      HOW_NOTE[s.tlsVerifyMode],
      HOW,
    ],
    s.scheme === 'https' && [
      'pinnedCertSha256',
      'text',
      ['证书指纹', 'Certificate fingerprint'],
      '',
      null,
      ['SHA-256', 'SHA-256'],
      ['tlsVerifyMode', (how: string) => how === 'pin'],
    ],
  ];
};

function Address({ sheet }: { sheet: Sheet<ServerDoc> }) {
  return (
    <Spec title={L('地址', 'Address')}>
      <Form sheet={sheet} rows={where(sheet.now)} />
    </Spec>
  );
}
/** `check` marks what keeps the other server from being asked at all. */
function Trust({ sheet, check }: { sheet: Sheet<ServerDoc>; check: () => boolean }) {
  const s = sheet.now;
  const busy = view.use((now) => now.busy === 'pin');
  const https = s.scheme === 'https';
  const fetchIt = () =>
    check() &&
    act(
      'pin',
      async () => sheet.put('pinnedCertSha256', await fetchPin(s)),
      L('已获取证书指纹', 'Fingerprint fetched'),
    );
  return (
    <Spec title={L('身份验证', 'Authentication')}>
      <Form sheet={sheet} rows={trust(s)} />
      {https && s.tlsVerifyMode === 'pin' && (
        <Acts>
          <Act off={busy} onPress={() => void fetchIt()}>
            {busy ? L('获取中…', 'Fetching…') : L('获取证书指纹', 'Fetch fingerprint')}
          </Act>
        </Acts>
      )}
      {https && s.tlsVerifyMode === 'mtls' && (
        <Acts>
          <Act to="/settings/servers/mtls">{L('设置双向 TLS', 'Set up mutual TLS')}</Act>
        </Acts>
      )}
    </Spec>
  );
}

const optionOf = (e: FarEntry): Option => {
  const name = entryName({ remark: e.remark, protocol: e.protocol, port: e.port });
  return [e.tag, [name, name]];
};
const syncing = (s: ServerDoc, far: FarEntry[] | undefined, ways: Option[]): Rows => {
  const known = (far ?? []).map(optionOf);
  const lost = s.inboundTags.filter((tag) => !known.some(([one]) => one === tag));
  return [
    [
      'inboundSyncMode',
      'pick',
      ['同步入站', 'Inbounds to sync'],
      'all',
      null,
      [
        ['all', ['全部', 'All']],
        ['selected', ['指定入站', 'Selected']],
      ],
    ],
    (far || lost.length > 0) && [
      'inboundTags',
      'many',
      ['入站', 'Inbounds'],
      null,
      ['未选择时不同步任何入站', 'If none are selected, nothing is synced'],
      [...known, ...lost.map((tag): Option => [tag, [tag, tag]])],
      ['inboundSyncMode', (how: string) => how === 'selected'],
      ['未选择', 'None selected'],
    ],
    [
      'outboundTag',
      'pick',
      ['连接使用的出站', 'Outbound for the connection'],
      '',
      s.outboundTag
        ? [
            '不会改为直连，本机 Xray 停止时无法连接该服务器',
            'Never connects directly, so the server is out of reach while Xray is stopped here',
          ]
        : null,
      [['', ['直连', 'Direct']], ...ways],
    ],
  ];
};
const following = (id: number): Rows => [
  [
    followKey(id),
    'sw',
    ['同步共享规则', 'Sync shared rules'],
    false,
    ['共享规则优先于该服务器自身的规则', 'Shared rules take priority over the server’s own'],
  ],
];
const running: Rows = [
  [
    'enable',
    'sw',
    ['启用', 'Enabled'],
    true,
    [
      '停用后停止同步和数据采集，目标服务器不受影响',
      'When off, syncing and data collection stop. The server keeps running.',
    ],
  ],
];

/* ── One more ─────────────────────────────────────── */
export function NewServerPage() {
  const navigate = useNavigate();
  const ways = useWays();
  const { sheet: raw, setProblems } = useBlank(freshServer);
  const [follows, setFollows] = useState(false);
  const [far, setFar] = useState<FarEntry[]>();
  const busy = view.use((now) => now.busy);
  const sheet = dressed(raw);
  const s = raw.now;
  const passes = (bad: Problems) => {
    const n = Object.keys(bad).length;
    setProblems(bad);
    if (n) tell(marked(n));
    return !n;
  };
  const look = () => {
    const { name: _unnamed, ...bad } = serverTroubles(s);
    if (passes(bad))
      void act('far', async () => {
        const all = await fetchEntriesOf(s);
        setFar(all);
        if (!all.length) tell(L('该服务器暂无入站', 'No inbounds on that server'));
      });
  };
  const connect = async () => {
    if (!passes(serverTroubles(s))) return;
    const made = await act('connect', async () => {
      const one = await addServer(s);
      if (follows && !one.trouble) await follow(one.id);
      return one;
    });
    if (!made.ok) return;
    const { id, trouble } = made.result;
    void navigate(`/servers/${id}`, { replace: true, state: { from: '/settings/servers' } });
    if (trouble) fail(new Error(trouble));
    else tell(L(`已添加“${s.name.trim()}”`, `Added “${s.name.trim()}”`));
  };
  const own = either(
    (key) => key === followKey(0),
    {
      ...sheet,
      get: () => follows,
      was: () => undefined,
      put: (_key, on) => setFollows(Boolean(on)),
    } as Sheet,
    sheet as unknown as Sheet,
  );
  return (
    <Detail
      up="/settings/servers"
      title={L('添加服务器', 'Add server')}
      body={
        <Lede>
          {L('需先在目标服务器上安装本面板', 'Install this panel on the target server first')}
        </Lede>
      }
      acts={
        <Btn main off={busy === 'connect'} onPress={() => void connect()}>
          {busy === 'connect' ? L('连接中…', 'Connecting…') : L('添加', 'Add')}
        </Btn>
      }
    >
      <Address sheet={sheet} />
      <Trust sheet={sheet} check={() => passes(wayTroubles(s))} />
      <Spec title={L('同步', 'Sync')}>
        <Form sheet={own} rows={syncing(s, far, ways)} />
        {s.inboundSyncMode === 'selected' && !far && (
          <Acts>
            <Act off={busy === 'far'} onPress={look}>
              {busy === 'far' ? L('加载中…', 'Loading…') : L('获取入站列表', 'Load inbounds')}
            </Act>
          </Acts>
        )}
        <Form sheet={own} rows={following(0)} />
      </Spec>
    </Detail>
  );
}

/* ── One that is connected ────────────────────────── */
function Standing({ n }: { n: NodeRecord }) {
  if (n.enable === false)
    return L('已停用，不再同步和采集数据', 'Disabled. Nothing is synced or collected.');
  const [text] = nodeNow(n);
  if (isDown(n)) {
    return (
      <>
        {text}
        {n.lastError && `${L('，', ', ')}${plain(n.lastError)}`}
        <br />
        {L('离线期间的更改将在恢复后同步', 'Changes made now sync once it’s back online')}
      </>
    );
  }
  if (coreDown(n)) {
    return L('在线，Xray 未运行', 'Online, but Xray isn’t running');
  }
  if (n.status !== 'online') return L('连接中…', 'Connecting…');
  return join(
    L('在线', 'Online'),
    Boolean(n.latencyMs) && L(`延迟 ${n.latencyMs}${NB}ms`, `${n.latencyMs}${NB}ms`),
    n.configDirty && L('正在同步更改', 'syncing changes'),
  );
}

function Now({ n }: { n: NodeRecord }) {
  const [text, bad] = nodeNow(n);
  return (
    <Spec title={L('概览', 'Overview')}>
      <Facts>
        <Fact name={L('状态', 'Status')} tone={bad ? 'bad' : undefined}>
          {text}
        </Fact>
        <Fact name={L('面板', 'Panel')}>{n.panelVersion || '—'}</Fact>
        <Fact name="Xray">{n.xrayVersion || '—'}</Fact>
        <Fact name={L('入站', 'Inbounds')}>{grouped(n.inboundCount ?? 0)}</Fact>
        <Fact name={L('用户', 'Users')}>{grouped(n.clientCount ?? 0)}</Fact>
        <Fact name={L('在线', 'Online')}>{grouped(n.onlineCount ?? 0)}</Fact>
      </Facts>
    </Spec>
  );
}

function Foot({ n }: { n: NodeRecord }) {
  const navigate = useNavigate();
  const { data: entries = [] } = useEntries();
  const name = nodeName(n);
  const on = n.enable !== false && !isDown(n);
  const mine = entries.filter((e) => e.nodeId === n.id).length;
  const remove = async () => {
    const { ok } = await act(
      'server',
      () => removeServer(n.id),
      L(`已移除${pre(name)}${name}`, `Removed ${name}`),
    );
    if (!ok) return;
    forget(`server:${n.id}`);
    if (seen.get().server === n.id) seen.set({ server: 0 });
    void navigate('/settings/servers', { replace: true });
  };
  return (
    <>
      <Acts foot>
        {on && (
          <>
            <Act opens="fleetup">{L('更新面板', 'Update panel')}</Act>
            <Act
              onPress={() =>
                void act(
                  'server',
                  () => restartNode(n.id, 'panel'),
                  L('正在重启面板', 'Restarting the panel'),
                )
              }
            >
              {L('重启面板', 'Restart panel')}
            </Act>
            {!coreDown(n) && (
              <Act
                onPress={() =>
                  void act(
                    'server',
                    () => restartNode(n.id, 'xray'),
                    L('正在重启 Xray', 'Restarting Xray'),
                  )
                }
              >
                {L('重启 Xray', 'Restart Xray')}
              </Act>
            )}
          </>
        )}
        <Act tone="bad" opens="unlink">
          {L('移除', 'Remove')}
        </Act>
      </Acts>
      <UpdateServers of="fleetup" label={L('更新面板', 'Update panel')} nodes={[n]} />
      <Slot
        of="unlink"
        label={L('移除', 'Remove')}
        choices={
          mine
            ? [
                {
                  note: L(
                    `该服务器仍有 ${mine}${NB}个入站，请先迁移或删除`,
                    `This server still has ${count(mine, 'inbound')}. Move or delete them first.`,
                  ),
                },
                {
                  label: L('查看入站', 'View inbounds'),
                  run: () => void navigate('/network', { state: { from: `/servers/${n.id}` } }),
                },
              ]
            : [
                {
                  note: L(
                    '仅解除管理，目标服务器将继续运行',
                    'This only stops managing it. The server keeps running.',
                  ),
                },
                { label: L('移除', 'Remove'), tone: 'bad', run: () => void remove() },
                { label: L('取消', 'Cancel'), run: () => {} },
              ]
        }
      />
    </>
  );
}

function One({ n }: { n: NodeRecord }) {
  const raw = useServerSheet(n);
  const core = useCoreSheet();
  const { data: shared } = useShared();
  const ways = useWays();
  const navigate = useNavigate();
  const busy = view.use((now) => now.busy === 'node');
  const waking = view.use((now) => now.busy === 'wake');
  const [stopped, setStopped] = useState<Problems>({});
  const picking = raw?.now.inboundSyncMode === 'selected';
  const { data: far, isLoading, error } = useFarEntries(n, Boolean(picking) && !isDown(n));
  if (!raw || !core) return <main aria-busy="true" />;
  const marked: Sheet<ServerDoc> = {
    ...raw,
    problem: (key) => raw.problem(key) ?? stopped[key],
  };
  const sheet = dressed(marked);
  const s = raw.now;
  const name = nodeName(n);
  const down = isDown(n);
  const on = n.enable !== false;
  const probe = () =>
    act('node', async () => {
      const now = await probeNode(n.id);
      if (now.status !== 'online')
        throw new Error(now.error || L('仍无法连接', 'Still unreachable'));
      tell(
        down
          ? L(`${name}${post(name)}已恢复`, `${name} is back online`)
          : L(`连接正常，延迟 ${now.latencyMs}${NB}ms`, `Connected, ${now.latencyMs}${NB}ms`),
      );
    });
  const wake = () => act('wake', () => restartNode(n.id, 'xray'), L('Xray 已启动', 'Xray started'));
  const both = either(
    (key) => key === followKey(n.id),
    followSheet(core, n.id),
    sheet as unknown as Sheet,
  );
  const rules = shared?.rules.length ?? 0;
  const follows = core.now.shared.nodeIds.includes(n.id);
  return (
    <Detail
      up="/settings/servers"
      title={name}
      tone={down && on ? 'bad' : coreDown(n) ? 'warn' : ''}
      body={
        <>
          <Lede>
            <Standing n={n} />
          </Lede>
          {coreDown(n) && <LastWords error={n.xrayError} />}
        </>
      }
      acts={
        on && (
          <>
            {coreDown(n) && (
              <Btn main off={waking} onPress={() => void wake()}>
                {waking ? L('启动中…', 'Starting…') : L('启动 Xray', 'Start Xray')}
              </Btn>
            )}
            <Btn main={down} off={busy} onPress={() => void probe()}>
              {busy
                ? L('连接中…', 'Connecting…')
                : down
                  ? L('重试', 'Try again')
                  : L('测试连接', 'Test connection')}
            </Btn>
            <Act
              onPress={() => {
                seen.set({ server: n.id });
                void navigate('/');
              }}
            >
              {L('查看监控', 'View metrics')}
            </Act>
          </>
        )
      }
    >
      <Now n={n} />
      <Address sheet={sheet} />
      <Trust
        sheet={sheet}
        check={() => {
          const bad = wayTroubles(s);
          setStopped(bad);
          return !Object.keys(bad).length;
        }}
      />
      <Spec title={L('同步', 'Sync')}>
        <Form sheet={both} rows={syncing(s, far, ways)} />
        {picking && isLoading && <Note>{L('加载中…', 'Loading…')}</Note>}
        {picking && error && (
          <Note bad>
            {L('入站列表加载失败：', 'The inbounds didn’t load: ')}
            {error.message}
          </Note>
        )}
        <Form sheet={both} rows={following(n.id)} />
        {follows && n.sharedRouting && (
          <Line
            name={L('共享规则', 'Shared rules')}
            note={refusal(n)}
            value={
              <span className={cls(Boolean(n.routingError) && 'bad')}>
                {join(L(`${rules}${NB}条`, String(rules)), sharedNow(n, shared?.hash))}
              </span>
            }
            to="/network"
          />
        )}
        <Form sheet={both} rows={running} />
      </Spec>
      <Foot n={n} />
    </Detail>
  );
}

export function ServerPage() {
  const { id } = useParams();
  const { nodes, fetched } = useNodes();
  const n = nodes.find((one) => String(one.id) === id);
  if (n) return <One key={n.id} n={n} />;
  if (!fetched) return <main aria-busy="true" />;
  return <Navigate to="/settings/servers" replace />;
}
