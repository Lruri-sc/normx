import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';

import { act } from '../../api';
import { useCoreSheet } from '../../data/core';
import { nameByTag, useEntries } from '../../data/entries';
import { exitKind, exitName, exitPath, netOf, isPaused, useOutside } from '../../data/exits';
import { nodeName, nodeNow, useHere, useNodes, useServers } from '../../data/nodes';
import { backup, restartPanel } from '../../data/panel';
import { personPath, usePeople, useStates } from '../../data/people';
import { entryName, protocolName } from '../../data/protocols';
import { ownRules, ruleName, targetOf } from '../../data/rules';
import { startCore } from '../../data/server';
import { CHANNEL_IDS, CHANNELS } from '../../data/settings';
import { gateOf, isShown, real, saidOf } from '../../ui/form';
import type { Row } from '../../ui/form';
import { L, lang, T } from '../../ui/lang';
import type { Pair } from '../../ui/lang';
import { HAPP, HAPP_LISTS, HAPP_TEXT, INCY } from '../prefs/apps';
import { useBoard } from '../prefs/around';
import type { Board } from '../prefs/around';
import { CHANNEL_ROWS } from '../prefs/channels';
import type { Group } from '../prefs/types';
import type { Found } from './find';

interface Was {
  rows: Record<string, Pair>;
  places: [to: string, place: Pair, names: Pair[]][];
}
/** The names of the interface this one replaces, fetched only when something is searched for. */
const useWas = () =>
  useQuery({
    queryKey: ['search', 'was'],
    queryFn: async () => (await import('../../data/was.json')).default as unknown as Was,
    staleTime: Infinity,
  }).data;

const PLACES: readonly [to: string, name: Pair, where: Pair, was: string[]][] = [
  ['/', ['概览', 'Home'], ['页面', 'Page'], ['首页', '仪表盘', 'Dashboard', 'Overview']],
  ['/users', ['用户', 'Users'], ['页面', 'Page'], ['客户端', '客户', 'Clients']],
  [
    '/network',
    ['网络', 'Network'],
    ['入站、规则、出站', 'Inbounds, rules, outbounds'],
    ['入站', '路由', '出站', 'Inbounds', 'Routing', 'Outbounds'],
  ],
  ['/settings', ['设置', 'Settings'], ['页面', 'Page'], ['面板设置', 'Panel settings']],
  ['/log', ['日志', 'Logs'], ['概览', 'Home'], ['访问日志', 'Access log']],
  ['/metrics', ['运行指标', 'Metrics'], ['概览', 'Home'], ['观测站', 'Observatory']],
  [
    '/network/feeds',
    ['出站订阅', 'Outbound subscriptions'],
    ['网络', 'Network'],
    ['出站订阅', 'Outbound subscriptions'],
  ],
  ['/network/dns', ['DNS', 'DNS'], ['网络', 'Network'], ['FakeDNS', 'Hosts']],
];

