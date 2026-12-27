import { useNavigate, useParams } from 'react-router';

import { act } from '../../api';
import { useCore, useCoreSheet, usePress, useProbes } from '../../data/core';
import type { CoreDoc } from '../../data/core';
import { useEntries } from '../../data/entries';
import { canJoin, lastResort, observerOf, toggled, useGroupSheet } from '../../data/exit/group';
import type { GroupDoc } from '../../data/exit/group';
import { usesOf } from '../../data/exit/load';
import { movedTo } from '../../data/exit/save';
import {
  exitKind,
  exitName,
  exitPath,
  groupsIn,
  HOW,
  isPaused,
  membersOf,
  netOf,
  useOutside,
  useTests,
} from '../../data/exits';
import type { Exit, Group, Net } from '../../data/exits';
import { leaderOf, pinGroup, useGroupsNow } from '../../data/groups';
import type { GroupNow } from '../../data/groups';
import { entryName } from '../../data/protocols';
import { dropExits } from '../../data/reshape';
import { Slot, term } from '../../ui/choose';
import type { Choice, Term } from '../../ui/choose';
import { Form } from '../../ui/form';
import type { Option, Rows } from '../../ui/form';
import { comma, count, L, list, named, NB, pre, zh } from '../../ui/lang';
import { Act, Acts, Does, Lede, Note, Spec, Word } from '../../ui/parts';
import { forget, isChanged } from '../../ui/sheet';
import type { Sheet } from '../../ui/sheet';
import { Detail, Renamed } from '../../ui/shell';
import { view } from '../../ui/view';

export const HOW_TERMS = Object.entries(HOW).map(([how, name]): Term<string> => [how, name]);

/** Which exits it chooses from, by name, or by how a name begins. */
export function MemberSlot({
  net,
  selector,
  pick,
}: {
  net: Net;
  selector: string[];
  pick: (next: string[]) => void;
}) {
  const all = net.exits.filter(canJoin);
  const on = (x: Exit) => selector.some((start) => x.tag.startsWith(start));
  const choices = (): Choice[] => [
    ...(all.length > 12 ? [{ filter: L('搜索出站', 'Search outbounds') }] : []),
    ...all.map((x) => ({
      label: exitName(x),
      find: `${exitName(x)} ${x.tag} ${exitKind(x)}`,
      on: on(x),
      keep: true,
      run: () => pick(toggled(net, selector, x.tag)),
    })),
    {
      input: 'text',
      hint: L('名称前缀，如 sub1-', 'Name prefix, such as sub1-'),
      run: (text) => {
        if (!selector.includes(text)) pick([...selector, text]);
        return undefined;
      },
    },
    {
      note: L(
        '按前缀匹配时，后续新增的同前缀出站会自动加入',
        'With a prefix, matching outbounds added later are included automatically',
      ),
    },
  ];
  return <Slot of="members" label={L('选择出站', 'Outbounds')} choices={choices} />;
}
/** “Tokyo and Osaka”, or how many of them once the names no longer fit on a line. */
export function memberWord(net: Net, selector: string[]) {
  const names = membersOf(net, { tag: '', selector } as Group).map(exitName);
  const short = named(names, () => '');
  const word = !selector.length
    ? L('未选择', 'none selected')
    : !names.length
      ? L('无匹配项', 'none matching')
      : short || L(`${names.length}${NB}个`, count(names.length, 'outbound'));
  return (
    <>
      {(zh() || short || !names.length) && L('出站 ', 'outbounds ')}
      <Word opens="members" dim={!selector.length}>
        {word}
      </Word>
    </>
  );
}

