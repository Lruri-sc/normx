import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, Link, ToggleButton } from 'react-aria-components';
import { useNavigate } from 'react-router';

import { FileManager } from '@/utils';

import { act, get, json, undoable } from '../api';
import { plain } from '../reason';
import { isDown, nodeName, useHere, useNodes } from '../data/nodes';
import {
  doorName,
  isSpent,
  personPath,
  putBack,
  refreshPeople,
  removePeople,
  renew,
  setDoors,
  setEnabled,
  sweep,
  topUp,
  usedOf,
  useDoors,
  usePeople,
  useStates,
  useSubscribing,
  zeroEveryone,
} from '../data/people';
import type { Door, Person, Seen } from '../data/people';
import { protocolName } from '../data/protocols';
import { metricOf, RANGES, useHistory, useStatus, useTrack } from '../data/server';
import type { Range } from '../data/server';
import { Chart } from '../ui/chart';
import { dayChoices, Slot, term } from '../ui/choose';
import type { Choice, Term } from '../ui/choose';
import { copy } from '../ui/copy';
import { amount, day, GB, isoDay } from '../ui/format';
import { count, L, list, NB, nb, post, pre, T } from '../ui/lang';
import type { Pair } from '../ui/lang';
import {
  Act,
  Acts,
  Btn,
  cls,
  Fact,
  Facts,
  ICON,
  Lede,
  Meter,
  Note,
  Tab,
  Void,
  Word,
} from '../ui/parts';
import { Dock, Grows, Hero, Wrap } from '../ui/shell';
import { tell, view } from '../ui/view';
import {
  COLUMNS,
  FILTERS,
  inOrder,
  lookAfresh,
  looking,
  matches,
  passes,
  siftCount,
  stopPicking,
  usage,
  viaShort,
} from './people/seen';
import type { Column, Only, Sift } from './people/seen';

const people = (n: number) => L(`${n}${NB}个用户`, count(n, 'user'));

/* ── The two quick remedies ───────────────────────── */
export const MORE_DAYS = 30;
export const MORE_GB = 50;
export const giveTime = (p: Person) =>
  undoable(
    `person:${p.id}`,
    () => renew([p], MORE_DAYS),
    L(
      `${p.email}${post(p.email)}已延长 ${MORE_DAYS}${NB}天`,
      `Extended ${p.email} by ${MORE_DAYS} days`,
    ),
    () => putBack([p]),
  );
export const giveData = (p: Person) =>
  undoable(
    `person:${p.id}`,
    () => topUp([p], MORE_GB * GB),
    L(
      `${p.email}${post(p.email)}已增加 ${MORE_GB}${NB}GB`,
      `Added ${MORE_GB}${NB}GB to ${p.email}`,
    ),
    () => putBack([p]),
  );

