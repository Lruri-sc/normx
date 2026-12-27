import { useNavigate } from 'react-router';

import { FileManager } from '@/utils';

import { act } from '../../api';
import type { Entry } from '../../data/entries';
import {
  configFiles,
  copyEntry,
  hasConfigs,
  linksTo,
  removeEntry,
  removeUsers,
  showOut,
  zeroEntry,
} from '../../data/entry/act';
import type { Place } from '../../data/entry/act';
import type { EntryRow } from '../../data/entry/load';
import { canMove, sharesLinks } from '../../data/entry/model';
import { useServers } from '../../data/nodes';
import { useSubscribing } from '../../data/people';
import type { Person } from '../../data/people';
import { entryName } from '../../data/protocols';
import { Slot } from '../../ui/choose';
import type { Choice } from '../../ui/choose';
import { handOver } from '../../ui/copy';
import { amount } from '../../ui/format';
import { count, L, NB, post, pre } from '../../ui/lang';
import { Act, Acts } from '../../ui/parts';
import { forget } from '../../ui/sheet';

/** File names carry the entrance's own name, less whatever a file system would refuse. */
const fileName = (e: Entry) => entryName(e).replace(/[\\/:*?"<>|\s]+/g, '-');

export function Foot({
  e,
  row,
  place,
  mine,
}: {
  e: Entry;
  row: EntryRow;
  place: Place;
  /** Who can use it as it stands on the server. */
  mine: Person[];
}) {
  const navigate = useNavigate();
  const servers = useServers();
  const sub = useSubscribing();
  const name = entryName(e);
  const n = mine.length;
  const used = e.up + e.down;
  const movable = servers.length > 1 && canMove(e.protocol);
  const everywhere = servers.filter((s) => s.ready);

  const twin = async (server: number) => {
    const made = await act(
      'entry',
      () => copyEntry(row, server || null),
      L('副本已创建，默认停用，且没有用户', 'Duplicated. The copy is disabled and has no users.'),
    );
    if (made.ok) {
      void navigate(`/network/entries/${made.result}`, { state: { from: '/network' } });
    }
  };
  const twins = () =>
    act(
      'entry',
      async () => {
        for (const s of everywhere) await copyEntry(row, s.id || null);
      },
      L(
        `已在 ${everywhere.length}${NB}台服务器上各创建一份，默认停用`,
        `Created on ${everywhere.length} servers, all disabled`,
      ),
    );
  const remove = async () => {
    const { ok } = await act(
      'entry',
      () => removeEntry(e.id),
      L(`已删除${pre(name)}${name}`, `Deleted ${name}`),
    );
    if (!ok) return;
    forget(`entry:${e.id}`);
    void navigate('/network', { replace: true });
  };
  const subs = () =>
    act('entry', async () => {
      const all = [...new Set(mine.map((p) => sub.link(p.subId)).filter(Boolean))];
      FileManager.downloadTextFile(all.join('\n'), `${fileName(e)}-subscriptions.txt`);
    });
  const out: Choice[] = [
    ...(sharesLinks(e.protocol)
      ? [
          {
            label: L('全部分享链接', 'All share links'),
            run: () =>
              void act('entry', async () => {
                const all = await linksTo(row, place);
                FileManager.downloadTextFile(all.join('\n'), `${fileName(e)}-links.txt`);
              }),
          },
        ]
      : []),
    ...(hasConfigs(e.protocol) && n
      ? [
          {
            label: L('全部配置文件', 'All config files'),
            run: () =>
              void act('entry', async () => {
                const url = URL.createObjectURL(await configFiles(e.id, place));
                handOver(url, `${fileName(e)}.zip`);
                window.setTimeout(() => URL.revokeObjectURL(url), 1000);
              }),
          },
        ]
      : []),
    ...(sub.on && n
      ? [{ label: L('全部订阅链接', 'All subscription links'), run: () => void subs() }]
      : []),
    {
      label: L('入站配置', 'Inbound configuration'),
      run: () => FileManager.downloadTextFile(JSON.stringify(row, null, 2), `${fileName(e)}.json`),
    },
    {
      note: L(
        '入站配置包含密钥，可导入其他面板',
        'The inbound configuration includes the keys and can be imported into another panel',
      ),
    },
  ];
  return (
    <>
      <Acts foot>
        {movable ? (
          <Act opens="twin">{L('创建副本', 'Duplicate')}</Act>
        ) : (
          <Act onPress={() => void twin(e.nodeId ?? 0)}>{L('创建副本', 'Duplicate')}</Act>
        )}
        {movable && (
          <Act to={`/network/entries/${e.id}/move`}>
            {L('迁移到其他服务器', 'Move to another server')}
          </Act>
        )}
        <Act opens="out">{L('导出', 'Export')}</Act>
        <Act opens="raw">JSON</Act>
        {used > 0 && <Act opens="zero">{L('重置流量', 'Reset traffic')}</Act>}
        {n > 0 && <Act opens="empty">{L('移除全部用户', 'Remove all users')}</Act>}
        <Act opens="remove" tone="bad">
          {L('删除', 'Delete')}
        </Act>
      </Acts>
      <Slot
        of="twin"
        label={L('目标服务器', 'Target server')}
        choices={[
          ...everywhere.map((s) => ({ label: s.name, run: () => void twin(s.id) })),
          ...(everywhere.length > 1
            ? [{ label: L('全部服务器', 'All servers'), run: () => void twins() }]
            : []),
          {
            note: L(
              '副本使用新的密钥和端口，不包含用户',
              'The copy gets new keys and a new port. Users aren’t copied.',
            ),
          },
        ]}
      />
      <Slot of="out" label={L('导出', 'Export')} choices={out} />
      <Slot
        of="zero"
        label={L('重置流量', 'Reset traffic')}
        choices={[
          {
            label: L('重置', 'Reset'),
            run: () =>
              void act(
                'entry',
                () => zeroEntry(e.id),
                L(`已重置${pre(name)}${name}${post(name)}的流量`, `Traffic reset for ${name}`),
              ),
          },
          {
            note: L(
              `该入站的 ${amount(used)} 流量将归零，用户流量不受影响。此操作无法撤销。`,
              `This inbound’s ${amount(used)} goes back to zero. User traffic isn’t affected. This can’t be undone.`,
            ),
          },
        ]}
      />
      <Slot
        of="empty"
        label={L('移除全部用户', 'Remove all users')}
        choices={[
          {
            label: L('仅移除', 'Remove only'),
            tone: 'bad',
            run: () =>
              void act(
                'entry',
                () => showOut(e.id, mine),
                L(`已移除 ${n}${NB}个用户`, `Removed ${count(n, 'user')}`),
              ),
          },
          {
            label: L('同时删除用户', 'Delete the users as well'),
            tone: 'bad',
            run: () =>
              void act(
                'entry',
                () => removeUsers(e.id),
                L(`已删除 ${n}${NB}个用户`, `Deleted ${count(n, 'user')}`),
              ),
          },
          {
            note: L(
              `仅移除时，这 ${n}${NB}个用户的其他入站不受影响。删除用户无法撤销。`,
              `Removing keeps ${n === 1 ? 'this user’s' : `these ${n} users’`} other inbounds. Deleting users can’t be undone.`,
            ),
          },
        ]}
      />
      <Slot
        of="remove"
        label={L('删除', 'Delete')}
        choices={[
          {
            label: L(`删除${pre(name)}${name}`, `Delete ${name}`),
            tone: 'bad',
            run: () => void remove(),
          },
          {
            note: n
              ? L(
                  `${n}${NB}个用户的连接将断开，用户不会被删除。此操作无法撤销。`,
                  `${count(n, 'user')} will be disconnected but not deleted. This can’t be undone.`,
                )
              : L('此操作无法撤销', 'This can’t be undone'),
          },
        ]}
      />
    </>
  );
}
