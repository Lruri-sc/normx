import { Fragment } from 'react';
import type { ReactNode } from 'react';
import { Link, ToggleButton } from 'react-aria-components';

import { useMasterRouting } from '@/api/queries/useMasterRouting';
import { keys } from '@/api/queryKeys';
import { queryClient } from '@/queryClient';

import { act, post } from '../api';
import { useCoreSheet } from '../data/core';
import type { CoreDoc } from '../data/core';
import { fetchingOf } from '../data/geo';
import { dnsWord } from '../data/dns';
import { nameByTag, useEntries } from '../data/entries';
import type { Entry } from '../data/entries';
import { zeroEntries } from '../data/entry/act';
import { kindOf, parsedJson } from '../data/entry/model';
import {
  exitKind,
  exitName,
  exitPath,
  isPaused,
  isTestable,
  membersOf,
  netOf,
  testExits,
  testing,
  useExitTraffic,
  useOutside,
  useTests,
  zeroExits,
} from '../data/exits';
import type { Exit, Group, Net } from '../data/exits';
import { useFeeds } from '../data/feeds';
import { leaderOf, useGroupsNow } from '../data/groups';
import { coreDown, isDown, nodeName, useHere, useNodes, useServers } from '../data/nodes';
import { entryName } from '../data/protocols';
import { outOfReach, useReach } from '../data/reach';
import { ownRules, ruleName, targetOf, twinOf } from '../data/rules';
import type { Numbered } from '../data/rules';
import { useStatus } from '../data/server';
import { useStanding } from '../data/standing';
import type { Standing } from '../data/standing';
import { Slot } from '../ui/choose';
import { amount } from '../ui/format';
import { count, L, list, NB, post as after, pre, T } from '../ui/lang';
import type { Pair } from '../ui/lang';
import { Act, Acts, cls, ICON, Lede, Line, Note, Spec } from '../ui/parts';
import { same } from '../ui/path';
import type { Sheet } from '../ui/sheet';
import { Grows, Hero, Wrap } from '../ui/shell';
import { view } from '../ui/view';
import { Purposes } from './entry/new';
import { useAsk } from './network/ask';
import { Batch, isFixed } from './network/batch';
import { Export, Import } from './network/exchange';
import { asking, flip, picking, stopPicking } from './network/seen';
import { Wires } from './network/wires';
import type { Plan } from './network/wires';
import { LastWords, StartCore } from './stopped';

const CLOSED: Record<Exclude<Standing, ''>, Pair> = {
  off: ['已停用', 'Disabled'],
  spent: ['流量已用尽', 'Data used up'],
  ended: ['已到期', 'Expired'],
  lost: ['服务器离线', 'Server offline'],
  halted: ['Xray 已停止', 'Xray stopped'],
};

/** An entrance, a rule or an exit: a way to its page, or something to tick. */
function Nd({
  n,
  to,
  kind,
  out,
  hot,
  fixed,
  name,
  children,
}: {
  n: string;
  to: string;
  kind?: string;
  /** Not in use at the moment. */
  out?: boolean;
  hot?: boolean;
  /** Cannot be ticked. */
  fixed?: boolean;
  name: string;
  children?: ReactNode;
}) {
  const ticking = picking.use((now) => now.on);
  const on = picking.use((now) => now.keys.has(n));
  const look = cls('nd', kind, out && 'out', hot && 'hot');
  return (
    <li>
      {ticking ? (
        <ToggleButton
          className={look}
          isSelected={on}
          isDisabled={fixed}
          onChange={() => flip(n)}
          data-n={n}
        >
          {!fixed && <span className="tick">{ICON.check}</span>}
          <b>{name}</b>
          {children}
        </ToggleButton>
      ) : (
        <Link className={look} href={to} routerOptions={{ viewTransition: true }} data-n={n}>
          <Grows to={to}>{name}</Grows>
          {children}
        </Link>
      )}
    </li>
  );
}
const Small = ({ bad, children }: { bad?: boolean; children: ReactNode }) => (
  <small className={cls('num', bad && 'bad')}>{children}</small>
);

