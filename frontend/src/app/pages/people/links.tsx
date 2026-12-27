import { useState } from 'react';

import { useHostsQuery } from '@/api/queries/useHostsQuery';
import { buildTuicClientConfig } from '@/lib/clients/tuic-config';
import { tunnelConfigEndpoints, tunnelEndpointLabel } from '@/lib/clients/tunnel-endpoints';

import { act, Refused } from '../../api';
import { describeLink } from '../../data/links';
import {
  doorName,
  happLink,
  linkKind,
  newLink,
  saveSubscription,
  useLinks,
  useSubscribing,
} from '../../data/people';
import type { Door, OutsideLink, Person } from '../../data/people';
import { ago } from '../../ui/format';
import { Several } from '../../ui/form';
import type { Rows } from '../../ui/form';
import { join, L, pre } from '../../ui/lang';
import { Act, breakable, Does, Line, Note, Spec } from '../../ui/parts';
import { CodeRow } from '../../ui/code-row';
import type { Sheet } from '../../ui/sheet';

/** The panel makes this one itself, but only when asked: the address inside stays readable. */
function Happ({ p }: { p: Person }) {
  const [link, setLink] = useState('');
  const name = L('Happ 加密链接', 'Happ encrypted link');
  if (link) {
    return (
      <CodeRow
        id="happ"
        name={name}
        note={L(
          '加密链接仍可能被还原为订阅地址',
          'The subscription URL can still be recovered from this link',
        )}
        value={link}
      />
    );
  }
  const make = async () => {
    try {
      setLink(await happLink(p.id));
    } catch (e) {
      if (e instanceof Refused && e.raw === 'happ_source_too_long') {
        throw new Error(L('订阅地址过长，无法加密', 'The subscription URL is too long to encrypt'));
      }
      throw e;
    }
  };
  return (
    <Does name={name}>
      <Act onPress={() => void act('happ', make)}>{L('生成', 'Generate')}</Act>
    </Does>
  );
}

/** The same subscription in the other formats; one that is off leads to its switch. */
function Formats({ p }: { p: Person }) {
  const sub = useSubscribing();
  const off = L('未开启', 'Off');
  const rows = [
    ['subJsonEnable', L('JSON 订阅', 'JSON subscription'), sub.json(p.subId), 'json'],
    ['subClashEnable', 'Clash / Mihomo', sub.clash(p.subId), 'clash'],
  ] as const;
  if (!sub.on) {
    return <Line name={L('订阅', 'Subscription')} value={off} to="/settings/sub?at=subEnable" />;
  }
  const save = (format: 'standard' | 'json' | 'clash') => (
    <Act onPress={() => void act('subfile', () => saveSubscription(p.subId ?? '', format))}>
      {L('下载', 'Download')}
    </Act>
  );
  return (
    <>
      <Does name={L('订阅内容', 'Subscription content')}>{save('standard')}</Does>
      {rows.map(([key, name, link, format]) =>
        link ? (
          <CodeRow key={key} id={key} name={name} value={link}>
            {save(format)}
          </CodeRow>
        ) : (
          <Line key={key} name={name} value={off} to={`/settings/sub?at=${key}`} />
        ),
      )}
      {sub.happ ? (
        <Happ p={p} />
      ) : (
        <Line
          name={L('Happ 加密链接', 'Happ encrypted link')}
          value={off}
          to="/settings/sub/happ?at=happLinkEnable"
        />
      )}
    </>
  );
}

const web = (value: unknown) => linkKind(String(value ?? '')) === 'subscription';
/** Brought from elsewhere: a single line such as vless://, or a whole https:// subscription. */
export function OutsideLinks({ sheet }: { sheet: Sheet }) {
  const rows: Rows = [
    [
      'value',
      'text',
      ['地址', 'URL'],
      '',
      [
        '支持分享链接（如 vless://）和订阅地址（https://）',
        'A share link such as vless://, or a subscription URL starting with https://',
      ],
      ['https://', 'https://'],
    ],
    ['remark', 'text', ['备注', 'Note'], '', null, ['无', 'None']],
    ['namePrefix', 'text', ['名称前缀', 'Name prefix'], '', null, ['无', 'None'], ['value', web]],
    ['expiryTime', 'day', ['到期时间', 'Expires'], 0],
    ['enable', 'sw', ['启用', 'Enabled'], true],
  ];
  return (
    <Several<OutsideLink>
      sheet={sheet}
      at="links"
      rows={() => rows}
      name={(link) => link.remark || link.value}
      note={(link) =>
        join(
          link.value && (web(link.value) ? L('订阅', 'Subscription') : L('链接', 'Link')),
          Boolean(link.lastFetchAt) &&
            L(
              `更新于${pre(ago(link.lastFetchAt))}${ago(link.lastFetchAt)}`,
              `updated ${ago(link.lastFetchAt).toLowerCase()}`,
            ),
          link.enable === false && L('已停用', 'disabled'),
          link.lastFetchError,
        )
      }
      make={newLink}
      add={L('添加外部链接', 'Add external link')}
    />
  );
}

export function Links({ p, sheet, mine }: { p: Person; sheet: Sheet; mine: Door[] }) {
  const { data: links = [], isError } = useLinks(p.email);
  const { hosts } = useHostsQuery();
  const { publicHost } = useSubscribing();
  const here = window.location.hostname;
  return (
    <Spec title={L('链接', 'Links')}>
      {links.map((link, i) => {
        const { name, note } = describeLink(link, p.email, i);
        return (
          <CodeRow key={link} id={`link-${i}`} name={breakable(name)} note={note} value={link} />
        );
      })}
      {mine
        .filter((d) => d.protocol === 'tuic')
        .flatMap((d) =>
          tunnelConfigEndpoints(d, hosts, here, publicHost, 'clash').map((end) => {
            const place = tunnelEndpointLabel(end);
            return (
              <CodeRow
                key={`${d.id}${place}`}
                id={`tuic-${d.id}${place}`}
                name={L(`${doorName(d)} Clash 配置`, `Clash configuration for ${doorName(d)}`)}
                note={place}
                value={buildTuicClientConfig(p, d, here, publicHost, end)}
                file={`${p.email}-tuic.yaml`}
                plain
              />
            );
          }),
        )}
      {isError && <Note bad>{L('链接加载失败', 'The links didn’t load')}</Note>}
      <Formats p={p} />
      <OutsideLinks sheet={sheet} />
    </Spec>
  );
}
