import { useMemo } from 'react';
import type { ReactNode } from 'react';

import type { Status } from '@/models/status';

import { act } from '../api';
import { plain as worded } from '../reason';
import { useCore } from '../data/core';
import { useEntries } from '../data/entries';
import { exitsOf, useOutside } from '../data/exits';
import { entryName } from '../data/protocols';
import {
  coreDown,
  isDown,
  midway,
  nodeName,
  probeNode,
  restartNode,
  useHere,
  useNodes,
} from '../data/nodes';
import type { NodeRecord } from '../data/nodes';
import { outOfReach, useDeadExits } from '../data/reach';
import { ownRules } from '../data/rules';
import { backup, backupForSqlite, onPostgres, restartPanel, useSettings } from '../data/panel';
import {
  coresOf,
  gridOf,
  installCore,
  isSwamped,
  metricOf,
  RANGES,
  startCore,
  stopCore,
  useCoreVersions,
  useHistory,
  useRecent,
  useStatus,
  useTrack,
} from '../data/server';
import type { Metric, MetricId, Range } from '../data/server';
import { told } from '../told';
import { Chart, Tile } from '../ui/chart';
import { close, Slot } from '../ui/choose';
import type { Choice } from '../ui/choose';
import { ago, amount, lasting, plain, size } from '../ui/format';
import type { Figure } from '../ui/format';
import { L, list, NB, post, pre, sentence, T } from '../ui/lang';
import {
  Act,
  Acts,
  Btn,
  cls,
  Fact,
  Facts,
  Large,
  Lede,
  Meter,
  Mini,
  Note,
  Spec,
  Tab,
  Void,
  Word,
} from '../ui/parts';
import { Hero, Wrap } from '../ui/shell';
import { view } from '../ui/view';
import { seen } from './looking';
import { EVERY } from './prefs/options';
import { LastWords, StartCore } from './stopped';
import { UpdateServers, useUpdate } from './update';

const doing = (id: string) => view.use((now) => now.busy === id);

const bare = (version: string) => version.replace(/^v/, '');
function VersionSlot({ now }: { now: string }) {
  const open = view.use((v) => v.open === 'version');
  const versions = useCoreVersions(open);
  const busy = doing('core');
  const choices = (): Choice[] => {
    if (busy) return [{ note: L('切换中…', 'Switching…') }];
    if (versions.isPending) return [{ note: L('加载中…', 'Loading…') }];
    if (!versions.data) {
      return [
        { note: L('版本列表加载失败', 'The versions didn’t load') },
        { label: L('重试', 'Try again'), keep: true, run: () => void versions.refetch() },
      ];
    }
    return [
      ...versions.data.slice(0, 12).map((v) => ({
        label: bare(v),
        on: bare(v) === now,
        keep: true,
        run: () => {
          if (bare(v) === now) return;
          void act(
            'core',
            () => installCore(v),
            L(`已切换到 ${bare(v)}`, `Switched to ${bare(v)}`),
          ).then(({ ok }) => ok && close('version'));
        },
      })),
      {
        note: L(
          `切换版本时连接会中断约 2${NB}秒，旧版本可能不兼容当前配置`,
          'Connections drop for about 2 seconds. An older version may not support this configuration.',
        ),
      },
    ];
  };
  return <Slot of="version" label={L('Xray 版本', 'Xray version')} choices={choices} />;
}

