import type { ReactNode } from 'react';

import { act, undoable } from '../../api';
import { usePress } from '../../data/core';
import type { Entry } from '../../data/entries';
import { removeEntries, setOpen, zeroEntry } from '../../data/entry/act';
import { isPaused, zeroExits } from '../../data/exits';
import type { Exit, Net } from '../../data/exits';
import { dropExits, switchExits, switchRules } from '../../data/reshape';
import { dropRules } from '../../data/rules';
import type { Numbered } from '../../data/rules';
import { count, L, NB } from '../../ui/lang';
import { Act } from '../../ui/parts';
import { Dock } from '../../ui/shell';
import { picking, stopPicking } from './seen';

/** The exits a panel starts with stay, and what a subscription brings is not kept here. */
export const isFixed = (x: Exit) =>
  x.from === 'feed' || x.from === 'back' || ['direct', 'blocked', 'block'].includes(x.tag);

export function Batch({ entries, rules, net }: { entries: Entry[]; rules: Numbered[]; net: Net }) {
  const { keys, sure } = picking.use((now) => now);
  const press = usePress();
  const mine = {
    entries: entries.filter((e) => keys.has(`e:${e.id}`)),
    rules: rules.filter((r) => keys.has(`r:${r.i}`)),
    exits: net.exits.filter((x) => keys.has(`x:${x.id}`)),
  };
  const n = mine.entries.length + mine.rules.length + mine.exits.length;
  if (!n) return null;
  const some = L(`${n}${NB}项`, count(n, 'item'));

  const flip = (on: boolean) => {
    const doors = mine.entries.filter((e) => e.enable !== on);
    const which = mine.rules.filter((r) => (r.rule.enabled !== false) !== on).map((r) => r.i);
    const ways = mine.exits.filter((x) => x.from === 'own' && isPaused(x) === on);
    const total = doors.length + which.length + ways.length;
    const all = L(`${total}${NB}项`, count(total, 'item'));
    const text = on ? L(`已启用 ${all}`, `Enabled ${all}`) : L(`已停用 ${all}`, `Disabled ${all}`);
    const open = async (to: boolean) => {
      for (const e of doors) await setOpen(e.id, to);
    };
    if (!which.length && !ways.length) {
      return undoable(
        'batch',
        () => open(on),
        text,
        () => open(!on),
      );
    }
    return press(
      'batch',
      (doc) => {
        switchRules(doc, which, on);
        switchExits(doc, ways, on, net.outside);
      },
      text,
      { run: () => open(on), back: () => open(!on) },
    );
  };
  const zero = () =>
    act(
      'batch',
      async () => {
        for (const e of mine.entries) await zeroEntry(e.id);
        for (const x of mine.exits) await zeroExits(x.tag);
      },
      L('流量已重置', 'Traffic reset'),
    );
  const drop = async () => {
    const which = mine.rules.map((r) => r.i);
    const text = L(`已删除 ${some}`, `Deleted ${some}`);
    if (mine.entries.length) {
      const { ok } = await act(
        'batch',
        () => removeEntries(mine.entries.map((e) => e.id)),
        which.length || mine.exits.length ? undefined : text,
      );
      if (!ok) return;
    }
    const ok =
      !(which.length || mine.exits.length) ||
      (await press(
        'batch',
        (doc) => {
          dropRules(doc, which);
          dropExits(doc, mine.exits, net.outside);
        },
        text,
      ));
    if (ok) stopPicking();
  };

  const runs =
    mine.entries.some((e) => e.enable) ||
    mine.rules.some((r) => r.rule.enabled !== false) ||
    mine.exits.some((x) => x.from === 'own' && !isPaused(x));
  const rests =
    mine.entries.some((e) => !e.enable) ||
    mine.rules.some((r) => r.rule.enabled === false) ||
    mine.exits.some(isPaused);
  let acts: ReactNode;
  if (sure) {
    acts = (
      <>
        <span className="dim">{L('入站删除后无法恢复', 'Deleted inbounds can’t be restored')}</span>
        <Act tone="bad" onPress={() => void drop()}>
          {L(`删除 ${some}`, `Delete ${some}`)}
        </Act>
        <Act onPress={() => picking.set({ sure: false })}>{L('返回', 'Back')}</Act>
      </>
    );
  } else {
    acts = (
      <>
        {runs && <Act onPress={() => void flip(false)}>{L('停用', 'Disable')}</Act>}
        {rests && <Act onPress={() => void flip(true)}>{L('启用', 'Enable')}</Act>}
        {mine.entries.length + mine.exits.length > 0 && (
          <Act onPress={() => void zero()}>{L('重置流量', 'Reset traffic')}</Act>
        )}
        <Act
          tone="bad"
          onPress={() => (mine.entries.length ? picking.set({ sure: true }) : void drop())}
        >
          {L('删除', 'Delete')}
        </Act>
        <Act onPress={stopPicking}>{L('完成', 'Done')}</Act>
      </>
    );
  }
  return (
    <Dock>
      <span className="num">{L(`已选择 ${some}`, `${n} selected`)}</span>
      <div>{acts}</div>
    </Dock>
  );
}
