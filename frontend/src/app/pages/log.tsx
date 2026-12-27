import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';

import type { AmneziaWGLogs } from '@/generated/types';
import { parseLogLine } from '@/lib/log-parse';
import { FileManager } from '@/utils';

import { fail, post } from '../api';
import { useDefaults } from '../data/nodes';
import { term, terms } from '../ui/choose';
import type { Term } from '../ui/choose';
import { ago, amount, clock, day, daysAgo } from '../ui/format';
import { count, L, NB, T } from '../ui/lang';
import type { Pair } from '../ui/lang';
import { Act, cls, commas, Lede, Tab, Void, Word } from '../ui/parts';
import { Detail } from '../ui/shell';
import { store } from '../ui/store';
import { tell } from '../ui/view';

type Kind = 'run' | 'sys' | 'access' | 'awg';
const LEVELS: readonly Term<string>[] = [
  ['debug', ['调试及以上', 'debug and above']],
  ['info', ['信息及以上', 'info and above']],
  ['notice', ['通知及以上', 'notice and above']],
  ['warning', ['警告及以上', 'warning and above']],
  ['err', ['仅错误', 'errors only']],
];
const GOING: readonly Term<string>[] = [
  ['direct', ['直连', 'direct']],
  ['proxy', ['代理', 'proxied']],
  ['block', ['拦截', 'blocked']],
];
const LINES: readonly Term<number>[] = [20, 50, 100, 500, 1000].map((n) => [
  n,
  [`${n}${NB}行`, `${n} lines`],
]);
const LIVE: readonly Term<boolean>[] = [
  [false, ['未开启', 'off']],
  [true, ['已开启', 'on']],
];
const reading = store<{ kind: Kind; level: string; lines: number; going: string[]; live: boolean }>(
  {
    kind: 'run',
    level: 'info',
    lines: 20,
    going: ['direct', 'proxy', 'block'],
    live: false,
  },
);

/** A system line says “Dec 25” and leaves the year out. */
function dayOf(value: string) {
  const at = new Date(value);
  if (/^[A-Za-z]{3}\s+\d+$/.test(value)) at.setFullYear(new Date().getFullYear());
  return at;
}

interface Visit {
  DateTime?: string | number;
  FromAddress?: string;
  ToAddress?: string;
  Inbound?: string;
  Outbound?: string;
  Email?: string;
  Event?: number;
}
interface Entry {
  key: string;
  day: string;
  time: string;
  cells: ReactNode[];
  tone?: string;
  text: string;
  raw: string;
}
const TONES: Record<string, string> = { ERROR: 'bad', WARNING: 'warn' };
const EVENTS = ['DIRECT', 'BLOCKED', 'PROXY'];

const lineOf = (raw: string, i: number): Entry => {
  const line = parseLogLine(raw);
  const from = line.service.replace(':', '');
  return {
    key: `${i}${raw}`,
    day: line.date,
    time: line.time,
    tone: TONES[line.levelText] ?? 'dim',
    cells: [from === 'XRAY' ? 'Xray' : L('面板', 'Panel'), line.body],
    text: line.body,
    raw,
  };
};
const visitOf = (v: Visit, i: number): Entry => {
  const at = new Date(v.DateTime ?? 0);
  const time = Number.isNaN(at.getTime()) ? '' : clock(at.getTime(), true);
  const out = (
    <>
      {v.Inbound} → <span className={v.Event === 1 ? 'bad' : undefined}>{v.Outbound}</span>
    </>
  );
  return {
    key: `${i}${v.FromAddress}${v.ToAddress}`,
    day: time ? at.toDateString() : '',
    time,
    cells: [v.Email || v.FromAddress || '—', out, v.ToAddress ?? ''],
    text: [v.Email, v.FromAddress, v.Inbound, v.Outbound, v.ToAddress].join(' '),
    raw: `${time ? at.toISOString() : ''} FROM=${v.FromAddress ?? ''} TO=${v.ToAddress ?? ''} INBOUND=${v.Inbound ?? ''} OUTBOUND=${v.Outbound ?? ''}${v.Email ? ` Email=${v.Email}` : ''} EVENT=${EVENTS[v.Event ?? -1] ?? ''}`.trim(),
  };
};
const peerOf = (p: AmneziaWGLogs['peers'][number], i: number): Entry => ({
  key: `${i}${p.email}`,
  day: '',
  time: p.handshake ? clock(p.handshake, true) : '—',
  tone: p.online ? undefined : 'dim',
  cells: [
    p.email || p.tag,
    p.handshake
      ? L(
          `${ago(p.handshake)}握手，发送 ${amount(p.up)}，接收 ${amount(p.down)}${p.endpoint ? `，${p.endpoint}` : ''}`,
          `Handshake ${ago(p.handshake)}, sent ${amount(p.up)}, received ${amount(p.down)}${p.endpoint ? `, ${p.endpoint}` : ''}`,
        )
      : L('尚未握手', 'No handshake yet'),
  ],
  text: [p.email, p.tag, p.endpoint, p.allowedIPs].join(' '),
  raw: `${p.handshake ? new Date(p.handshake).toISOString() : 'never'} IFACE=${p.interface} INBOUND=${p.tag} EMAIL=${p.email} ENDPOINT=${p.endpoint || '-'} ALLOWEDIPS=${p.allowedIPs} UP=${p.up} DOWN=${p.down} ONLINE=${p.online ? 'yes' : 'no'}`,
});