interface Health {
  tone?: string;
  title: string;
  body: ReactNode;
  acts?: ReactNode;
  /** The sentence names the version of the core, and lets one change it. */
  versioned?: boolean;
}
function useHealth(status: Status, node: NodeRecord | undefined, down: NodeRecord[]): Health {
  const here = useHere();
  const entries = useEntries();
  const dead = useDeadExits();
  const starting = doing('core');
  const retrying = doing('node');
  const looking = seen.use((now) => now.metric);
  const { state, errorMsg, version } = status.xray;
  const share = status.disk.percent;
  const week = useHistory('/server/history', metricOf('disk'), RANGES.week.step, share >= 90);
  const word = <Word opens="version">{version || L('未知版本', 'unknown version')}</Word>;
  const lookAt = (metric: MetricId, range: Range) => {
    const long = T(RANGES[range].name);
    return looking === metric ? undefined : (
      <Btn main onPress={() => seen.set({ server: 0, metric, range })}>
        {L(`查看 ${long}趋势`, `View the last ${long.replace(/^1 /, '')}`)}
      </Btn>
    );
  };

  if (state === 'error') {
    return {
      tone: 'bad',
      title: L('Xray 异常退出', 'Xray exited unexpectedly'),
      body: (
        <>
          <Lede>{L('所有连接已断开', 'All connections dropped')}</Lede>
          <LastWords error={errorMsg} />
        </>
      ),
      acts: (
        <>
          <StartCore>{L('重新启动', 'Restart')}</StartCore>
          <Act to="/log">{L('查看日志', 'View logs')}</Act>
        </>
      ),
    };
  }
  if (state === 'stop') {
    return {
      title: L('Xray 已停止', 'Xray is stopped'),
      body: <Lede>{L('所有连接已断开', 'All connections are down')}</Lede>,
      acts: <StartCore>{L('启动', 'Start')}</StartCore>,
    };
  }
  const lost = down.find((n) => n.id === node?.id) ?? down[0];
  if (lost) {
    const name = nodeName(lost);
    const names = (entries.data ?? [])
      .filter((e) => e.nodeId === lost.id && e.enable)
      .map((e) => `“${entryName(e)}”`);
    const since = lost.lastHeartbeat ? ago(lost.lastHeartbeat * 1000) : '';
    return {
      tone: 'bad',
      title: L(`${name}${post(name)}离线`, `${name} is offline`),
      body: (
        <>
          <Lede>
            {L(
              `${since ? `${since}断开连接，` : ''}${names.length ? `入站${list(names)}不可用，` : ''}${here}${post(here)}运行正常`,
              `${since ? `Disconnected ${since}. ` : ''}${names.length ? `${list(names)} ${names.length > 1 ? 'are' : 'is'} unavailable. ` : ''}${here} is running normally.`,
            )}
          </Lede>
          {lost.lastError && <Note bad>{sentence(worded(lost.lastError))}</Note>}
        </>
      ),
      acts: (
        <>
          <Btn
            main
            onPress={() =>
              act(
                'node',
                async () => {
                  const r = await probeNode(lost.id);
                  if (r.status !== 'online')
                    throw new Error(r.error || L('仍无法连接', 'Still unreachable'));
                },
                L(`${name}${post(name)}已恢复`, `${name} is back online`),
              )
            }
          >
            {retrying ? L('连接中…', 'Connecting…') : L('重试', 'Try again')}
          </Btn>
          <Act to={`/servers/${lost.id}`}>{L('连接设置', 'Connection settings')}</Act>
        </>
      ),
    };
  }
  if (dead.length && !node) {
    return {
      tone: 'bad',
      title: outOfReach(dead),
      body: (
        <Lede>
          {L(
            `相关连接已中断，${here}${post(here)}和 Xray 运行正常`,
            `Connections through it are down. ${here} and Xray are running normally.`,
          )}
        </Lede>
      ),
      acts: (
        <Btn main to="/network">
          {L('查看网络', 'View network')}
        </Btn>
      ),
    };
  }
  if (share >= 90 && !node) {
    const left = amount(status.disk.total - status.disk.current);
    const past = (week.data?.[0] ?? []).filter((p) => p.v > 0);
    const first = past[0];
    const last = past[past.length - 1];
    const days = first && last ? (last.t - first.t) / 86400 : 0;
    const pace = days >= 1 ? (last.v - first.v) / days : 0;
    const rest = pace > 0.05 ? Math.floor((100 - share) / pace) : 0;
    return {
      tone: 'warn',
      title: L('磁盘空间不足', 'Low disk space'),
      body: (
        <Lede>
          {L(
            `${here}${post(here)}剩余 ${left}${rest && rest < 90 ? `，按最近 ${Math.round(days)}${NB}天的用量，约 ${rest}${NB}天后用尽` : ''}`,
            `${left} left on ${midway(here)}${rest && rest < 90 ? `, about ${rest}${NB}days at the current rate` : ''}`,
          )}
        </Lede>
      ),
      acts: lookAt('disk', !week.data || days > 1 ? 'week' : days ? 'day' : 'hour'),
    };
  }
  if (isSwamped(status) && !node) {
    const lately = plain(metricOf('load').show(status.loads[2]));
    const full = coresOf(status);
    return {
      tone: 'warn',
      title: L('负载过高', 'High load'),
      body: (
        <Lede>
          {L(
            `最近 15${NB}分钟平均负载 ${lately}，满载为 ${full}，连接可能变慢`,
            `Load averaged ${lately} over the last 15${NB}minutes (${full} is full). Connections may slow down.`,
          )}
        </Lede>
      ),
      acts: lookAt('load', 'hour'),
    };
  }
  if (entries.data && !entries.data.length) {
    return {
      versioned: true,
      title: L('暂无入站', 'No inbounds'),
      body: (
        <>
          <Lede>
            {L(
              <>Xray {word} 运行中，添加入站后即可使用</>,
              <>Xray {word} is running. Add an inbound to start using it</>,
            )}
          </Lede>
          <VersionSlot now={version} />
        </>
      ),
      acts: (
        <Btn main to="/network/entries/new">
          {L('添加入站', 'Add inbound')}
        </Btn>
      ),
    };
  }
  if (node) {
    const name = nodeName(node);
    const up = lasting(node.uptimeSecs ?? node.telemetry?.uptimeSecs ?? 0);
    if (coreDown(node)) {
      return {
        tone: 'bad',
        title: L(`${name}${post(name)}的 Xray 已停止`, `Xray is stopped on ${name}`),
        body: (
          <>
            <Lede>
              {L('服务器在线，Xray 未运行', 'The server is online, but Xray isn’t running')}
            </Lede>
            <LastWords error={node.xrayError} />
          </>
        ),
        acts: (
          <Btn
            main
            onPress={() =>
              act(
                'core',
                () => restartNode(node.id, 'xray'),
                L('已发送重启指令', 'Restart requested'),
              )
            }
          >
            {starting ? L('启动中…', 'Starting…') : L('重新启动', 'Restart')}
          </Btn>
        ),
      };
    }
    return {
      title: L('一切正常', 'Everything is running normally'),
      body: (
        <Lede>
          {L(
            `${name}${post(name)}已运行 ${up}，Xray ${node.xrayVersion ?? ''}`,
            `${name} up ${up}, Xray ${node.xrayVersion ?? ''}`,
          )}
        </Lede>
      ),
    };
  }
  return {
    versioned: true,
    title: L('一切正常', 'Everything is running normally'),
    body: (
      <>
        <Lede>
          {L(
            <>
              服务器已运行 {lasting(status.uptime)}，Xray {word}
            </>,
            <>
              Server up {lasting(status.uptime)}, Xray {word}
            </>,
          )}
        </Lede>
        <VersionSlot now={version} />
      </>
    ),
  };
}

