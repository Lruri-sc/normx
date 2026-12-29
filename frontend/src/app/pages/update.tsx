import { useState } from 'react';

import { isNodePanelUpdateAvailable, supportsExplicitUpdateChannel } from '@/lib/panel-version';

import { act } from '../api';
import { nodeName, updateNodes } from '../data/nodes';
import type { Channel, NodeRecord } from '../data/nodes';
import { checkUpdate, updatePanel, useLatest, useVersion } from '../data/panel';
import type { UpdateInfo } from '../data/panel';
import { Slot } from '../ui/choose';
import type { Choice } from '../ui/choose';
import { join, L, list, post, pre } from '../ui/lang';
import { Act, Line } from '../ui/parts';
import { tell, toggle, view } from '../ui/view';

/** Asks for a newer panel, and offers it right where it was asked for. */
export function useUpdate() {
  const version = useVersion();
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const checking = view.use((now) => now.busy === 'check');
  const updating = view.use((now) => now.busy === 'update');
  // Somebody may have installed it from the terminal since it was found.
  const installed = !updating && info?.latestVersion.replace(/^v/, '') === version;
  const offer = installed ? null : info;
  const run = async () => {
    const { ok, ...rest } = await act('update', updatePanel);
    if (!ok || !('result' in rest)) return;
    if (rest.result === 'success') window.location.reload();
    else
      tell(
        rest.result === 'failed'
          ? L('更新失败，面板仍为原版本', 'Update failed. The panel is unchanged.')
          : L('更新尚未完成，请稍后刷新', 'The update hasn’t finished. Refresh in a while.'),
        L('刷新', 'Refresh'),
        () => window.location.reload(),
      );
  };
  const choices = (): Choice[] => {
    if (!offer) return [];
    if (updating)
      return [
        { note: L('更新中，完成后将自动刷新…', 'Updating. This page reloads when it’s done…') },
      ];
    const newer = offer.latestVersion;
    return [
      {
        note: offer.dockerImage
          ? L(
              `有新版本 ${newer}，容器部署请更新镜像`,
              `Version ${newer} is available. Update the container image instead.`,
            )
          : L(
              `有新版本 ${newer}，安装后将重启面板`,
              `Version ${newer} is available. The panel restarts afterwards.`,
            ),
      },
      ...(offer.dockerImage
        ? []
        : [
            {
              label: L('更新', 'Update'),
              keep: true,
              run: () => void run(),
            },
          ]),
    ];
  };
  return {
    version,
    act: (
      <Act
        onPress={async () => {
          if (offer && view.get().open === 'update') {
            toggle('update');
            return;
          }
          const answer = await act('check', checkUpdate);
          if (!answer.ok) return;
          if (!answer.result.updateAvailable) {
            tell(L('已是最新版本', 'Up to date'));
            return;
          }
          setInfo(answer.result);
          view.set({ open: 'update' });
        }}
      >
        {checking ? L('检查中…', 'Checking…') : L('检查更新', 'Check for updates')}
      </Act>
    ),
    slot: offer && <Slot of="update" label={L('更新面板', 'Update panel')} choices={choices} />,
  };
}

/** The version in use, and the way to a newer one. */
export function Version() {
  const { version, act: check, slot } = useUpdate();
  return (
    <>
      <Line name={L('面板', 'Panel')} note={version || undefined}>
        {check}
      </Line>
      {slot}
    </>
  );
}

/** Other servers update themselves; what can be chosen is which builds they follow. */
export function UpdateServers({
  of,
  label,
  nodes,
}: {
  of: string;
  label: string;
  nodes: NodeRecord[];
}) {
  const open = view.use((now) => now.open === of);
  const latest = useLatest(open);
  // Older panels don't know about channels, and would update to something nobody chose.
  const able = nodes.filter((n) => supportsExplicitUpdateChannel(n.panelVersion));
  const old = nodes.filter((n) => !able.includes(n));
  const behind = able.filter((n) => isNodePanelUpdateAvailable(latest, n.panelVersion));
  const names = (some: NodeRecord[]) => list(some.map(nodeName));
  const go = (channel: Channel) =>
    void act(
      'nodes',
      () =>
        updateNodes(
          able.map((n) => n.id),
          channel,
        ),
      L(
        `正在更新${pre(names(able))}${names(able)}${post(names(able))}的面板`,
        `Updating the panel on ${names(able)}`,
      ),
    );
  const news = behind.length
    ? able.length > 1
      ? L(`${names(behind)}${post(names(behind))}有新版本`, `Update available for ${names(behind)}`)
      : L('有新版本', 'Update available')
    : (latest.stable || latest.dev) && L('已是最新版本', 'Up to date');
  const choices: Choice[] = [
    ...(old.length
      ? [
          {
            note: L(
              `${names(old)}${post(names(old))}的面板版本过低，请在该服务器上更新`,
              `The panel on ${names(old)} is too old. Update it on that server.`,
            ),
          },
        ]
      : []),
    ...(news ? [{ note: news }] : []),
    ...(able.length
      ? [
          { label: L('与当前相同', 'Same as now'), run: () => go('preserve') },
          { label: join(L('稳定版', 'Stable'), latest.stable), run: () => go('stable') },
          { label: join(L('开发版', 'Development'), latest.dev), run: () => go('dev') },
          {
            note: L(
              '安装后将重启该面板。从开发版切换到稳定版可能导致降级，请先备份。',
              'The panel restarts afterwards. Switching from development to stable can be a downgrade, so back up first.',
            ),
          },
        ]
      : []),
  ];
  return <Slot of={of} label={label} choices={choices} />;
}