/* ── What to show ─────────────────────────────────── */
const ANY: Pair = ['不限', 'Any'];
function Sifting({ doors }: { doors: Door[] }) {
  const sift = looking.use((now) => now.sift);
  const { nodes } = useNodes();
  const here = useHere();
  const put = (part: Sift) => looking.set({ sift: { ...sift, ...part } });
  const pickOne = <V,>(key: keyof Sift, name: string, options: Term<V | undefined>[]) => {
    const { word, slot } = term(
      `sift.${key}`,
      name,
      sift[key] as V | undefined,
      [[undefined, ANY], ...options],
      (value) => put({ [key]: value }),
    );
    return { name, word, slot };
  };
  const onDay = (key: 'from' | 'to', name: string) => ({
    name,
    word: <Word opens={`sift.${key}`}>{sift[key] ? day(sift[key]) : T(ANY)}</Word>,
    slot: (
      <Slot
        of={`sift.${key}`}
        label={name}
        choices={() =>
          dayChoices(sift[key] ?? 0, ANY, (at) => put({ [key]: at || undefined }), { past: true })
        }
      />
    ),
  });
  const data = (key: 'least' | 'most', name: string) => ({
    name,
    word: (
      <Word opens={`sift.${key}`}>{sift[key] === undefined ? T(ANY) : amount(sift[key] * GB)}</Word>
    ),
    slot: (
      <Slot
        of={`sift.${key}`}
        label={name}
        choices={() => [
          { label: T(ANY), on: sift[key] === undefined, run: () => put({ [key]: undefined }) },
          ...[10, 50, 100].map((n) => ({
            label: amount(n * GB),
            on: sift[key] === n,
            run: () => put({ [key]: n }),
          })),
          {
            input: 'number' as const,
            hint: L('自定义', 'Custom'),
            unit: 'GB',
            run: (text: string) => put({ [key]: Number(text) }),
          },
        ]}
      />
    ),
  });
  const YES: Term<boolean | undefined>[] = [
    [true, ['已设置', 'Set']],
    [false, ['未设置', 'Not set']],
  ];
  const plain = (text: string): Pair => [text, text];
  const protocols = [...new Set(doors.map((d) => d.protocol ?? ''))];
  const rows = [
    pickOne<number>(
      'via',
      L('入站', 'Inbound'),
      doors.map((d) => [d.id, plain(doorName(d))]),
    ),
    nodes.length > 0 &&
      pickOne<number>('server', L('服务器', 'Server'), [
        [0, plain(here)],
        ...nodes.map((n): Term<number> => [n.id, plain(nodeName(n))]),
      ]),
    pickOne<string>(
      'protocol',
      L('协议', 'Protocol'),
      protocols.map((p) => [p, plain(protocolName(p))]),
    ),
    onDay('from', L('到期不早于', 'Expires on or after')),
    onDay('to', L('到期不晚于', 'Expires on or before')),
    data('least', L('已用流量不低于', 'Used at least')),
    data('most', L('已用流量不高于', 'Used at most')),
    pickOne<boolean>('renews', L('自动续期', 'Auto-renew'), YES),
    pickOne<boolean>('telegram', L('Telegram ID', 'Telegram ID'), YES),
    pickOne<boolean>('noted', L('备注', 'Note'), YES),
  ].filter((row) => row !== false);
  return (
    <div className="sift">
      <Facts>
        {rows.map((row) => (
          <Fact key={row.name} name={row.name}>
            {row.word}
          </Fact>
        ))}
      </Facts>
      {rows.map((row) => (
        <div key={row.name}>{row.slot}</div>
      ))}
    </div>
  );
}