type State = { text: string; bad?: boolean };
function useMemberState(): (x: Exit) => State {
  const probes = useProbes();
  const testOf = useTests();
  return (x) => {
    if (isPaused(x)) return { text: L('已停用', 'Disabled') };
    const probe = probes.find((p) => p.tag === x.tag);
    if (probe && probe.lastTryTime > 0) {
      return probe.alive
        ? { text: L(`${probe.delay}${NB}ms`, `${probe.delay}${NB}ms`) }
        : { text: L('不可用', 'Unavailable'), bad: true };
    }
    const { result, busy } = testOf(x.raw) ?? {};
    if (busy) return { text: L('测试中…', 'Testing…') };
    if (!result) return { text: '' };
    return result.success
      ? { text: L(`${result.delay}${NB}ms`, `${result.delay}${NB}ms`) }
      : { text: L('不可用', 'Unavailable'), bad: true };
  };
}

/** How the choice is made, for the steadiest kind and for what happens when nothing answers. */
const STEADY: Rows = [
  [
    'g.expected',
    'num',
    ['最优出站数量', 'Outbounds to select'],
    '',
    null,
    ['仅最优的 1 个', 'Best one only'],
  ],
  ['g.maxRTT', 'num.ms', ['最大延迟', 'Max latency'], '', null, ['不限', 'No limit']],
  [
    'g.tolerance',
    'num.pct',
    ['允许的失败率', 'Allowed failure rate'],
    '',
    null,
    ['不允许', 'None'],
  ],
  [
    'g.baselines',
    'text',
    ['延迟分级', 'Latency tiers'],
    '',
    ['同一级内的出站视为延迟相同', 'Outbounds in the same tier are treated as equal'],
    ['100ms, 300ms', '100ms, 300ms'],
  ],
  [
    'g.costs',
    'long',
    ['出站权重', 'Outbound weights'],
    '',
    [
      '每行一个，名称后填写权重，数值越小优先级越高。以 regexp: 开头则按正则匹配。',
      'One per line: name, then weight. Lower values are preferred. Start with regexp: to match by pattern.',
    ],
    ['tokyo 0.5\nregexp:^us- 2', 'tokyo 0.5\nregexp:^us- 2'],
  ],
];
const WATCH: Rows = [
  [
    'watch.url',
    'text',
    ['测试 URL', 'Test URL'],
    '',
    ['建议使用返回 204 的地址', 'An address that returns 204 is recommended'],
  ],
  ['watch.every', 'num.sec', ['测试间隔', 'Test interval'], 60],
];
const PLAIN_WATCH: Rows = [['watch.atOnce', 'sw', ['并发测试', 'Test concurrently'], true]];
const BURST_WATCH: Rows = [
  ['watch.sampling', 'num.times', ['采样次数', 'Samples'], 2],
  ['watch.timeout', 'num.sec', ['测试超时', 'Test timeout'], 5],
  [
    'watch.connectivity',
    'text',
    ['网络连通性检查', 'Connectivity check'],
    '',
    [
      '该地址不可用时，不计为出站失败',
      'When this address fails, outbounds aren’t counted as failed',
    ],
    ['未设置', 'Not set'],
  ],
  [
    'watch.method',
    'pick',
    ['请求方法', 'Request method'],
    'HEAD',
    null,
    [
      ['HEAD', ['HEAD', 'HEAD']],
      ['GET', ['GET', 'GET']],
    ],
  ],
];