function Vital({
  id,
  value,
  share,
  spark,
  children,
}: {
  id: MetricId;
  value: Figure;
  share?: number;
  spark?: (number | null)[];
  children?: ReactNode;
}) {
  const on = seen.use((now) => now.metric === id);
  return (
    <Tile
      name={T(metricOf(id).name)}
      value={value}
      on={on}
      onPress={() => seen.set({ metric: id })}
      picture={
        share === undefined ? (
          <Mini values={spark ?? []} />
        ) : (
          <Meter share={share} tone={share >= 90 ? 'warn' : undefined} />
        )
      }
    >
      {children ?? null}
    </Tile>
  );
}
const pairSize = (now: number, total: number) => {
  const [a, ua] = size(now);
  const [b, ub] = size(total);
  return ua === ub ? `${a} / ${b}${NB}${ub}` : `${a}${NB}${ua} / ${b}${NB}${ub}`;
};
function Tiles({ status }: { status: Status }) {
  const [tcp, udp] = useRecent(['tcpCount', 'udpCount']);
  const cores = coresOf(status);
  const ghz = status.cpuSpeedMhz
    ? `${(status.cpuSpeedMhz / 1000).toFixed(1).replace(/\.0$/, '')}${NB}GHz`
    : '';
  const show = (id: MetricId, n: number) => metricOf(id).show(n);
  return (
    <div className="vitals">
      <Vital id="cpu" value={show('cpu', status.cpu.percent)} share={status.cpu.percent}>
        {L(`${cores}${NB}核`, `${cores}${NB}${cores === 1 ? 'core' : 'cores'}`)}
        {ghz && `${L('，', ', ')}${ghz}`}
      </Vital>
      <Vital id="mem" value={show('mem', status.mem.percent)} share={status.mem.percent}>
        {pairSize(status.mem.current, status.mem.total)}
      </Vital>
      <Vital id="disk" value={show('disk', status.disk.percent)} share={status.disk.percent}>
        {pairSize(status.disk.current, status.disk.total)}
      </Vital>
      <Vital id="swap" value={show('swap', status.swap.percent)} share={status.swap.percent}>
        {status.swap.total
          ? pairSize(status.swap.current, status.swap.total)
          : L('未启用', 'Not enabled')}
      </Vital>
      <Vital
        id="conn"
        value={show('conn', status.tcpCount + status.udpCount)}
        spark={tcp.map((v, i) => (v === null ? null : v + (udp[i] ?? 0)))}
      >
        TCP{NB}
        {status.tcpCount}
        {L('，', ', ')}UDP{NB}
        {status.udpCount}
      </Vital>
      <Vital
        id="load"
        value={show('load', status.loads[0] ?? 0)}
        share={((status.loads[0] ?? 0) / Math.max(1, cores)) * 100}
      >
        {L(`满载 ${cores}`, `Full at ${cores}`)}
      </Vital>
    </div>
  );
}

