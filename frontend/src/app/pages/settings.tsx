import type { ReactNode } from 'react';
import { Link } from 'react-aria-components';
import { Navigate, useParams } from 'react-router';

import { isDown, nodeName, nodeNow, useDefaults, useHere, useNodes } from '../data/nodes';
import { useVersion } from '../data/panel';
import { CHANNEL_IDS, CHANNELS, eventKey, EVENTS } from '../data/settings';
import { useStatus } from '../data/server';
import { Form, isShown } from '../ui/form';
import { lasting } from '../ui/format';
import { L, NB, pre, T } from '../ui/lang';
import { Act, Acts, Btn, cls, ICON, Line, Note, Word } from '../ui/parts';
import type { Sheet } from '../ui/sheet';
import { Hero, nameUp, Wrap } from '../ui/shell';
import { seen } from './looking';
import { CATEGORIES, useBoard } from './prefs/around';
import type { Around, Category } from './prefs/types';
import { UpdateServers } from './update';

for (const { id, name } of CATEGORIES) nameUp(`/settings/${id}`, name);

/** Which event goes to which channel: only channels in use get a column. */
function Matrix({ sheet }: { sheet: Sheet }) {
  const on = CHANNEL_IDS.filter((c) => sheet.get(CHANNELS[c].on));
  const rest = CHANNEL_IDS.filter((c) => !on.includes(c));
  const others = rest.map((c, i) => (
    <span key={c}>
      {i > 0 && L('、', ', ')}
      <Word to={`/settings/notify/${c}`}>{T(CHANNELS[c].name)}</Word>
    </span>
  ));
  return (
    <section className="group">
      {on.length > 0 && (
        <table
          className={cls('mx', on.length > 2 && 'many')}
          style={{ '--n': on.length } as React.CSSProperties}
        >
          <thead>
            <tr>
              <td>
                <span className="sr">{L('通知事件', 'Events')}</span>
              </td>
              {on.map((c) => (
                <th key={c} scope="col">
                  <Act to={`/settings/notify/${c}`}>{T(CHANNELS[c].name)}</Act>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {EVENTS.map(([id, name]) => (
              <tr key={id}>
                <th scope="row">{T(name)}</th>
                {on.map((c) => {
                  const key = eventKey(c, id);
                  const ticked = Boolean(sheet.get(key));
                  return (
                    <td key={c}>
                      <button
                        type="button"
                        role="checkbox"
                        className="dot"
                        aria-checked={ticked}
                        aria-label={`${T(name)}${L('，', ', ')}${T(CHANNELS[c].name)}`}
                        onClick={() => sheet.put(key, !ticked)}
                      >
                        <span className="tick">{ICON.check}</span>
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {rest.length > 0 && (
        <Note>
          {on.length
            ? L('其他通知渠道：', 'More channels: ')
            : L('请先开启通知渠道：', 'Turn on a channel first: ')}
          {others}
        </Note>
      )}
    </section>
  );
}

function Fleet() {
  const here = useHere();
  const named = Boolean(useDefaults().serverName);
  const { status, fetched } = useStatus();
  const { nodes, all } = useNodes();
  const beyond = all.filter((n) => n.transitive);
  const nameOf = (guid?: string) => {
    const one = all.find((n) => n.guid && n.guid === guid);
    return one ? nodeName(one) : '';
  };
  const able = nodes.filter((n) => n.enable !== false && !isDown(n));
  return (
    <section className="group">
      <Line
        name={here}
        note={named ? L('本机', 'This server') : undefined}
        value={
          fetched && status.uptime
            ? L(`已运行 ${lasting(status.uptime)}`, `Up ${lasting(status.uptime)}`)
            : ''
        }
        to="/"
        onPress={() => seen.set({ server: 0 })}
      />
      {nodes.map((n) => {
        const [text, bad] = nodeNow(n);
        const ms = n.status === 'online' && n.latencyMs;
        return (
          <Line
            key={n.id}
            name={nodeName(n)}
            note={
              n.configDirty && n.enable !== false
                ? L('有更改待同步', 'Changes pending sync')
                : ms
                  ? L(`延迟 ${ms}${NB}ms`, `${ms}${NB}ms`)
                  : undefined
            }
            value={<span className={cls(bad && 'bad')}>{text}</span>}
            to={`/servers/${n.id}`}
          />
        );
      })}
      {beyond.map((n) => {
        const [text, bad] = nodeNow(n);
        const by = nameOf(n.parentGuid);
        return (
          <Line
            key={n.guid}
            name={nodeName(n)}
            note={
              by
                ? L(
                    `由${pre(by)}${by} 管理，请在该服务器上修改`,
                    `Managed by ${by}. Change it there.`,
                  )
                : undefined
            }
            value={<span className={cls(bad && 'bad')}>{text}</span>}
          />
        );
      })}
      <Acts>
        <Btn to="/servers/new">{L('添加服务器', 'Add server')}</Btn>
        {able.length > 0 && <Act opens="fleetup">{L('更新面板', 'Update panels')}</Act>}
      </Acts>
      <UpdateServers of="fleetup" label={L('更新面板', 'Update panels')} nodes={able} />
    </section>
  );
}

const EXTRA: Partial<Record<string, (a: Around) => ReactNode>> = {
  notify: ({ sheet }) => <Matrix sheet={sheet} />,
  servers: () => <Fleet />,
};

function Groups({ category, around }: { category: Category; around: Around }) {
  const groups = category.groups(around).filter((g) => isShown(around.sheet, g.when));
  const every = groups.flatMap((g) => g.rows);
  return (
    <>
      {EXTRA[category.id]?.(around)}
      {groups.map(({ name, rows, lead, more }, i) => (
        <section className="group" key={name?.[1] ?? i}>
          {name && <h2>{T(name)}</h2>}
          {lead}
          <Form sheet={around.sheet} rows={rows} all={every} />
          {more}
        </section>
      ))}
    </>
  );
}

/** The sign of the panel, with the version that runs now under it. */
function Gate() {
  const version = useVersion();
  return (
    <p className="gate num">
      <span className="sr">{L('版本', 'Version')} </span>
      {version}
    </p>
  );
}

export function Settings() {
  const { cat } = useParams();
  const at = cat ?? CATEGORIES[0].id;
  const board = useBoard(at);
  const known = CATEGORIES.find((c) => c.id === at);
  if (!known) return <Navigate to="/settings" replace />;
  if (!board) return <main aria-busy="true" />;
  const category = board.all.find((c) => c.id === at) as Category;
  return (
    <main className={cls('settings', cat ? 'inside' : 'outside')}>
      <Wrap>
        <Hero className="over" title={L('设置', 'Settings')} />
        <section className="hero under">
          <div>
            <Link className="back" href="/settings" routerOptions={{ state: { back: true } }}>
              ‹{NB}
              {L('设置', 'Settings')}
            </Link>
            <h1 tabIndex={-1}>{T(known.name)}</h1>
          </div>
        </section>
        <div className="prefs">
          <nav className="cats" aria-label={L('设置分类', 'Settings')}>
            {CATEGORIES.map(({ id, name }) => (
              <Link
                key={id}
                className="tab"
                href={`/settings/${id}`}
                data-t={T(name)}
                aria-current={id === at ? 'page' : undefined}
              >
                <span>{T(name)}</span>
              </Link>
            ))}
            <Gate />
          </nav>
          <div>
            <Groups key={at} category={category} around={board.around} />
          </div>
        </div>
      </Wrap>
    </main>
  );
}