/** Everything about how it chooses, on its own page and while a new one is being made. */
export function HowRows({ sheet, net, core }: { sheet: Sheet<GroupDoc>; net: Net; core: CoreDoc }) {
  const { g } = sheet.now;
  const kind = observerOf(core.xray, g);
  const others = groupsIn(core.xray).filter((o) => o.tag !== g.tag).length > 0;
  const back = lastResort(net, core.xray, net.outside);
  const spares = net.exits
    .filter((x) => x.tag && x.tag !== g.tag && x.from !== 'back')
    .map((x): Option => [x.tag, [exitName(x), exitName(x)]]);
  const isGroup = net.byTag(g.fallback)?.from === 'group';
  if (g.fallback && !spares.some(([tag]) => tag === g.fallback)) {
    spares.push([g.fallback, [`${g.fallback}（已删除）`, `${g.fallback} (deleted)`]]);
  }
  const own = sheet as unknown as Sheet;
  return (
    <>
      <Spec title={L('负载均衡策略', 'Strategy')}>
        {g.how === 'leastLoad' && <Form sheet={own} rows={STEADY} />}
        <Form
          sheet={own}
          rows={[
            [
              'g.fallback',
              'pick',
              ['备用出站', 'Fallback outbound'],
              '',
              isGroup
                ? [
                    '经内部回环转发，延迟略有增加',
                    'Goes through an internal loopback, which adds a little latency',
                  ]
                : null,
              [
                [
                  '',
                  back
                    ? [`默认出站（${back}）`, `Default outbound (${back})`]
                    : ['默认出站', 'Default outbound'],
                ],
                ...spares,
              ],
            ],
          ]}
        />
      </Spec>
      <Spec title={L('健康检查', 'Health check')}>
        {kind === 'none' ? (
          <Note>{L('当前策略不使用健康检查', 'This strategy doesn’t use health checks')}</Note>
        ) : (
          <>
            <Form
              sheet={own}
              rows={[...WATCH, ...(kind === 'burst' ? BURST_WATCH : PLAIN_WATCH)]}
            />
            {others && <Note>{L('所有负载均衡共用此设置', 'Shared by all balancers')}</Note>}
          </>
        )}
      </Spec>
    </>
  );
}

function status(
  net: Net,
  id: string,
  now: GroupNow | undefined,
  dead: boolean,
  how: string,
): { text: string; bad?: boolean } {
  if (isChanged(`group:${id}`)) {
    return { text: L('应用后生效', 'Takes effect once applied') };
  }
  if (dead) return { text: L('全部出站不可用', 'All outbounds are unavailable'), bad: true };
  const leader = leaderOf(now);
  const x = leader ? net.byTag(leader) : undefined;
  const name = x ? exitName(x) : leader;
  if (now?.override) {
    return {
      text: L(`已固定使用${pre(name)}${name}`, `Pinned to ${name}`),
    };
  }
  if (name) return { text: L(`当前出站${pre(name)}${name}`, `Current outbound: ${name}`) };
  if (['random', 'roundRobin'].includes(how)) {
    return { text: L('每个连接单独选择', 'Chosen per connection') };
  }
  return { text: L('测试中，请稍候', 'Testing. This may take a moment.') };
}