function Column({
  title,
  add,
  to,
  children,
}: {
  title: string;
  add: string;
  to: string;
  children: ReactNode;
}) {
  const ticking = picking.use((now) => now.on);
  return (
    <section className="col">
      <header>
        <h2>{title}</h2>
        {!ticking && (
          <Link className="icon" href={to} aria-label={add}>
            {ICON.plus}
          </Link>
        )}
      </header>
      <ul>{children}</ul>
    </section>
  );
}

/** Exits stand next to the first rule that uses them, so that lines cross as little as possible. */
function inOrder(net: Net, rules: Numbered[]): { shown: Exit[]; more: number } {
  const rank = new Map<string, number>();
  const note = (x: Exit | undefined, at: number) => {
    if (x && !rank.has(x.id)) rank.set(x.id, at);
  };
  rules.forEach(({ rule }, i) => note(net.byTag(targetOf(rule)), i));
  note(net.rest, rules.length);
  for (const x of net.exits.filter((e) => e.from === 'group' && rank.has(e.id))) {
    for (const m of membersOf(net, x.raw as Group)) {
      if (m.from !== 'feed') note(m, (rank.get(x.id) as number) + 0.5);
    }
  }
  const used = net.exits.filter((x) => rank.has(x.id));
  const spare = net.exits.filter((x) => !rank.has(x.id));
  return {
    shown: [
      ...used.sort((a, b) => (rank.get(a.id) as number) - (rank.get(b.id) as number)),
      ...spare.filter((x) => x.from !== 'feed'),
    ],
    more: spare.filter((x) => x.from === 'feed').length,
  };
}

/** Rules another panel put here. They come first, and only that panel can change them. */
function FromAbove({ entryOf, net }: { entryOf: (tag: string) => string; net: Net }) {
  const { data = [] } = useMasterRouting();
  const some = data.filter((m) => m.rules.length);
  if (!some.length) return null;
  const remove = (masterGuid: string) =>
    act(
      'above',
      async () => {
        await post('/xray/masterRouting/remove', { masterGuid });
        await queryClient.invalidateQueries({ queryKey: keys.xray.masterRouting() });
      },
      L('已移除', 'Removed'),
    );
  return (
    <Spec title={L('上级面板下发的规则', 'Rules from the parent panel')}>
      <Note>
        {L(
          '优先于本机规则，只能在上级面板修改',
          'These run before local rules and can only be changed on the parent panel',
        )}
      </Note>
      {some.map(({ masterGuid, rules }) => (
        <Fragment key={masterGuid}>
          {rules.map((rule, i) => {
            const to = targetOf(rule);
            const x = net.byTag(to);
            return (
              <Line key={i} name={ruleName(rule, entryOf)} value={`→ ${x ? exitName(x) : to}`} />
            );
          })}
          <Acts>
            <Act tone="bad" onPress={() => void remove(masterGuid)}>
              {L('移除这些规则', 'Remove these rules')}
            </Act>
          </Acts>
        </Fragment>
      ))}
    </Spec>
  );
}

