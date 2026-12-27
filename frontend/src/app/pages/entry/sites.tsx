import { useState } from 'react';

import type { RealityWatchStatus } from '@/generated/types';

import { act, why } from '../../api';
import { spareOf, switchSite, testSpare } from '../../data/entry/keys';
import type { Site } from '../../data/entry/keys';
import { refreshAll } from '../../data/entry/save';
import { Form, Several } from '../../ui/form';
import { ago, day } from '../../ui/format';
import { L, NB } from '../../ui/lang';
import { Act, Line, Spec } from '../../ui/parts';
import { getIn } from '../../ui/path';
import { inside } from '../../ui/sheet';
import { view } from '../../ui/view';
import { loose } from './scene';
import type { Scene } from './scene';
import { lackOf, traitsOf } from './security';

/** Other sites to pass for, for the day the one in use stops answering. */
export function Sites({ sheet, id, status }: Scene & { status?: RealityWatchStatus }) {
  const { v, watch } = sheet.now;
  const own = inside(loose(sheet), 'watch');
  const current = String(getIn(v, 'streamSettings.realitySettings.target') ?? '');
  const [tried, setTried] = useState<Record<string, Site | string>>({});
  const busy = view.use((now) => now.busy === 'spares');
  const spares = watch.spares.filter((x) => x.trim());
  const last = status?.events?.at(-1);
  const test = () =>
    act('spares', async () => {
      setTried({});
      await Promise.all(
        spares.map(async (target) => {
          const seen = await testSpare(spareOf(target)).catch((e: unknown) => why(e));
          setTried((old) => ({ ...old, [target]: seen }));
        }),
      );
    });
  const change = (target: string) =>
    act(
      'switch',
      async () => {
        await switchSite(id!, spareOf(target));
        await refreshAll();
      },
      L(`目标网站已切换为 ${target}`, `Target changed to ${target}`),
    );
  const verdict = (target: string) => {
    const seen = tried[target];
    if (!seen) return busy ? L('测试中…', 'Testing…') : '';
    if (typeof seen === 'string') return <span className="bad">{seen}</span>;
    const lack = lackOf(seen);
    return lack ? (
      <span className="bad">{lack}</span>
    ) : (
      L(`可用，${traitsOf(seen)}`, `Available, ${traitsOf(seen)}`)
    );
  };
  return (
    <Spec title={L('备用网站', 'Backup sites')}>
      {Boolean(status?.checkedAt) && (
        <Line
          name={L('上次检查', 'Last check')}
          value={
            status!.ok
              ? L(
                  `${ago(status!.checkedAt * 1000)}，可用`,
                  `${ago(status!.checkedAt * 1000)}, available`,
                )
              : L(
                  `${ago(status!.checkedAt * 1000)}，连续失败 ${status!.fails}${NB}次`,
                  `${ago(status!.checkedAt * 1000)}, ${status!.fails} failures in a row`,
                )
          }
        />
      )}
      {last && (
        <Line
          name={L('上次切换', 'Last switch')}
          note={L(`原为 ${last.from}`, `Previously ${last.from}`)}
          value={day(last.at * 1000)}
        />
      )}
      <Form
        sheet={own}
        rows={[
          [
            'auto',
            'sw',
            ['目标网站不可用时自动切换', 'Switch automatically when the target is unavailable'],
            false,
            [
              '每 10 分钟检查一次，连续失败 3 次后切换',
              'Checked every 10 minutes. Switches after 3 failures in a row.',
            ],
          ],
        ]}
      />
      <Several<string>
        sheet={own}
        at="spares"
        rows={() => [
          ['', 'text', ['网站', 'Site'], '', null, ['www.example.com:443', 'www.example.com:443']],
        ]}
        name={(target) => target}
        note={verdict}
        extra={(target) =>
          id !== undefined &&
          !v.nodeId &&
          target.trim() &&
          spareOf(target) !== spareOf(current) && (
            <Act onPress={() => void change(target)}>{L('切换', 'Switch')}</Act>
          )
        }
        order
        make={() => ''}
        add={L('添加备用网站', 'Add backup site')}
        also={
          spares.length > 0 && (
            <Act off={busy} onPress={() => void test()}>
              {busy ? L('测试中…', 'Testing…') : L('全部测试', 'Test all')}
            </Act>
          )
        }
      />
    </Spec>
  );
}