function Here({ status, versioned }: { status: Status; versioned?: boolean }) {
  const entries = useEntries();
  const core = useCore();
  const settings = useSettings().data;
  const reveal = seen.use((now) => now.reveal);
  const busy = doing('core');
  const restarting = doing('panel');
  const update = useUpdate();
  const on = status.xray.state === 'running';
  const failed = status.xray.state === 'error';
  const outside = useOutside();
  const xray = core.data?.xraySetting;
  const hidden = L('点击显示', 'Show');
  const ip = (value: string | number) => {
    const text = String(value || '');
    if (!text || text === 'N/A') return <span className="dim">{L('无', 'None')}</span>;
    return <Word onPress={() => seen.set({ reveal: !reveal })}>{reveal ? text : hidden}</Word>;
  };
  const report =
    settings?.tgBotEnable && settings.tgBotBackup
      ? settings.tgRunTime
      : settings?.discordBotEnable && settings.discordBotBackup
        ? settings.discordRunTime
        : '';
  const rates = (id: MetricId, a: number, b: number) => (
    <Word onPress={() => seen.set({ metric: id })}>{plain(metricOf(id).show(a + b))}</Word>
  );
  return (
    <>
      <Spec title={L('内核', 'Core')}>
        <Facts>
          {on ? (
            <Fact name={L('运行时间', 'Uptime')}>{lasting(status.appStats.uptime)}</Fact>
          ) : (
            <Fact name={L('状态', 'Status')} tone={failed ? 'bad' : undefined}>
              {failed ? L('异常退出', 'Crashed') : L('已停止', 'Stopped')}
            </Fact>
          )}
          <Fact name={L('入站', 'Inbounds')}>
            <Word to="/network">{entries.data?.length ?? '—'}</Word>
          </Fact>
          <Fact name={L('规则', 'Rules')}>
            <Word to="/network">{xray ? ownRules(xray).length + 1 : '—'}</Word>
          </Fact>
          <Fact name={L('出站', 'Outbounds')}>
            <Word to="/network">{xray ? exitsOf(xray, outside).length : '—'}</Word>
          </Fact>
        </Facts>
        <Acts>
          {on ? (
            <>
              <Act onPress={() => act('core', startCore, L('Xray 已重启', 'Xray restarted'))}>
                {busy ? L('重启中…', 'Restarting…') : L('重启 Xray', 'Restart Xray')}
              </Act>
              <Act opens="stop">{L('停止', 'Stop')}</Act>
            </>
          ) : (
            <Act onPress={() => act('core', startCore, L('Xray 已启动', 'Xray started'))}>
              {busy ? L('启动中…', 'Starting…') : L('启动 Xray', 'Start Xray')}
            </Act>
          )}
          <Act to="/log">{L('日志', 'Logs')}</Act>
          <Act to="/network/config">{L('完整配置', 'Full configuration')}</Act>
          <Act to="/metrics">{L('运行指标', 'Metrics')}</Act>
          {!versioned && (
            <Act opens="version">
              {status.xray.version
                ? L(`版本 ${status.xray.version}`, `Version ${status.xray.version}`)
                : L('切换版本', 'Change version')}
            </Act>
          )}
        </Acts>
        {!versioned && <VersionSlot now={status.xray.version} />}
        {on && (
          <Slot
            of="stop"
            label={L('停止 Xray', 'Stop Xray')}
            choices={() => [
              { note: L('所有连接将立即断开', 'All connections will drop immediately') },
              {
                label: L('停止 Xray', 'Stop Xray'),
                tone: 'bad',
                run: () => void act('core', stopCore, L('Xray 已停止', 'Xray stopped')),
              },
            ]}
          />
        )}
      </Spec>
      <Spec title={L('流量', 'Traffic')}>
        <Facts>
          <Fact name={L('累计发送', 'Total sent')}>{amount(status.netTraffic.sent)}</Fact>
          <Fact name={L('累计接收', 'Total received')}>{amount(status.netTraffic.recv)}</Fact>
          <Fact name={L('数据包', 'Packets')}>
            {rates('pkt', status.netIO.pktUp ?? 0, status.netIO.pktDown ?? 0)}
          </Fact>
          <Fact name={L('磁盘读写', 'Disk activity')}>
            {rates('io', status.diskIO.read, status.diskIO.write)}
          </Fact>
        </Facts>
      </Spec>
      <Spec title={L('服务器', 'Server')}>
        <Facts>
          <Fact name={L('网卡', 'Interface')}>
            {status.networkInterface?.name || L('全部', 'All')}
          </Fact>
          <Fact name="IPv4">{ip(status.publicIP.ipv4)}</Fact>
          <Fact name="IPv6" wide>
            {ip(status.publicIP.ipv6)}
          </Fact>
        </Facts>
      </Spec>
      <Spec title={L('面板', 'Panel')}>
        <Facts>
          <Fact name={L('版本', 'Version')}>{told('panel-version') || '—'}</Fact>
          <Fact name={L('内存占用', 'Memory')}>{amount(status.appStats.mem)}</Fact>
          <Fact name={L('线程', 'Threads')}>{status.appStats.threads}</Fact>
          <Fact name={L('自动备份', 'Auto backup')}>
            <Word to="/settings/backup?at=tgBotBackup">
              {report ? (EVERY[report] ? T(EVERY[report]) : L('已开启', 'On')) : L('未开启', 'Off')}
            </Word>
          </Fact>
        </Facts>
        <Acts>
          {update.act}
          <Act onPress={backup}>{L('下载备份', 'Download backup')}</Act>
          {onPostgres() && (
            <Act onPress={backupForSqlite}>{L('下载 SQLite 格式', 'Download as SQLite')}</Act>
          )}
          <Act to="/settings/backup/restore">{L('从备份恢复', 'Restore from backup')}</Act>
          <Act onPress={() => act('panel', () => restartPanel())}>
            {restarting ? L('重启中…', 'Restarting…') : L('重启面板', 'Restart panel')}
          </Act>
        </Acts>
        {update.slot}
      </Spec>
    </>
  );
}