function More({ sheet, net, entries }: { sheet: Sheet<CoreDoc>; net: Net; entries: Entry[] }) {
  const { data: feeds = [] } = useFeeds();
  const servers = useServers();
  const ticking = picking.use((now) => now.on);
  const busy = view.use((now) => now.busy === 'test');
  const some = net.exits.filter((x) => isTestable(x) && net.runs(x));
  const testAll = () =>
    act(
      'test',
      () =>
        testExits(
          sheet.now.xray,
          net.outside,
          some.map((x) => x.raw),
          testing.get().way,
        ),
      (results) => {
        const bad = results.filter((r) => !r?.success).length;
        return bad
          ? L(`${bad}${NB}个出站不可用`, `${count(bad, 'outbound')} unavailable`)
          : L(`${results.length}${NB}个出站均可用`, `All ${results.length} outbounds available`);
      },
    );
  return (
    <Spec title={L('其他', 'More')}>
      <Line name="DNS" value={dnsWord(sheet.now.xray)} to="/network/dns" />
      <Line
        name={L('Geo 数据', 'Geo data')}
        value={
          fetchingOf(sheet.now.xray).cron
            ? L('自动更新', 'Automatic updates')
            : L('手动更新', 'Manual updates')
        }
        to="/network/geo"
      />
      <Line
        name={L('出站订阅', 'Outbound subscriptions')}
        value={
          feeds.length ? L(`${feeds.length}${NB}个`, String(feeds.length)) : L('未添加', 'None')
        }
        to="/network/feeds"
      />
      <Line
        name={L('服务器', 'Servers')}
        value={list(servers.map((s) => s.name))}
        to="/settings/servers"
      />
      <Line name={L('完整配置', 'Full configuration')} value="JSON" to="/network/config" />
      <Acts>
        {(some.length > 0 || entries.length > 0) && (
          <span className="does">
            {some.length > 0 && (
              <Act onPress={() => void testAll()}>
                {busy ? L('测试中…', 'Testing…') : L('测试全部出站', 'Test all outbounds')}
              </Act>
            )}
            {entries.length > 0 && (
              <Act
                onPress={() =>
                  ticking ? stopPicking() : picking.set({ on: true, keys: new Set(), sure: false })
                }
              >
                {ticking ? L('完成', 'Done') : L('批量编辑', 'Bulk edit')}
              </Act>
            )}
          </span>
        )}
        <span className="does">
          <Act opens="import">{L('导入', 'Import')}</Act>
          <Act opens="export">{L('导出', 'Export')}</Act>
          <Act opens="zero">{L('重置流量', 'Reset traffic')}</Act>
        </span>
      </Acts>
      <Import />
      <Export doc={sheet.now} />
      <Slot
        of="zero"
        label={L('重置流量', 'Reset traffic')}
        choices={[
          { note: L('此操作无法撤销', 'This can’t be undone') },
          {
            label: L('全部入站流量', 'All inbound traffic'),
            tone: 'bad',
            run: () =>
              void act('zero', zeroEntries, L('已重置全部入站流量', 'Inbound traffic reset')),
          },
          {
            label: L('全部出站流量', 'All outbound traffic'),
            tone: 'bad',
            run: () =>
              void act(
                'zero',
                () => zeroExits(),
                L('已重置全部出站流量', 'Outbound traffic reset'),
              ),
          },
        ]}
      />
    </Spec>
  );
}