const Tickbox = ({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) => (
  <ToggleButton className="pickrow" isSelected={on} aria-label={label} onChange={onPress}>
    <span className="tick">{ICON.check}</span>
  </ToggleButton>
);

const flip = (id: number) =>
  looking.set(({ picked }) => {
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    return { picked: next, dock: '' };
  });

function Row({
  p,
  state,
  doors,
  picking,
  picked,
}: {
  p: Person;
  state: Seen;
  doors: Door[];
  picking: boolean;
  picked: boolean;
}) {
  const mine = viaShort(p, doors);
  const some =
    doors.length < 2 || mine.length === doors.length
      ? ''
      : !mine.length
        ? L('无入站', 'No inbound')
        : mine.length > 2
          ? L(`${mine.length}${NB}个入站`, `${mine.length} inbounds`)
          : list(mine);
  const tone = { need: 'warn', cut: 'bad' }[state.k as string] ?? '';
  const quota = p.totalGB ?? 0;
  const until = p.expiryTime ?? 0;
  const name = (
    <>
      {picking ? <b>{p.email}</b> : <Grows to={personPath(p)}>{p.email}</Grows>}
      {some && <small>{some}</small>}
    </>
  );
  const nm = cls('nm', state.k === 'off' && 'dim');
  return (
    <li className="tr" data-picked={picked || undefined}>
      {picking && (
        <Tickbox
          on={picked}
          label={L(`选择${pre(p.email)}${p.email}`, `Select ${p.email}`)}
          onPress={() => flip(p.id)}
        />
      )}
      {picking ? (
        <Button className={nm} onPress={() => flip(p.id)}>
          {name}
        </Button>
      ) : (
        <Link className={nm} href={personPath(p)} routerOptions={{ viewTransition: true }}>
          {name}
        </Link>
      )}
      <span className="use num">
        {quota ? (
          <Meter share={(usedOf(p) / quota) * 100} tone={state.why === 'quota' ? tone : ''} />
        ) : (
          <i />
        )}
        <span className={state.why === 'quota' ? tone : undefined}>{usage(p)}</span>
      </span>
      <span className={cls('num ends', state.why === 'until' ? tone : until > 0 ? '' : 'dim')}>
        {until > 0
          ? day(until)
          : until < 0
            ? L('首次连接起算', 'From first connection')
            : L('永久', 'Never')}
      </span>
      <span className={cls('num last', state.k !== 'on' && (tone || 'dim'))}>{state.text}</span>
    </li>
  );
}

/* ── Several at once ──────────────────────────────── */
function Batch({ all, doors }: { all: Person[]; doors: Door[] }) {
  const { picked, dock } = looking.use((now) => now);
  const { link } = useSubscribing();
  const navigate = useNavigate();
  const mine = all.filter((p) => picked.has(p.id));
  const n = mine.length;
  const who = people(n);
  if (!n) return null;
  const done = () => looking.set({ dock: '' });
  const back = <Act onPress={done}>{L('返回', 'Back')}</Act>;
  const paused = mine.filter((p) => p.enable === false && !isSpent(p, usedOf(p)));
  const running = mine.filter((p) => p.enable !== false);
  const limited = mine.filter((p) => p.totalGB);
  const dated = mine.filter((p) => p.expiryTime);
  const copyAll = () => {
    const links = mine.map((p) => link(p.subId)).filter(Boolean);
    if (!links.length)
      tell(L('订阅未开启，没有可复制的链接', 'Subscription is off, so there are no links to copy'));
    else {
      void copy(
        links.join('\n'),
        L(`已复制 ${links.length}${NB}条链接`, `Copied ${count(links.length, 'link')}`),
      );
    }
  };
  const every = doors.filter((d) => d.enable !== false);
  const through = (ids: number[]) =>
    undoable(
      'batch',
      () => setDoors(mine, ids, doors),
      L(`已更新 ${who}的入站`, `Updated inbounds for ${who}`),
      async () => {
        for (const p of mine) await setDoors([p], p.inboundIds, doors);
      },
    ).then(done);
  let acts: ReactNode;
  if (dock === 'via') {
    acts = (
      <>
        {every.length > 1 && (
          <Act onPress={() => void through(every.map((d) => d.id))}>
            {L('全部入站', 'All inbounds')}
          </Act>
        )}
        {every.map((d) => (
          <Act key={d.id} onPress={() => void through([d.id])}>
            {L(`仅${pre(doorName(d))}${doorName(d)}`, `${doorName(d)} only`)}
          </Act>
        ))}
        {back}
      </>
    );
  } else if (dock === 'remove') {
    acts = (
      <>
        <span className="dim">{L('删除后无法恢复', 'This can’t be undone')}</span>
        <Act
          tone="bad"
          onPress={() =>
            void act('batch', () => removePeople(mine), L(`已删除 ${who}`, `Deleted ${who}`)).then(
              ({ ok }) => ok && stopPicking(),
            )
          }
        >
          {L(`删除 ${who}`, `Delete ${who}`)}
        </Act>
        {back}
      </>
    );
  } else {
    acts = (
      <>
        {dated.length > 0 && (
          <Act
            onPress={() =>
              void undoable(
                'batch',
                () => renew(mine, MORE_DAYS),
                L(
                  `已为 ${people(dated.length)}延长 ${MORE_DAYS}${NB}天`,
                  `Extended ${people(dated.length)} by ${MORE_DAYS} days`,
                ),
                () => putBack(dated),
              )
            }
          >
            {L(`延长${NB}${MORE_DAYS}${NB}天`, `Extend ${MORE_DAYS} days`)}
          </Act>
        )}
        {limited.length > 0 && (
          <Act
            onPress={() =>
              void undoable(
                'batch',
                () => topUp(mine, MORE_GB * GB),
                L(
                  `已为 ${people(limited.length)}各增加 ${MORE_GB}${NB}GB`,
                  `Added ${MORE_GB}${NB}GB to each of ${people(limited.length)}`,
                ),
                () => putBack(limited),
              )
            }
          >
            {L(`增加${NB}${MORE_GB}${NB}GB`, `Add ${MORE_GB}${NB}GB`)}
          </Act>
        )}
        <Act onPress={() => looking.set({ dock: 'via' })}>{L('更改入站', 'Inbounds')}</Act>
        <Act onPress={copyAll}>{L('复制链接', 'Copy links')}</Act>
        {running.length > 0 && (
          <Act
            onPress={() =>
              void undoable(
                'batch',
                () => setEnabled(running, false),
                L(`已停用 ${people(running.length)}`, `Disabled ${people(running.length)}`),
                () => setEnabled(running, true),
              )
            }
          >
            {L('停用', 'Disable')}
          </Act>
        )}
        {paused.length > 0 && (
          <Act
            onPress={() =>
              void undoable(
                'batch',
                () => setEnabled(paused, true),
                L(`已启用 ${people(paused.length)}`, `Enabled ${people(paused.length)}`),
                () => setEnabled(paused, false),
              )
            }
          >
            {L('启用', 'Enable')}
          </Act>
        )}
        <Act
          onPress={() =>
            void navigate(`/users/edit?ids=${mine.map((p) => p.id).join(',')}`, {
              state: { from: '/users' },
            })
          }
        >
          {L('批量编辑', 'Bulk edit')}
        </Act>
        <Act tone="bad" onPress={() => looking.set({ dock: 'remove' })}>
          {L('删除', 'Delete')}
        </Act>
      </>
    );
  }
  return (
    <Dock>
      <span className="num">{L(`已选择 ${who}`, `${n} selected`)}</span>
      <div>{acts}</div>
    </Dock>
  );
}

/* ── In and out ───────────────────────────────────── */
async function exportPeople() {
  const all = await get<unknown[] | null>('/clients/export');
  FileManager.downloadTextFile(
    JSON.stringify(all ?? [], null, 2),
    `users-${isoDay(Date.now())}.json`,
  );
  return all?.length ?? 0;
}
async function importPeople(file: File) {
  const { created = 0, skipped } = await json<{
    created?: number;
    skipped?: { email: string; reason: string }[] | null;
  }>('/clients/import', { data: await file.text() });
  await refreshPeople();
  return { created, skipped: skipped ?? [] };
}
function Exchange({ all }: { all: Person[] }) {
  const file = useRef<HTMLInputElement>(null);
  const spent = all.filter((p) => isSpent(p, usedOf(p))).length;
  const loose = all.filter((p) => !p.inboundIds.length).length;
  const gone = (n: number) => L(`已删除 ${people(n)}`, `Deleted ${people(n)}`);
  const none = L('没有符合条件的用户', 'No matching users');
  const choices: Choice[] = [
    { note: L('以下操作无法撤销', 'These can’t be undone') },
    {
      label: nb(
        L(
          `删除流量用尽或已到期的用户（${spent}）`,
          `Delete users who expired or ran out of data (${spent})`,
        ),
      ),
      tone: 'bad',
      run: () => (spent ? void act('sweep', () => sweep('delDepleted'), gone) : tell(none)),
    },
    {
      label: nb(L(`删除无入站的用户（${loose}）`, `Delete users with no inbound (${loose})`)),
      tone: 'bad',
      run: () => (loose ? void act('sweep', () => sweep('delOrphans'), gone) : tell(none)),
    },
    {
      label: L('重置全部流量', 'Reset all traffic'),
      tone: 'bad',
      run: () =>
        void act('sweep', zeroEveryone, L('已重置全部用户的流量', 'Traffic reset for all users')),
    },
  ];
  return (
    <>
      <Acts foot>
        <Act onPress={() => file.current?.click()}>{L('导入', 'Import')}</Act>
        {all.length > 0 && (
          <Act
            onPress={() =>
              void act('export', exportPeople, (n) =>
                L(`已导出 ${people(n)}`, `Exported ${people(n)}`),
              )
            }
          >
            {L('导出', 'Export')}
          </Act>
        )}
        {all.length > 0 && <Act opens="clean">{L('清理', 'Clean up')}</Act>}
      </Acts>
      <Slot of="clean" label={L('清理', 'Clean up')} choices={choices} />
      <input
        ref={file}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(e) => {
          const [picked] = e.target.files ?? [];
          e.target.value = '';
          if (!picked) return;
          void act(
            'import',
            () => importPeople(picked),
            ({ created, skipped }) =>
              skipped.length
                ? L(
                    `已导入 ${people(created)}，跳过 ${people(skipped.length)}：${skipped[0].email}，${plain(skipped[0].reason)}`,
                    `Imported ${people(created)}, skipped ${skipped.length}: ${skipped[0].email}, ${plain(skipped[0].reason)}`,
                  )
                : L(`已导入 ${people(created)}`, `Imported ${people(created)}`),
          );
        }}
      />
    </>
  );
}