function There({ node }: { node: NodeRecord }) {
  const reveal = seen.use((now) => now.reveal);
  const busy = doing('core');
  const restarting = doing('panel');
  const dead = isDown(node);
  const beat = node.heartbeatAgeMillis;
  return (
    <>
      <Spec title={L('内核', 'Core')}>
        <Facts>
          <Fact name={L('状态', 'Status')} tone={dead || coreDown(node) ? 'bad' : undefined}>
            {dead
              ? L('未知', 'Unknown')
              : coreDown(node)
                ? L('未运行', 'Not running')
                : L('运行中', 'Running')}
          </Fact>
          <Fact name={L('版本', 'Version')}>{node.xrayVersion || '—'}</Fact>
          <Fact name={L('入站', 'Inbounds')}>
            <Word to="/network">{node.inboundCount ?? 0}</Word>
          </Fact>
        </Facts>
        {!dead && (
          <Acts>
            <Act
              onPress={() =>
                act(
                  'core',
                  () => restartNode(node.id, 'xray'),
                  L('正在重启 Xray', 'Restarting Xray'),
                )
              }
            >
              {busy ? L('重启中…', 'Restarting…') : L('重启 Xray', 'Restart Xray')}
            </Act>
          </Acts>
        )}
      </Spec>
      <Spec title={L('服务器', 'Server')}>
        <Facts>
          <Fact name={L('地址', 'Address')} wide>
            <Word onPress={() => seen.set({ reveal: !reveal })}>
              {reveal ? node.address : L('点击显示', 'Show')}
            </Word>
          </Fact>
          <Fact name={L('上次心跳', 'Last heartbeat')} tone={dead ? 'bad' : undefined}>
            {beat !== undefined && beat < 6e4
              ? L(
                  `${Math.max(1, Math.round(beat / 1000))}${NB}秒前`,
                  `${Math.max(1, Math.round(beat / 1000))}${NB}s ago`,
                )
              : ago((node.lastHeartbeat ?? 0) * 1000)}
          </Fact>
          <Fact name={L('面板', 'Panel')}>{node.panelVersion || '—'}</Fact>
        </Facts>
        <Acts>
          <Act to={`/servers/${node.id}`}>{L('连接设置', 'Connection settings')}</Act>
          {!dead && (
            <>
              <Act opens="fleetup">{L('更新面板', 'Update panel')}</Act>
              <Act
                onPress={() =>
                  act(
                    'panel',
                    () => restartNode(node.id, 'panel'),
                    L('正在重启面板', 'Restarting the panel'),
                  )
                }
              >
                {restarting ? L('重启中…', 'Restarting…') : L('重启面板', 'Restart panel')}
              </Act>
            </>
          )}
        </Acts>
        <UpdateServers of="fleetup" label={L('更新面板', 'Update panel')} nodes={[node]} />
      </Spec>
    </>
  );
}

