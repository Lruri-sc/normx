import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';

import { post, why } from '../../api';
import type { CoreDoc } from '../../data/core';
import type { Entry } from '../../data/entries';
import { exitName, isLoopback, netOf } from '../../data/exits';
import type { Exit, Net } from '../../data/exits';
import { leaderOf, useGroupsNow } from '../../data/groups';
import { usePeople } from '../../data/people';
import { entryName } from '../../data/protocols';
import { isIp } from '../../data/checks';
import { many, ownRules, restRule, ruleBehind } from '../../data/rules';
import type { Asked, Numbered, Rule } from '../../data/rules';
import { Form } from '../../ui/form';
import type { Rows } from '../../ui/form';
import { L } from '../../ui/lang';
import { Act } from '../../ui/parts';
import { same, setIn } from '../../ui/path';
import { useSettled } from '../../ui/settled';
import { still } from '../../ui/sheet';
import type { Sheet } from '../../ui/sheet';
import { asking } from './seen';

/** What someone pastes is often a whole address; the core only wants the site and the port. */
export function askedFor(text: string): { host: string; port?: number } {
  const [, scheme = '', rest] = /^(?:([a-z][\w+.-]*):\/\/)?(.*)$/i.exec(text.trim()) ?? [];
  const bare = (rest ?? '').replace(/[/?#\s].*$/, '').replace(/^[^@]*@/, '');
  const [, six, sixPort] = /^\[([^\]]+)\](?::(\d+))?$/.exec(bare) ?? [];
  if (six) return { host: six, port: sixPort ? Number(sixPort) : undefined };
  // More than one colon is an IPv6 address written without brackets, not a port.
  if ((bare.match(/:/g) ?? []).length > 1) return { host: bare };
  const [host, port] = bare.split(':');
  return {
    host: host.toLowerCase(),
    port: port ? Number(port) : scheme.toLowerCase() === 'http' ? 80 : undefined,
  };
}

interface Answer {
  matched: boolean;
  outboundTag: string;
  groupTags?: string[] | null;
}
export interface Hit {
  /** Missing when the core says one matched but none here can be told to be it. */
  rule?: Rule;
  /** No rule matched. */
  rest: boolean;
  exit?: Exit;
  /** Whether what comes in there would be caught by the same rule. */
  through: (e: Entry) => boolean;
}

const rows = (entries: Entry[], people: string[]): Rows => [
  [
    'protocol',
    'pick',
    ['嗅探协议', 'Sniffed protocol'],
    '',
    null,
    [
      ['', ['不限', 'Any']],
      ['http', ['HTTP', 'HTTP']],
      ['tls', ['TLS', 'TLS']],
      ['quic', ['QUIC', 'QUIC']],
      ['bittorrent', ['BitTorrent', 'BitTorrent']],
    ],
  ],
  [
    'network',
    'pick',
    ['网络', 'Network'],
    'tcp',
    null,
    [
      ['tcp', ['TCP', 'TCP']],
      ['udp', ['UDP', 'UDP']],
    ],
  ],
  ['port', 'num', ['端口', 'Port'], 443],
  [
    'through',
    'pick',
    ['入站', 'Inbound'],
    '',
    null,
    [['', ['不限', 'Any']], ...entries.map((e) => [e.tag, [entryName(e), entryName(e)]] as const)],
  ],
  [
    'who',
    'pick',
    ['用户', 'User'],
    '',
    null,
    [['', ['不限', 'Any']], ...people.map((p) => [p, [p, p]] as const)],
  ],
];

/** “Where does this go?”, asked of the core as it runs. */
export function useAsk(sheet: Sheet<CoreDoc>, net: Net, entries: Entry[], running: boolean) {
  const { text, more, q } = asking.use((now) => now);
  const { data: people = [] } = usePeople();
  const groups = useGroupsNow();
  const { host, port } = askedFor(text);
  const asked: Asked = {
    host,
    port: port ?? Number(q.port ?? 443),
    network: String(q.network ?? 'tcp'),
    protocol: String(q.protocol ?? ''),
    through: String(q.through ?? ''),
    who: String(q.who ?? ''),
  };
  const form = useSettled(JSON.stringify(asked));
  const on = running && Boolean(host);
  const query = useQuery({
    queryKey: ['xray', 'ask', form],
    queryFn: () => {
      const { host: to, through, who, ...rest } = JSON.parse(form) as Asked;
      return post<Answer>('/xray/routeTest', {
        ...rest,
        [isIp(to) ? 'ip' : 'domain']: to,
        inboundTag: through,
        email: who,
      });
    },
    enabled: on && Boolean((JSON.parse(form) as Asked).host),
    placeholderData: keepPreviousData,
    staleTime: 5000,
    retry: false,
  });
  // The core answers from what was applied, so the rule is looked for there too.
  const saved = sheet.was('') as CoreDoc;
  const { outside } = net;
  const applied = useMemo(() => netOf(saved.xray, outside), [saved, outside]);
  const answer = on && !query.isError ? query.data : undefined;

  let hit: Hit | null = null;
  if (answer) {
    const behind: Numbered | undefined = answer.matched
      ? ruleBehind(ownRules(saved.xray), asked, answer, applied.works)
      : undefined;
    // The core names the exit a group settled on; the group itself is known from the rule.
    const group = !behind?.rule.outboundTag && String(behind?.rule.balancerTag ?? '');
    const tag = group || answer.groupTags?.[0] || answer.outboundTag;
    const rest = !answer.matched || (!behind && Boolean(restRule(saved.xray)));
    hit = {
      rule: behind?.rule,
      rest,
      exit: rest ? applied.rest : applied.byTag(tag),
      through: (e) => {
        if (asked.through) return e.tag === asked.through;
        const from = many(behind?.rule.inboundTag);
        return !from.length || from.includes(e.tag);
      },
    };
  }

  const clear = () => asking.set({ text: '', more: false, q: {} });
  const acts = (
    <>
      <Act onPress={clear}>{L('清除', 'Clear')}</Act>
      <Act onPress={() => asking.set({ more: !more })}>
        {more ? L('收起', 'Hide options') : L('更多条件', 'Options')}
      </Act>
    </>
  );
  let said: ReactNode;
  if (query.isError && text.trim()) {
    said = (
      <>
        {' '}
        {why(query.error)} {acts}
      </>
    );
  } else if (answer) {
    const exit = hit?.exit;
    const name = exit ? exitName(exit) : answer.outboundTag;
    const picked = isLoopback(answer.outboundTag) ? '' : answer.outboundTag;
    const leader = exit?.from === 'group' ? picked || leaderOf(groups[exit.tag]) : '';
    const now = leader ? exitName(net.byTag(leader) ?? { tag: leader, raw: {} }) : '';
    said = (
      <>
        {' → '}
        <span className="answer">
          <b>{name}</b>
          {now && L(`（当前：${now}）`, ` (current: ${now})`)}
        </span>{' '}
        {acts}
      </>
    );
  }
  const changed = !same(saved.xray, sheet.now.xray);
  const own: Sheet = {
    ...still(q),
    id: 'ask',
    was: () => undefined,
    put: (key, value) => asking.set((now) => ({ q: setIn(now.q, key, value) })),
  };
  return {
    hit,
    said,
    /** Said below, when the answer cannot count on what is on the page. */
    note: answer && changed ? L('未应用的更改不参与测试', 'Unapplied changes aren’t included') : '',
    form: text.trim() && more && (
      <div className="asking">
        <Form
          sheet={own}
          rows={rows(
            entries.filter((e) => !e.nodeId),
            people.map((p) => p.email),
          )}
        />
      </div>
    ),
  };
}