const PEAK: Range[] = ['hour', 'day', 'week'];
function OnlineChart({ now }: { now: number }) {
  const [range, setRange] = useState<Range>('day');
  const track = useTrack('online', range);
  return (
    <Chart
      metric={metricOf('online')}
      track={track}
      now={[now]}
      range={range}
      ranges={PEAK}
      onRange={setRange}
    />
  );
}

export function Users() {
  const query = usePeople();
  const { doors, isPending } = useDoors();
  const stateOf = useStates();
  const { status, fetched } = useStatus();
  const { nodes } = useNodes();
  const { only, find, sort, up, sift, deep, picking, picked } = looking.use((now) => now);
  const chartOpen = view.use((now) => now.open === 'online');
  const today = useHistory('/server/history', metricOf('online'), RANGES.day.step);
  useEffect(
    () => () => {
      if (!/\/users(\/|$)/.test(window.location.pathname)) lookAfresh();
    },
    [],
  );
  const all = query.data ?? [];
  const states = new Map(all.map((p) => [p.id, stateOf(p)]));
  const of = (p: Person) => states.get(p.id) as Seen;
  const shown = inOrder(
    all.filter(
      (p) => (!only || FILTERS[only].test(of(p))) && passes(p, sift, doors) && matches(p, find),
    ),
    of,
    sort,
    up,
  );

  if (query.isPending || isPending) return <main aria-busy="true" />;
  const add = (
    <Btn main to="/users/new">
      {L('添加用户', 'Add user')}
    </Btn>
  );
  if (!all.length) {
    return (
      <main>
        <Wrap>
          <Hero
            title={L('暂无用户', 'No users')}
            body={
              <Lede>
                {doors.length
                  ? L(
                      '添加用户后，扫描二维码即可连接',
                      'Add a user, then scan the QR code to connect',
                    )
                  : L('请先添加入站', 'Add an inbound first')}
              </Lede>
            }
            acts={
              doors.length ? (
                add
              ) : (
                <Btn main to="/network/entries/new">
                  {L('添加入站', 'Add inbound')}
                </Btn>
              )
            }
          />
          <Exchange all={all} />
        </Wrap>
      </main>
    );
  }

  const tally = (key: Exclude<Only, ''>) => all.filter((p) => FILTERS[key].test(of(p))).length;
  const online = tally('on');
  const lost = all.filter((p) => of(p).why === 'down').length;
  const total = all.length;
  const peak = Math.round(Math.max(online, ...(today.data?.[0] ?? []).map((p) => p.v)));
  let pulse: ReactNode = (
    <>
      {L(`在线 ${online}${NB}个，今日最多${NB}`, `${online} online, peak `)}
      <Word opens="online">{L(`${peak}${NB}个`, String(peak))}</Word>
      {L('', ' today')}
    </>
  );
  if (fetched && status.xray.state !== 'running') {
    pulse = (
      <>
        <Word to="/">{L('Xray 已停止', 'Xray is stopped')}</Word>
        {L('，用户无法连接', ', so no one can connect')}
      </>
    );
  } else if (lost) {
    const where = nodes.filter(isDown).map(nodeName);
    pulse = (
      <>
        {L(
          `${list(where)}${post(where.at(-1) ?? '')}离线，`,
          `${list(where)} ${where.length > 1 ? 'are' : 'is'} offline, so `,
        )}
        <Word onPress={() => looking.set({ only: 'cut' })}>{people(lost)}</Word>
        {L('无法连接', ' can’t connect')}
      </>
    );
  }
  const allPicked = shown.length > 0 && shown.every((p) => picked.has(p.id));
  const sorted = (key: Column) => () =>
    looking.set(sort === key ? { up: !up } : { sort: key, up: key !== 'used' });
  const filters = siftCount(sift);
  return (
    <main>
      <Wrap>
        <Hero title={people(total)} side={add} body={<Lede>{pulse}</Lede>} />
      </Wrap>
      {chartOpen && <OnlineChart now={online} />}
      <Wrap>
        <div className="tools">
          <div className="tabs">
            <Tab
              label={L('全部', 'All')}
              extra={total}
              on={!only}
              onPress={() => looking.set({ only: '' })}
            />
            {(Object.keys(FILTERS) as Exclude<Only, ''>[]).map((key) => {
              const n = tally(key);
              return (
                (n > 0 || only === key) && (
                  <Tab
                    key={key}
                    label={T(FILTERS[key].name)}
                    extra={n}
                    on={only === key}
                    onPress={() => looking.set({ only: only === key ? '' : key })}
                  />
                )
              );
            })}
            <Tab
              label={L('筛选', 'Filter')}
              extra={filters || undefined}
              on={deep}
              onPress={() => looking.set({ deep: !deep })}
            />
          </div>
          <input
            className="find"
            type="search"
            value={find}
            placeholder={L('搜索用户', 'Search users')}
            aria-label={L('搜索用户', 'Search users')}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            onChange={(e) => looking.set({ find: e.target.value })}
          />
          <span className="by">
            <Word opens="sort">
              {L(`按${T(COLUMNS[sort])}排序`, `Sort by ${T(COLUMNS[sort]).toLowerCase()}`)}
            </Word>
          </span>
          <Act
            onPress={() =>
              picking ? stopPicking() : looking.set({ picking: true, picked: new Set() })
            }
          >
            {picking ? L('完成', 'Done') : L('选择', 'Select')}
          </Act>
        </div>
        <Slot
          of="sort"
          label={L('排序', 'Sort')}
          choices={() =>
            (Object.keys(COLUMNS) as Column[]).map((key) => ({
              label: `${T(COLUMNS[key])}${sort === key ? (up ? ' ↑' : ' ↓') : ''}`,
              on: sort === key,
              run: sorted(key),
            }))
          }
        />
        {deep && <Sifting doors={doors} />}
        <div className={cls('list', picking && 'picking')}>
          {filters > 0 && (
            <Note>
              {L(`找到 ${people(shown.length)}`, `${people(shown.length)} found`)}{' '}
              <Act onPress={() => looking.set({ sift: {} })}>{L('清除筛选', 'Clear filters')}</Act>
            </Note>
          )}
          <div className="tr th">
            {picking && (
              <Tickbox
                on={allPicked}
                label={L('全选', 'Select all')}
                onPress={() =>
                  looking.set({
                    picked: allPicked ? new Set() : new Set(shown.map((p) => p.id)),
                    dock: '',
                  })
                }
              />
            )}
            {(Object.keys(COLUMNS) as Column[]).map((key) => (
              <span key={key}>
                <button type="button" aria-pressed={sort === key} onClick={sorted(key)}>
                  {T(COLUMNS[key])}
                  {sort === key && (up ? ' ↑' : ' ↓')}
                </button>
              </span>
            ))}
          </div>
          <ul>
            {shown.map((p) => (
              <Row
                key={p.id}
                p={p}
                state={of(p)}
                doors={doors}
                picking={picking}
                picked={picked.has(p.id)}
              />
            ))}
          </ul>
          {!shown.length && <Void>{L('没有符合条件的用户', 'No matching users')}</Void>}
        </div>
        <Exchange all={all} />
      </Wrap>
      {picking && <Batch all={all} doors={doors} />}
    </main>
  );
}
