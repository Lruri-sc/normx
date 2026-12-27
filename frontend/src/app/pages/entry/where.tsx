import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';

import { validateRealityTarget } from '@/lib/xray/stream-wire-normalize';

import {
  bySocket,
  canMove,
  domainOf,
  securityOf,
  siteOf,
  USUAL_SITE,
} from '../../data/entry/model';
import { portTrouble } from '../../data/entry/save';
import { useServers } from '../../data/nodes';
import { usePanelPorts } from '../../data/panel';
import type { Person } from '../../data/people';
import { Slot } from '../../ui/choose';
import type { Choice } from '../../ui/choose';
import { count, L, NB, sentence } from '../../ui/lang';
import { Word } from '../../ui/parts';
import { getIn } from '../../ui/path';
import { lookFor } from '../people/seen';
import type { Scene } from './scene';

const SITES = [USUAL_SITE, 'www.apple.com', 'www.nvidia.com', 'www.amd.com'];
const REAL = 'v.streamSettings.realitySettings';

/** Where clients find it and what it looks like from outside; each part can be changed in place. */
export function useWhere(
  { sheet, id, entries }: Scene,
  {
    ports = [] as number[],
    place,
    after = false,
  }: { ports?: number[]; place?: (server: number) => void; after?: boolean } = {},
): { parts: ReactNode[]; slots: ReactNode } {
  const { v } = sheet.now;
  const servers = useServers();
  const own = usePanelPorts();
  const around = { entries, id, people: [] as Person[], own };
  const server = servers.find((s) => s.id === (v.nodeId ?? 0))?.name ?? '';
  const socket = bySocket(v.listen);
  const site = siteOf(v);
  const domain = domainOf(v);
  const tls = v.protocol === 'tuic' || securityOf(v) === 'tls';

  // With a single server there is no need to say which one.
  const many = servers.length > 1 || Boolean(v.nodeId);
  const free = Boolean(place) && many && canMove(v.protocol);
  const at = !many ? '' : free ? <Word opens="server">{server}</Word> : server;
  const parts: ReactNode[] = [];
  const say = (name: string, value: ReactNode) => {
    const word = parts.length || after ? name : sentence(name);
    parts.push(
      <>
        {word} {value}
      </>,
    );
  };
  if (at) say(L('服务器', 'server'), at);
  if (socket) say(L('监听', 'listening on'), v.listen);
  else say(L('端口', 'port'), <Word opens="port">{v.port}</Word>);
  if (site) {
    say(L('目标网站', 'target'), <Word opens="site">{site}</Word>);
  } else if (tls) {
    say(
      L('域名', 'domain'),
      <Word opens="domain" dim={!domain}>
        {domain || L('未设置', 'not set')}
      </Word>,
    );
  }

  const portChoices = (): Choice[] => [
    ...ports.map((n) => ({
      label: String(n),
      on: n === v.port,
      run: () => sheet.put('v.port', n),
    })),
    {
      input: 'number',
      hint: L('端口', 'Port'),
      value: ports.includes(v.port) ? '' : String(v.port),
      run(typed) {
        const wrong = portTrouble({ ...v, port: Number(typed) }, around);
        if (!wrong) sheet.put('v.port', Number(typed));
        return wrong;
      },
    },
  ];
  // The names clients ask for have to belong to the site, so both change together.
  const passFor = (target: string) => {
    const host = target.replace(/:\d+$/, '');
    sheet.putAll(`${REAL}.target`, {
      [`${REAL}.target`]: /:\d+$/.test(target) ? target : `${target}:443`,
      [`${REAL}.serverNames`]: [host],
    });
  };
  const siteChoices = (): Choice[] => [
    ...SITES.map((s) => ({ label: s, on: s === site, run: () => passFor(s) })),
    {
      input: 'text',
      hint: L('其他网站', 'Another site'),
      value: SITES.includes(site) ? '' : String(getIn(v, 'streamSettings.realitySettings.target')),
      run(typed) {
        const text1 = typed.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
        const target = /:\d+$/.test(text1) ? text1 : `${text1}:443`;
        if (validateRealityTarget(target) || !/^[^\s:]+:\d+$/.test(target)) {
          return L('请输入网站，如 www.example.com', 'Enter a site, such as www.example.com');
        }
        passFor(target);
        return undefined;
      },
    },
  ];
  const domainPath =
    v.protocol === 'tuic' ? 'v.settings.server.sni' : 'v.streamSettings.tlsSettings.serverName';
  return {
    parts,
    slots: (
      <>
        {free && (
          <Slot
            of="server"
            label={L('服务器', 'Server')}
            choices={servers.map((s) => ({
              label: s.ready ? s.name : L(`${s.name}（离线）`, `${s.name} (offline)`),
              on: s.id === (v.nodeId ?? 0),
              run: () => s.ready && place?.(s.id),
            }))}
          />
        )}
        <Slot of="port" label={L('端口', 'Port')} choices={portChoices} />
        <Slot of="site" label={L('目标网站', 'Target')} choices={siteChoices} />
        <Slot
          of="domain"
          label={L('域名', 'Domain')}
          choices={[
            {
              input: 'text',
              hint: L('域名', 'Domain'),
              value: domain,
              run(typed) {
                if (/[\s/:]/.test(typed)) {
                  return L('仅填写域名，不含端口和路径', 'Domain only, without a port or path');
                }
                sheet.put(domainPath, typed);
                return undefined;
              },
            },
          ]}
        />
      </>
    ),
  };
}

/** Who may use it. Like every other change it only counts once applied. */
export function WhoSlot({ sheet, people, id }: Pick<Scene, 'sheet' | 'id'> & { people: Person[] }) {
  const { who } = sheet.now;
  const put = (next: number[]) =>
    sheet.put(
      'who',
      people.map((p) => p.id).filter((x) => next.includes(x)),
    );
  const all = people.length > 0 && people.every((p) => who.includes(p.id));
  const navigate = useNavigate();
  const choices = (): Choice[] => [
    ...(people.length > 12 ? [{ filter: L('搜索用户', 'Search users') }] : []),
    ...people.map((p) => ({
      label: p.email,
      on: who.includes(p.id),
      keep: true,
      run: () => put(who.includes(p.id) ? who.filter((x) => x !== p.id) : [...who, p.id]),
    })),
    ...(people.length > 1
      ? [
          {
            label: all ? L('取消全选', 'Deselect all') : L('全选', 'Select all'),
            keep: true,
            run: () => put(all ? [] : people.map((p) => p.id)),
          },
        ]
      : []),
    ...(people.length ? [] : [{ note: L('暂无用户', 'No users') }]),
    ...(id && who.length
      ? [
          {
            label: L('在用户页查看 ›', 'View on the Users page ›'),
            run: () => {
              lookFor({ via: id });
              void navigate('/users');
            },
          },
        ]
      : []),
  ];
  return <Slot of="who" label={L('可用用户', 'Allowed users')} choices={choices} key={id} />;
}
export const whoWord = (n: number, after = false) => (
  <Word opens="who">
    {n ? L(`${n}${NB}个用户`, count(n, 'user')) : L('未选择用户', after ? 'no users' : 'No users')}
  </Word>
);