function Whole({ sheet, entries }: { sheet: Sheet<CoreDoc>; entries: Entry[] }) {
  const { status, fetched } = useStatus();
  const { nodes } = useNodes();
  const here = useHere();
  const servers = useServers();
  const standing = useStanding();
  const groups = useGroupsNow();
  const traffic = useExitTraffic();
  const testOf = useTests();
  const ticking = picking.use((now) => now.on);
  const doc = sheet.now;
  const net = netOf(doc.xray, useOutside());
  const rules = ownRules(doc.xray);
  const stopped = fetched && Boolean(status.uptime) && status.xray.state !== 'running';
  const ask = useAsk(sheet, net, entries, !stopped);

  const entryOf = (tag: string) => nameByTag(entries, tag);
  const follows = (e: Entry) => !e.nodeId || doc.shared.nodeIds.includes(e.nodeId);
  const { shown, more } = inOrder(net, rules);
  const members = (x: Exit) => membersOf(net, x.raw as Group);
  const { isDead, leads, dead } = useReach(net, rules);

  const { hit } = ask;
  const caught = hit?.rule && rules.find((r) => same(r.rule, hit.rule));
  const hotKey = hit?.rest ? 'r:rest' : caught && `r:${caught.i}`;
  const hot = [
    ...entries
      .filter((e) => hit && follows(e) && !standing(e).why && hit.through(e))
      .map((e) => `e:${e.id}`),
    ...(hotKey ? [hotKey] : []),
    ...(hit?.exit ? [`x:${hit.exit.id}`] : []),
  ];
  const lit = (key: string) => hot.includes(key);

  const plan: Plan = {
    rules: [...rules.map((r) => `r:${r.i}`), 'r:rest'],
    ins: entries
      .filter((e) => follows(e) && !['off', 'spent', 'ended'].includes(standing(e).why))
      .map((e) => ({ key: `e:${e.id}`, cut: ['lost', 'halted'].includes(standing(e).why) })),
    outs: [
      ...rules.flatMap((r) => {
        const x = leads(r);
        return x ? [{ key: `r:${r.i}`, to: `x:${x.id}`, cut: isDead(x) }] : [];
      }),
      ...(net.rest ? [{ key: 'r:rest', to: `x:${net.rest.id}`, cut: isDead(net.rest) }] : []),
    ],
    hot,
  };

  const lost = nodes.filter(isDown).map(nodeName);
  const halted = nodes.filter((n) => n.enable !== false && coreDown(n)).map(nodeName);
  const names = (all: string[]) => `${list(all)}${after(all.at(-1) as string)}`;
  const title = stopped
    ? L('Xray 已停止', 'Xray is stopped')
    : lost.length
      ? L(`${names(lost)}离线`, `${list(lost)} ${lost.length > 1 ? 'are' : 'is'} offline`)
      : halted.length
        ? L(`${names(halted)}的 Xray 已停止`, `Xray is stopped on ${list(halted)}`)
        : dead.length
          ? outOfReach(dead)
          : L('运行正常', 'Running normally');
  const lone = entries.some((e) => e.nodeId && follows(e));

  const exitSmall = (x: Exit) => {
    if (isPaused(x)) return <Small>{L('已停用', 'Disabled')}</Small>;
    if (!net.runs(x)) {
      return <Small>{L('前置出站已停用', 'Chained outbound disabled')}</Small>;
    }
    const { busy, result } = testOf(x.raw) ?? {};
    if (busy) return <Small>{L('测试中…', 'Testing…')}</Small>;
    if (isDead(x)) return <Small bad>{L('不可用', 'Unavailable')}</Small>;
    if (result) return <Small>{`${result.delay}${NB}ms`}</Small>;
    const total = traffic(x.tag);
    if (x.from !== 'group') {
      return <Small>{[exitKind(x), total && amount(total)].filter(Boolean).join(' · ')}</Small>;
    }
    const leader = leaderOf(groups[x.tag]);
    const one = net.byTag(leader);
    const name = one ? exitName(one) : leader;
    const n = members(x).length;
    return (
      <Small>
        {name ? L(`当前：${name}`, `Current: ${name}`) : L(`${n}${NB}个出站`, count(n, 'outbound'))}
      </Small>
    );
  };

  return (
    <main>
      <Wrap>
        <Hero
          tone={stopped || lost.length || halted.length || dead.length ? 'bad' : ''}
          title={title}
          body={
            stopped ? (
              <>
                <Lede>{L('所有连接已断开', 'All connections are closed')}</Lede>
                <LastWords error={status.xray.errorMsg} />
              </>
            ) : (
              <>
                <Lede>
                  {L('路由测试 ', 'Route test ')}
                  <Asked />
                  <span aria-live="polite">{ask.said}</span>
                </Lede>
                {ask.form}
                {ask.note && <Note>{ask.note}</Note>}
              </>
            )
          }
          acts={stopped && <StartCore>{L('启动 Xray', 'Start Xray')}</StartCore>}
        />
        <div className={cls('flow', Boolean(hit) && 'tested', ticking && 'picks1')}>
          <Wires plan={plan} />
          <Column
            title={L('入站', 'Inbounds')}
            add={L('添加入站', 'Add inbound')}
            to="/network/entries/new"
          >
            {entries.map((e) => {
              const { why } = standing(e);
              const at = servers.find((s) => s.id === e.nodeId)?.name ?? '';
              const total = e.up + e.down;
              const state = why
                ? T(CLOSED[why])
                : [servers.length > 1 && (at || here), total > 0 && amount(total)]
                    .filter(Boolean)
                    .join(' · ');
              return (
                <Nd
                  key={e.id}
                  n={`e:${e.id}`}
                  to={`/network/entries/${e.id}`}
                  name={entryName(e)}
                  out={['off', 'spent', 'ended'].includes(why)}
                  hot={lit(`e:${e.id}`)}
                >
                  <small>{kindOf(e.protocol, parsedJson(e.streamSettings))}</small>
                  {state && <Small bad={Boolean(why) && why !== 'off'}>{state}</Small>}
                  {!follows(e) && (
                    <small>
                      {L(`使用${pre(at)}${at}${after(at)}自身的路由`, `Uses ${at}’s own routing`)}
                    </small>
                  )}
                </Nd>
              );
            })}
          </Column>
          <Column
            title={L('路由', 'Routing')}
            add={L('添加规则', 'Add rule')}
            to="/network/rules/new"
          >
            {rules.map((r) => {
              const tag = targetOf(r.rule);
              const x = net.byTag(tag);
              const off = r.rule.enabled === false;
              return (
                <Nd
                  key={r.i}
                  n={`r:${r.i}`}
                  to={`/network/rules/${r.i}`}
                  kind="rule"
                  name={ruleName(r.rule, entryOf)}
                  out={!leads(r)}
                  hot={lit(`r:${r.i}`)}
                >
                  {lone && twinOf(doc, r.rule) < 0 && (
                    <small>{L(`仅${pre(here)}${here}`, `${here} only`)}</small>
                  )}
                  {off && <small>{L('已停用', 'Disabled')}</small>}
                  {!off && !x && <Small bad>{L('出站不存在', 'Outbound not found')}</Small>}
                  <span className="to">→ {x ? exitName(x) : tag}</span>
                </Nd>
              );
            })}
            <Nd
              n="r:rest"
              to="/network/rules/rest"
              kind="rule"
              name={L('默认', 'Default')}
              fixed
              hot={lit('r:rest')}
            >
              <span className="to">
                → {net.rest ? exitName(net.rest) : L('无出站', 'No outbound')}
              </span>
            </Nd>
          </Column>
          <Column
            title={L('出站', 'Outbounds')}
            add={L('添加出站', 'Add outbound')}
            to="/network/exits/new"
          >
            {shown.map((x) => (
              <Nd
                key={x.id}
                n={`x:${x.id}`}
                to={exitPath(x)}
                name={exitName(x)}
                out={!net.runs(x)}
                hot={lit(`x:${x.id}`)}
                fixed={isFixed(x)}
              >
                {exitSmall(x)}
              </Nd>
            ))}
            {more > 0 && (
              <Nd
                n="x:"
                to="/network/feeds"
                name={L(`其他 ${more}${NB}个`, `${more} more`)}
                fixed
                out
              >
                <small>{L('来自出站订阅', 'From outbound subscriptions')}</small>
              </Nd>
            )}
          </Column>
        </div>
      </Wrap>
      <Wrap className="specs thirds">
        <FromAbove entryOf={entryOf} net={net} />
        <More sheet={sheet} net={net} entries={entries} />
      </Wrap>
      {ticking && <Batch entries={entries} rules={rules} net={net} />}
    </main>
  );
}