/** Things to do, offered before a word is typed. */
const deeds = (asked: boolean): Found[] => {
  const where = asked ? L('动作', 'Action') : '';
  const all: Found[] = [
    {
      title: L('添加用户', 'Add user'),
      where,
      to: '/users/new',
      also: '新建',
      was: ['客户端', '添加客户端', 'Client', 'Add client'],
    },
    {
      title: L('添加入站', 'Add inbound'),
      where,
      to: '/network/entries/new',
      also: '新建 添加',
      was: ['入站', '添加入站', 'Inbound', 'Add inbound'],
    },
    {
      title: L('添加规则', 'Add rule'),
      where,
      to: '/network/rules/new',
      also: '新建 添加',
      was: ['路由', '添加规则', 'Routing', 'Add rule'],
    },
    {
      title: L('添加出站', 'Add outbound'),
      where,
      to: '/network/exits/new',
      also: '新建 添加',
      was: ['出站', '添加出站', 'Outbound', 'Add outbound'],
    },
    { title: L('查看日志', 'View logs'), where, to: '/log', also: 'log' },
    {
      title: L('重启 Xray', 'Restart Xray'),
      where,
      run: () => void act('core', startCore, L('Xray 已重启', 'Xray restarted')),
      also: 'restart start core 内核 启动',
    },
    {
      title: L('下载备份', 'Download backup'),
      where,
      run: backup,
      also: 'backup export 导出 数据库 database',
    },
  ];
  if (!asked) return all;
  return [
    ...all,
    {
      title: L('停止 Xray', 'Stop Xray'),
      where,
      to: '/?at=stop',
      also: '内核 关闭 core stop shut down',
    },
    {
      title: L('切换 Xray 版本', 'Change Xray version'),
      where,
      to: '/?at=version',
      also: '内核 升级 更新 core version upgrade update',
    },
    {
      title: L('更新面板', 'Update panel'),
      where,
      to: '/settings/backup',
      also: '升级 版本 upgrade version',
    },
    {
      title: L('重启面板', 'Restart panel'),
      where,
      run: () => void act('panel', () => restartPanel()),
      also: 'restart',
    },
    {
      title: L('清理用户', 'Clean up users'),
      where,
      to: '/users?at=clean',
      also: '删除 过期 到期 用完 clean delete expired',
    },
    {
      title: L('导入入站、规则、出站', 'Import inbounds, rules, outbounds'),
      where,
      to: '/network?at=import',
      also: '粘贴 分享链接 import paste share link',
    },
    {
      title: L('导出入站、规则、出站', 'Export inbounds, rules, outbounds'),
      where,
      to: '/network?at=export',
      also: '全部链接 全部订阅 export links subscriptions',
    },
    {
      title: L('添加服务器', 'Add server'),
      where,
      to: '/servers/new',
      also: '添加 新建',
      was: ['节点', '添加节点', 'Node', 'Add node'],
    },
    {
      title: L('添加负载均衡', 'Add balancer'),
      where,
      to: '/network/exits/new/group',
      was: ['负载均衡', '均衡器', 'Balancer'],
    },
  ];
};

/** One place that settings live in: a category of the settings, or a page below one. */
interface Shelf {
  /** Its address, which takes `?at=` for one row. */
  to: string;
  path: string[];
  groups: Group[];
}
function shelvesOf({ all, around }: Board): Shelf[] {
  const top = L('设置', 'Settings');
  const [notify, sub] = ['notify', 'sub'].map((id) => all.find((c) => c.id === id)?.name);
  return [
    ...all.map((c) => ({
      to: `/settings/${c.id}`,
      path: [top, T(c.name)],
      groups: c.groups(around),
    })),
    ...CHANNEL_IDS.map((id) => ({
      to: `/settings/notify/${id}`,
      path: [top, notify ? T(notify) : '', T(CHANNELS[id].name)],
      groups: [...CHANNEL_ROWS[id]],
    })),
    {
      to: '/settings/sub/happ',
      path: [top, sub ? T(sub) : '', 'Happ'],
      groups: [...HAPP, { rows: [...HAPP_LISTS, ...HAPP_TEXT] }],
    },
    {
      to: '/settings/sub/incy',
      path: [top, sub ? T(sub) : '', 'Incy'],
      groups: INCY,
    },
  ];
}
function settingsIn(board: Board, was: Was | undefined): Found[] {
  const { sheet } = board.around;
  const shelves = shelvesOf(board);
  const placed = shelves.flatMap((shelf) =>
    shelf.groups.flatMap((g) => real(g.rows).map((row) => ({ row, g, shelf }))),
  );
  const byKey = new Map(placed.map((one) => [`${one.shelf.to} ${one.row[0]}`, one]));
  type Placed = (typeof placed)[number];
  /** A setting that is out of sight leads to the switch that keeps it there. */
  const reach = (one: Placed): Placed => {
    const gate = gateOf(sheet, one.g.when) ?? gateOf(sheet, one.row[6]);
    const next = gate && byKey.get(`${one.shelf.to} ${gate}`);
    return next && next !== one ? reach(next) : one;
  };
  const toOf = ({ row, shelf }: Placed): Pick<Found, 'to' | 'run'> => {
    const [key, kind, , , , go] = row as Row;
    if (kind !== 'go') return { to: `${shelf.to}?at=${encodeURIComponent(key)}` };
    return typeof go === 'function' ? { run: go as () => void } : { to: String(go) };
  };
  const chosen = new Set<string>();
  const pages = shelves.map(({ to, path }) => ({
    title: path.at(-1) ?? '',
    where: path.slice(0, -1).join(' · '),
    to,
  }));
  const rows = placed.flatMap((one) => {
    const { row, g, shelf } = one;
    // Two rows may write one setting; only the one in use is listed.
    const id = `${shelf.to} ${row[0]}`;
    if (chosen.has(id) || (!isShown(sheet, row[6]) && byKey.get(id) !== one)) return [];
    chosen.add(id);
    const shown = reach(one);
    const old = was?.rows[row[0]];
    return [
      {
        title: T(row[2]),
        where: [...shelf.path, g.name && T(g.name)].filter(Boolean).join(' · '),
        now: saidOf(sheet, shown.row),
        ...toOf(shown),
        id: row[0],
        also: [...row[2], ...(g.name ?? [])].join(' '),
        ...(old && { was: old }),
      },
    ];
  });
  return [...pages, ...rows];
}

