import type { ReactNode } from 'react';

import { doorName, useDoors } from '../../data/people';
import type { Door } from '../../data/people';
import { dayChoices, Slot } from '../../ui/choose';
import type { Choice } from '../../ui/choose';
import { amount, DAY, day, GB } from '../../ui/format';
import { count, L, named, NB, T, zh } from '../../ui/lang';
import type { Pair } from '../../ui/lang';
import { commas, Lede, Word } from '../../ui/parts';
import type { Sheet } from '../../ui/sheet';

/** How often the limit starts over, as the panel names it. */
export const EVERY: Record<string, Pair> = {
  never: ['总计', 'in total'],
  hourly: ['每小时', 'per hour'],
  daily: ['每天', 'per day'],
  weekly: ['每周', 'per week'],
  monthly: ['每月', 'per month'],
};
/** The same for someone without a limit: there it only decides when the figure starts over. */
export const RESETS: Record<string, Pair> = {
  never: ['不重置', 'Never'],
  hourly: ['每小时', 'Hourly'],
  daily: ['每天', 'Daily'],
  weekly: ['每周', 'Weekly'],
  monthly: ['每月', 'Monthly'],
};

/** Time that only starts counting on first use is stored as a negative length. */
export const lengthOf = (until: number) => Math.max(1, Math.round(until / -DAY));
const lengthText = (days: number) =>
  L(`首次连接后 ${days}${NB}天`, `${count(days, 'day')} after first connection`);

export const viaText = (via: number[], doors: Door[]) => {
  const mine = doors.filter((d) => via.includes(d.id));
  if (!mine.length) return L('未选择', 'none selected');
  const open = doors.filter((d) => d.enable !== false);
  if (open.length > 1 && open.every((d) => via.includes(d.id))) {
    return L('全部', 'all');
  }
  return named(mine.map(doorName), (n) => L(`${n}${NB}个`, `${n}`));
};

export function quotaChoices(now: number, pick: (bytes: number) => void): Choice[] {
  const usual = [50, 100, 200, 500].map((n) => n * GB);
  return [
    { label: L('不限', 'Unlimited'), on: !now, run: () => pick(0) },
    ...usual.map((n) => ({ label: amount(n), on: now === n, run: () => pick(n) })),
    {
      input: 'number',
      hint: L('自定义', 'Custom'),
      unit: 'GB',
      value: now && !usual.includes(now) ? String(Math.round((now / GB) * 100) / 100) : '',
      run(text) {
        const n = Number(text);
        if (!(n > 0)) return L('请输入大于 0 的数', 'Enter a number greater than 0');
        pick(Math.round(n * GB));
        return undefined;
      },
    },
  ];
}
export function untilChoices(now: number, pick: (at: number) => void): Choice[] {
  if (now >= 0) return dayChoices(now, ['永久', 'No expiry'], pick);
  const days = lengthOf(now);
  const usual = [7, 30, 90, 365];
  return [
    { label: L('永久', 'No expiry'), on: false, run: () => pick(0) },
    ...usual.map((n) => ({ label: count2(n), on: n === days, run: () => pick(-n * DAY) })),
    {
      input: 'number',
      hint: L('自定义', 'Custom'),
      unit: L('天', 'days'),
      value: usual.includes(days) ? '' : String(days),
      run(text) {
        const n = Math.round(Number(text));
        if (!(n > 0)) return L('请输入大于 0 的数', 'Enter a number greater than 0');
        pick(-n * DAY);
        return undefined;
      },
    },
  ];
}
const count2 = (n: number) => L(`${n}${NB}天`, count(n, 'day'));

/** Tapping one while everything is chosen starts over from that one. */
export function viaChoices(via: number[], doors: Door[], pick: (ids: number[]) => void): Choice[] {
  const usable = doors.filter((d) => d.enable !== false || via.includes(d.id));
  const every = usable.filter((d) => d.enable !== false).map((d) => d.id);
  const all = every.length > 1 && every.every((id) => via.includes(id));
  if (!usable.length) {
    return [
      {
        note: L('暂无可用入站，请先添加入站', 'No inbounds available. Add one first.'),
      },
    ];
  }
  return [
    ...(every.length > 1 ? [{ label: L('全部', 'All'), on: all, run: () => pick(every) }] : []),
    ...usable.map((d) => ({
      label:
        d.enable === false
          ? L(`${doorName(d)}（已停用）`, `${doorName(d)} (disabled)`)
          : doorName(d),
      on: !all && via.includes(d.id),
      keep: true,
      run: () => {
        const next = all
          ? [d.id]
          : via.includes(d.id)
            ? via.filter((id) => id !== d.id)
            : [...via, d.id];
        pick(next.length ? usable.map((x) => x.id).filter((id) => next.includes(id)) : every);
      },
    })),
  ];
}

/** What someone gets: three facts whose values can be changed. */
export function useTerms(sheet: Sheet): { text: ReactNode; slots: ReactNode } {
  const { doors } = useDoors();
  const quota = Number(sheet.get('client.totalGB')) || 0;
  const until = Number(sheet.get('client.expiryTime')) || 0;
  const period = String(sheet.get('client.trafficReset') || 'never');
  const via = (sheet.get('via') as number[] | undefined) ?? [];
  const through = viaText(via, doors);
  const none = !doors.some((d) => via.includes(d.id));

  const text = commas([
    <>
      {L('流量上限', 'Data limit')}{' '}
      {quota > 0 && zh() && (
        <>
          <Word opens="period">{T(EVERY[period] ?? EVERY.never)}</Word>{' '}
        </>
      )}
      <Word opens="quota">{quota ? amount(quota) : L('不限', 'unlimited')}</Word>
      {quota > 0 && !zh() && (
        <>
          {' '}
          <Word opens="period">{T(EVERY[period] ?? EVERY.never)}</Word>
        </>
      )}
    </>,
    <>
      {L('到期时间', 'expires')}{' '}
      <Word opens="until">
        {until > 0 ? day(until) : until < 0 ? lengthText(lengthOf(until)) : L('永久', 'never')}
      </Word>
    </>,
    <>
      {L('入站', 'inbounds')}{' '}
      <Word opens="via" dim={none}>
        {through}
      </Word>
    </>,
  ]);
  return {
    text,
    slots: (
      <>
        <Slot
          of="quota"
          label={L('流量上限', 'Data limit')}
          choices={() => quotaChoices(quota, (n) => sheet.put('client.totalGB', n))}
        />
        {quota > 0 && <PeriodSlot sheet={sheet} names={EVERY} />}
        <Slot
          of="until"
          label={L('到期时间', 'Expires')}
          choices={() => untilChoices(until, (at) => sheet.put('client.expiryTime', at))}
        />
        <Slot
          of="via"
          label={L('入站', 'Inbounds')}
          choices={() => viaChoices(via, doors, (ids) => sheet.put('via', ids))}
        />
      </>
    ),
  };
}
export function PeriodSlot({ sheet, names }: { sheet: Sheet; names: Record<string, Pair> }) {
  const now = String(sheet.get('client.trafficReset') || 'never');
  return (
    <Slot
      of="period"
      label={L('流量重置周期', 'Traffic reset')}
      choices={Object.entries(names).map(([key, name]) => ({
        label: T(name),
        on: key === now,
        run: () => sheet.put('client.trafficReset', key),
      }))}
    />
  );
}

export const Terms = ({
  before,
  terms,
}: {
  before?: ReactNode;
  terms: ReturnType<typeof useTerms>;
}) => (
  <>
    <Lede>
      {before}
      {before && <br />}
      {terms.text}
    </Lede>
    {terms.slots}
  </>
);