const NODE_METRICS: MetricId[] = ['net', 'cpu', 'mem'];
function NodeChart({
  node,
  metric,
  range,
  more,
}: {
  node: NodeRecord;
  metric: MetricId;
  range: Range;
  more: ReactNode;
}) {
  const def: Metric = metricOf(metric);
  // A node reports every five seconds, so its live picture is five minutes wide.
  const step = range === 'live' ? 5 : RANGES[range].step;
  const past = useHistory(`/nodes/history/${node.id}`, def, step);
  const track = useMemo(
    () =>
      past.data
        ? gridOf(`${node.id}/${metric}/${range}`, past.data, step, {
            limit: def.limit === 100 ? 100 : undefined,
            live: range === 'live',
          })
        : null,
    [past.data, node.id, metric, range, step, def],
  );
  const now = { net: [node.netUp, node.netDown], cpu: [node.cpuPct], mem: [node.memPct] }[
    metric as 'net' | 'cpu' | 'mem'
  ];
  return (
    <Chart
      metric={def}
      track={track}
      now={now}
      range={range}
      onRange={(r) => seen.set({ range: r })}
      more={more}
    />
  );
}

export function Home() {
  const { status, fetched, fetchError, refresh } = useStatus();
  const { nodes } = useNodes();
  const here = useHere();
  const { server, metric: wanted, range } = seen.use((now) => now);
  const awake = nodes.filter((n) => n.enable !== false);
  const node = awake.find((n) => n.id === server);
  const metric = node && !NODE_METRICS.includes(wanted) ? 'net' : wanted;
  const { versioned, ...health } = useHealth(status, node, awake.filter(isDown));
  const cores = coresOf(status);
  const track = useTrack(metric, range, cores, !node);
  const dead = node && isDown(node);

  if (!fetched) return <main aria-busy="true" />;
  if (fetchError && !status.uptime) {
    return (
      <main>
        <Wrap>
          <Hero
            tone="bad"
            title={L('面板无响应', 'The panel isn’t responding')}
            body={
              <Lede>
                {L('可能正在重启，或网络已断开', 'It may be restarting, or the network is down')}
              </Lede>
            }
            acts={
              <Btn main onPress={() => void refresh()}>
                {L('重试', 'Try again')}
              </Btn>
            }
          />
        </Wrap>
      </main>
    );
  }
  const now: Record<MetricId, number[]> = {
    net: [status.netIO.up, status.netIO.down],
    cpu: [status.cpu.percent],
    mem: [status.mem.percent],
    disk: [status.disk.percent],
    swap: [status.swap.percent],
    conn: [status.tcpCount, status.udpCount],
    load: [status.loads[0] ?? 0],
    io: [status.diskIO.read, status.diskIO.write],
    pkt: [status.netIO.pktUp ?? 0, status.netIO.pktDown ?? 0],
    online: [],
  };
  const more =
    metric === 'net' ? undefined : (
      <Word onPress={() => seen.set({ metric: 'net' })}>{L('返回网速', 'Back to speed')}</Word>
    );
  const fleet = awake.length > 0 && (
    <div className="tabs fleet">
      <Tab label={here} on={!node} onPress={() => seen.set({ server: 0 })} />
      {awake.map((n) => (
        <Tab
          key={n.id}
          label={nodeName(n)}
          on={n.id === node?.id}
          tone={isDown(n) || coreDown(n) ? 'bad' : undefined}
          onPress={() => seen.set({ server: n.id })}
        />
      ))}
    </div>
  );
  return (
    <main>
      <Wrap>
        <Hero {...health} side={fleet} />
      </Wrap>
      {dead ? (
        <Wrap>
          <Void>{L('离线期间无新数据', 'No new data while offline')}</Void>
        </Wrap>
      ) : node ? (
        <>
          <NodeChart node={node} metric={metric} range={range} more={more} />
          <Wrap>
            <div className="vitals">
              <Vital
                id="cpu"
                value={metricOf('cpu').show(node.cpuPct ?? 0)}
                share={node.cpuPct ?? 0}
              />
              <Vital
                id="mem"
                value={metricOf('mem').show(node.memPct ?? 0)}
                share={node.memPct ?? 0}
              />
              <div className={cls('stat')}>
                <span className="k">{L('延迟', 'Latency')}</span>
                <b className="v num">
                  <Large of={[String(node.latencyMs ?? 0), 'ms']} />
                </b>
                <span className="g" />
                <span className="d num">
                  {L(`从${pre(here)}${here}${post(here)}测量`, `Measured from ${midway(here)}`)}
                </span>
              </div>
            </div>
          </Wrap>
        </>
      ) : (
        <>
          <Chart
            metric={metricOf(metric)}
            track={track}
            now={now[metric]}
            range={range}
            onRange={(r) => seen.set({ range: r })}
            more={more}
          />
          <Wrap>
            <Tiles status={status} />
          </Wrap>
        </>
      )}
      <Wrap className="specs">
        {node ? <There node={node} /> : <Here status={status} versioned={versioned} />}
      </Wrap>
    </main>
  );
}