function Asked() {
  const text = asking.use((now) => now.text);
  return (
    <input
      className="ask"
      value={text}
      placeholder="netflix.com"
      aria-label={L('域名或 IP', 'Domain or IP')}
      inputMode="url"
      autoCapitalize="none"
      autoComplete="off"
      spellCheck={false}
      onChange={(e) => asking.set({ text: e.target.value })}
    />
  );
}

export function Network() {
  const sheet = useCoreSheet();
  const { data: entries, isError } = useEntries();
  const outside = useOutside();
  if (!sheet || !entries) {
    if (!isError) return <main aria-busy="true" />;
    return (
      <main>
        <Wrap>
          <Hero
            title={L('加载失败', 'Couldn’t load')}
            body={
              <Lede>
                {L('面板无响应，请稍后重试', 'The panel isn’t responding. Try again in a moment.')}
              </Lede>
            }
          />
        </Wrap>
      </main>
    );
  }
  if (entries.length) return <Whole sheet={sheet} entries={entries} />;
  const net = netOf(sheet.now.xray, outside);
  return (
    <main>
      <Wrap>
        <Hero
          title={L('添加入站', 'Add inbound')}
          body={
            <Lede>
              {L(
                '用户通过入站连接，请选择使用场景',
                'Users connect through an inbound. Pick a use.',
              )}
            </Lede>
          }
        />
        <Purposes />
      </Wrap>
      <Wrap className="specs thirds">
        <More sheet={sheet} net={net} entries={entries} />
      </Wrap>
    </main>
  );
}