function One({ x, net, core }: { x: Exit; net: Net; core: Sheet<CoreDoc> }) {
  const navigate = useNavigate();
  const press = usePress();
  const { data: entries = [] } = useEntries();
  const { data: saved } = useCore();
  const sheet = useGroupSheet(x.tag);
  const now = useGroupsNow()[x.tag];
  const stateOf = useMemberState();
  const busy = view.use((v) => v.busy === 'group');
  if (!sheet || !saved) return <main aria-busy="true" />;
  const { g } = sheet.now;
  const members = membersOf(net, { tag: '', selector: g.selector } as Group);
  const dead = members.length > 0 && members.every((m) => stateOf(m).bad);
  const { word, slot } = term('how', L('负载均衡策略', 'Strategy'), g.how, HOW_TERMS, (how) =>
    sheet.put('g.how', how),
  );
  const { text, bad } = status(net, x.tag, now, dead, g.how);
  const entryOf = (tag: string) => {
    const e = entries.find((one) => one.tag === tag);
    return e ? entryName(e) : tag;
  };
  const uses = usesOf(core.now.xray, net, x.tag, entryOf);
  const pin = (target: string) => {
    const to = target ? net.byTag(target) : undefined;
    const name = to ? exitName(to) : target;
    return act(
      'group',
      () => pinGroup(x.tag, target),
      target
        ? L(`已固定使用${pre(name)}${name}`, `Pinned to ${name}`)
        : L('已恢复自动选择', 'Automatic selection restored'),
    );
  };
  const drop = async () => {
    const ok = await press(
      'group',
      (doc) => dropExits(doc, [x], net.outside),
      L(`已删除${pre(x.tag)}${x.tag}`, `Deleted ${x.tag}`),
    );
    if (!ok) return;
    forget(`group:${x.tag}`);
    void navigate('/network', { replace: true });
  };
  return (
    <Detail
      up="/network"
      title={g.tag || x.tag}
      body={
        <>
          <Lede>
            {L('策略 ', 'Strategy ')}
            {word}
            {comma()}
            {memberWord(net, g.selector)}
            <br />
            <span className={bad ? 'bad' : undefined}>{text}</span>
          </Lede>
          <MemberSlot
            net={net}
            selector={g.selector}
            pick={(next) => sheet.put('g.selector', next)}
          />
          {slot}
        </>
      }
    >
      <Spec title={L('成员出站', 'Outbounds')}>
        {members.map((m) => {
          const state = stateOf(m);
          const pinned = now?.override === m.tag;
          return (
            <Does
              key={m.id}
              name={<Act to={exitPath(m)}>{exitName(m)}</Act>}
              note={state.bad ? <span className="bad">{state.text}</span> : state.text}
            >
              {now?.running && (
                <Act off={busy} onPress={() => void pin(pinned ? '' : m.tag)}>
                  {pinned ? L('取消固定', 'Unpin') : L('固定', 'Pin')}
                </Act>
              )}
            </Does>
          );
        })}
        {!members.length && (
          <Note bad>
            {g.selector.length
              ? L(
                  `没有匹配前缀 ${g.selector.join('、')} 的出站`,
                  `No outbound matches the prefix ${g.selector.join(', ')}`,
                )
              : L('未选择出站', 'No outbounds selected')}
          </Note>
        )}
        {sheet.problem('g.selector') && <Note bad>{sheet.problem('g.selector')}</Note>}
        {now?.override && (
          <Note>
            {L('重启 Xray 后恢复自动选择', 'Automatic selection resumes after Xray restarts')}
          </Note>
        )}
      </Spec>
      <HowRows sheet={sheet} net={net} core={core.now} />
      <Spec title={L('其他', 'More')}>
        <Form
          sheet={sheet as never}
          rows={[
            [
              'g.tag',
              'text',
              ['名称', 'Name'],
              '',
              ['规则通过名称引用该负载均衡', 'Rules refer to the balancer by its name'],
              ['必填', 'Required'],
            ],
          ]}
        />
        <Does
          name={L('引用', 'Used by')}
          note={
            [...uses.rules, ...uses.groups].length
              ? list([...uses.rules, ...uses.groups].map((n) => L(`“${n}”`, `“${n}”`)))
              : L('未被使用', 'Not in use')
          }
        />
      </Spec>
      <Acts foot>
        <Act tone="bad" onPress={() => void drop()}>
          {L('删除', 'Delete')}
        </Act>
      </Acts>
    </Detail>
  );
}

export function GroupPage() {
  const { tag = '' } = useParams();
  const core = useCoreSheet();
  const outside = useOutside();
  if (!core) return <main aria-busy="true" />;
  const net = netOf(core.now.xray, outside);
  const find = (one?: string) => net.exits.find((e) => e.from === 'group' && e.tag === one);
  const x = find(tag) ?? find(movedTo(tag));
  if (x) {
    return (
      <>
        {x.tag !== tag && <Renamed to={exitPath(x)} />}
        <One key={x.id} x={x} net={net} core={core} />
      </>
    );
  }
  return (
    <Detail
      up="/network"
      title={L('负载均衡不存在', 'Balancer not found')}
      body={<Lede>{L('可能已被删除或重命名', 'It may have been deleted or renamed')}</Lede>}
    />
  );
}