/** Everything that can be found right now. Until something is typed, only things to do. */
export function usePool(asked: boolean): readonly Found[] {
  const was = useWas();
  const board = useBoard('');
  const core = useCoreSheet();
  const outside = useOutside();
  const here = useHere();
  const servers = useServers();
  const { nodes } = useNodes();
  const { data: people = [] } = usePeople();
  const { data: entries = [] } = useEntries();
  const stateOf = useStates();
  const speaks = lang();
  const old = useMemo<Found[]>(
    () =>
      (was?.places ?? []).flatMap(([to, place, names]) =>
        names.map((name) => ({
          title: speaks === 'zh' ? place[0] : place[1],
          where: speaks === 'zh' ? `原名：${name[0]}` : `Formerly ${name[1]}`,
          to,
          was: name,
          old: true,
        })),
      ),
    [was, speaks],
  );
  if (!asked) return deeds(false);
  const xray = core?.now.xray;
  const net = xray && netOf(xray, outside);
  const serverOf = (id?: number | null) => servers.find((s) => s.id === (id ?? 0))?.name ?? '';
  return [
    ...deeds(true),
    { title: here, where: L('服务器', 'Server'), to: '/', also: '本机 this server' },
    ...nodes.map((n) => ({
      title: nodeName(n),
      where: L('服务器', 'Server'),
      now: nodeNow(n)[0],
      to: `/servers/${n.id}`,
      also: `${n.address} ${n.remark ?? ''} node 节点`,
    })),
    ...people.map((p) => ({
      title: p.email,
      where: L('用户', 'User'),
      now: stateOf(p).text,
      to: personPath(p),
      also: `${p.comment ?? ''} ${p.subId ?? ''} client 客户端`,
    })),
    ...entries.map((e) => ({
      title: entryName(e),
      where: `${L('入站', 'Inbound')} · ${protocolName(e.protocol)}`,
      now: [servers.length > 1 && serverOf(e.nodeId), e.port].filter(Boolean).join(' '),
      to: `/network/entries/${e.id}`,
      also: `${e.port} ${e.tag} inbound 入站`,
    })),
    ...(xray && net
      ? ownRules(xray).map(({ i, rule }) => {
          const x = net.byTag(targetOf(rule));
          return {
            title: ruleName(rule, (tag) => nameByTag(entries, tag)),
            where: L('规则', 'Rule'),
            now: `→ ${x ? exitName(x) : targetOf(rule)}`,
            to: `/network/rules/${i}`,
            also: `${JSON.stringify(rule)} routing 路由`,
          };
        })
      : []),
    ...(net?.exits ?? [])
      .filter((x) => x.from !== 'back')
      .map((x) => ({
        title: exitName(x),
        where: L('出站', 'Outbound'),
        now: isPaused(x) ? L('已停用', 'Disabled') : exitKind(x),
        to: exitPath(x),
        also: `${x.tag} outbound 出站`,
      })),
    ...PLACES.map(([to, name, where, once]) => ({
      title: T(name),
      where: T(where),
      to,
      also: name.join(' '),
      was: once,
    })),
    ...(board ? settingsIn(board, was) : []),
    ...old,
  ];
}