/** Long lines stay folded, except errors and what is being searched for. */
function Words({ children, whole }: { children: string; whole: boolean }) {
  const [open, setOpen] = useState(false);
  if (whole || children.length < 300) return children;
  return (
    <>
      {open ? children : `${children.slice(0, 150).replace(/\S*$/, '')}…`}{' '}
      <Act onPress={() => setOpen(!open)}>
        {open ? L('收起', 'Show less') : L('展开', 'Show more')}
      </Act>
    </>
  );
}

const KINDS: Record<Kind, Pair> = {
  run: ['运行', 'Panel'],
  sys: ['系统', 'System'],
  access: ['访问', 'Access'],
  awg: ['AmneziaWG', 'AmneziaWG'],
};

export function Log() {
  const { kind, level, lines, going, live } = reading.use((now) => now);
  const [hunt, setHunt] = useState('');
  const { accessLogEnable } = useDefaults();
  const held = useRef(false);
  const query = useQuery({
    queryKey: ['logs', kind, lines, level, going.join()],
    queryFn: async (): Promise<{ rows: Entry[]; running?: boolean }> => {
      if (kind === 'access') {
        const all = !going.length;
        const rows = await post<Visit[] | null>(`/server/xraylogs/${lines}`, {
          filter: '',
          showDirect: all || going.includes('direct'),
          showBlocked: all || going.includes('block'),
          showProxy: all || going.includes('proxy'),
        });
        return { rows: [...(rows ?? [])].reverse().map(visitOf) };
      }
      if (kind === 'awg') {
        const now = await post<AmneziaWGLogs>(`/server/amneziawglogs/${lines}`, { filter: '' });
        return {
          rows: [...(now?.peers ?? []).map(peerOf), ...(now?.events ?? []).map(lineOf)],
          running: now?.running,
        };
      }
      const rows = await post<string[] | null>(`/server/logs/${lines}`, {
        level,
        syslog: kind === 'sys',
      });
      return { rows: (rows ?? []).map(lineOf) };
    },
    refetchInterval: () => (live && !held.current ? 5000 : false),
    placeholderData: (old, last) => (last?.queryKey[1] === kind ? old : undefined),
  });
  useEffect(() => {
    if (query.error) fail(query.error);
  }, [query.error]);

  const refresh = async () => {
    const text = (all?: Entry[]) => all?.map((r) => r.raw).join('\n');
    const before = text(query.data?.rows);
    const { data } = await query.refetch();
    if (data && text(data.rows) === before) tell(L('暂无新日志', 'No new entries'));
  };

  const q = hunt.trim().toLowerCase();
  const rows = useMemo(
    () => (query.data?.rows ?? []).filter((r) => `${r.time} ${r.text}`.toLowerCase().includes(q)),
    [query.data, q],
  );
  const wrong =
    kind === 'access' || level === 'err' ? 0 : rows.filter((r) => r.tone === 'bad').length;
  const days = [...new Set(rows.map((r) => r.day))];
  const named = (value: string) => {
    const at = dayOf(value);
    if (Number.isNaN(at.getTime())) return value;
    const gap = daysAgo(at);
    return gap === 0 ? L('今天', 'Today') : gap === 1 ? L('昨天', 'Yesterday') : day(at.getTime());
  };
  const dated = days.some((d) => d && named(d) !== L('今天', 'Today'));

  const words = {
    lines: term('log.lines', L('行数', 'Lines'), lines, LINES, (v) => reading.set({ lines: v })),
    level: term('log.level', L('级别', 'Level'), level, LEVELS, (v) => reading.set({ level: v })),
    going: terms('log.going', L('出站类型', 'Route'), going, GOING, ['全部', 'all'], (v) =>
      reading.set({ going: v }),
    ),
    live: term('log.live', L('自动刷新', 'Auto-refresh'), live, LIVE, (v) =>
      reading.set({ live: v }),
    ),
  };
  const middle = kind === 'access' ? words.going : words.level;
  return (
    <Detail
      up="/"
      title={L('日志', 'Logs')}
      body={
        <>
          <Lede>
            {kind === 'awg' && query.data?.running === false
              ? L('暂无 AmneziaWG 入站', 'No AmneziaWG inbounds')
              : commas([
                  <>
                    {L('行数', 'Lines')} {words.lines.word}
                  </>,
                  kind === 'access' && (
                    <>
                      {L('出站类型', 'route')} {words.going.word}
                    </>
                  ),
                  (kind === 'run' || kind === 'sys') && (
                    <>
                      {L('级别', 'level')} {words.level.word}
                    </>
                  ),
                  <>
                    {L('自动刷新', 'auto-refresh')} {words.live.word}
                  </>,
                  wrong > 0 && (
                    <span className="bad">{L(`错误 ${wrong}${NB}行`, count(wrong, 'error'))}</span>
                  ),
                ])}
          </Lede>
          {words.lines.slot}
          {middle.slot}
          {words.live.slot}
        </>
      }
    >
      <div className="logs">
        <div className="tools">
          <div className="tabs">
            {(Object.keys(KINDS) as Kind[]).map((k) => (
              <Tab
                key={k}
                label={T(KINDS[k])}
                on={k === kind}
                onPress={() => reading.set({ kind: k })}
              />
            ))}
          </div>
          <input
            className="find"
            type="search"
            value={hunt}
            onChange={(e) => setHunt(e.target.value)}
            placeholder={L('搜索日志', 'Search logs')}
            aria-label={L('搜索日志', 'Search logs')}
          />
          <span className="does">
            {!live && <Act onPress={() => void refresh()}>{L('刷新', 'Refresh')}</Act>}
            <Act
              onPress={() =>
                FileManager.downloadTextFile(
                  rows.map((r) => r.raw).join('\n'),
                  kind === 'awg' ? 'amneziawg.log' : 'x-ui.log',
                )
              }
            >
              {L('下载', 'Download')}
            </Act>
          </span>
        </div>
        <div
          onPointerEnter={() => {
            held.current = true;
          }}
          onPointerLeave={() => {
            held.current = false;
          }}
        >
          {!rows.length && !query.isPending && (
            <Void>
              {q ||
              (kind !== 'access' && kind !== 'awg' && ['err', 'warning', 'notice'].includes(level))
                ? L('无匹配日志', 'No matching entries')
                : kind === 'access' && !accessLogEnable
                  ? L(
                      <>
                        暂无日志，请先开启<Word to="/settings/core?at=log.access">访问日志</Word>
                      </>,
                      <>
                        No entries. First turn on the{' '}
                        <Word to="/settings/core?at=log.access">access log</Word>
                      </>,
                    )
                  : L('暂无日志', 'No entries')}
            </Void>
          )}
          {days.map((d) => (
            <div key={d}>
              {dated && d && <h2>{named(d)}</h2>}
              <ul className={cls('log', kind)}>
                {rows
                  .filter((r) => r.day === d)
                  .map((r) => (
                    <li key={r.key}>
                      <time>{r.time}</time>
                      {r.cells.map((cell, i) => (
                        <span key={i} className={i === 0 ? r.tone : undefined}>
                          {typeof cell === 'string' && i === 1 ? (
                            <Words whole={r.tone === 'bad' || Boolean(q)}>{cell}</Words>
                          ) : (
                            cell
                          )}
                        </span>
                      ))}
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </Detail>
  );
}
