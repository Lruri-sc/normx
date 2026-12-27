import { useQuery } from '@tanstack/react-query';

import { ClientRenewalPreviewSchema } from '@/generated/zod';

import { json } from '../../api';
import { DAY, day, daysUntil, inDays } from '../../ui/format';
import { Form } from '../../ui/form';
import type { Option, Rows } from '../../ui/form';
import { L, NB } from '../../ui/lang';
import { Act, Note } from '../../ui/parts';
import type { Json } from '../../ui/path';
import { useSettled } from '../../ui/settled';
import type { Sheet } from '../../ui/sheet';
import { lengthOf } from './terms';

const PLANS: Option[] = [
  ['none', ['关闭', 'Off']],
  ['days', ['按天数', 'Every few days']],
  ['week', ['每周', 'Weekly']],
  ['month', ['每月', 'Monthly']],
];
export const WEEKDAYS: Option[] = (
  [
    ['周一', 'Monday'],
    ['周二', 'Tuesday'],
    ['周三', 'Wednesday'],
    ['周四', 'Thursday'],
    ['周五', 'Friday'],
    ['周六', 'Saturday'],
    ['周日', 'Sunday'],
  ] as const
).map((name, i) => [i + 1, name]);

const between = (value: unknown, least: number, most: number) =>
  Math.min(most, Math.max(least, Math.round(Number(value)) || least));

/** The server keeps three numbers of which one counts; the form asks one question instead. */
export function renewalOf(sheet: Sheet): Sheet & { kind: string } {
  const n = (key: string) => Number(sheet.get(`client.${key}`)) || 0;
  const [reset, resetDay, resetWeekday] = [n('reset'), n('resetDay'), n('resetWeekday')];
  const kind = resetDay ? 'month' : resetWeekday ? 'week' : reset ? 'days' : 'none';
  const set = (next: Json) =>
    sheet.edit('client.renewal', (now) => {
      const doc = now as { client: Json };
      const client = { ...doc.client, reset: 0, resetDay: 0, resetWeekday: 0, ...next };
      return { ...doc, client };
    });
  const until = n('expiryTime');
  const words: Record<string, [now: unknown, put: (value: unknown) => void]> = {
    firstUse: [
      until < 0,
      (on) =>
        sheet.put(
          'client.expiryTime',
          on ? -(until > 0 ? Math.max(1, daysUntil(until)) : 30) * DAY : inDays(lengthOf(until)),
        ),
    ],
    renew: [
      kind,
      (to) =>
        set(
          { days: { reset: reset || 30 }, week: { resetWeekday: 1 }, month: { resetDay: 1 } }[
            to as string
          ] ?? {},
        ),
    ],
    renewDays: [reset, (v) => set({ reset: between(v, 1, 36500) })],
    renewWeekday: [resetWeekday, (v) => set({ resetWeekday: v })],
    renewDate: [resetDay, (v) => set({ resetDay: between(v, 1, 31) })],
    zeroOn: [
      n('trafficResetDay') || 1,
      (v) => sheet.put('client.trafficResetDay', between(v, 1, 31)),
    ],
  };
  const read = (key: string, from: Sheet['get']) => (key in words ? words[key][0] : from(key));
  return {
    ...sheet,
    kind,
    get: (key) => read(key, sheet.get),
    was: (key) => read(key, sheet.was),
    put: (key, value) => (key in words ? words[key][1](value) : sheet.put(key, value)),
  };
}

/** What will happen, worked out by the server: it knows its calendar and its time zone. */
function What({ sheet, done }: { sheet: Sheet; done: number }) {
  const n = (key: string) => Number(sheet.get(`client.${key}`)) || 0;
  const ask = useSettled(
    JSON.stringify({
      expiryTime: n('expiryTime'),
      reset: n('reset'),
      resetDay: n('resetDay'),
      resetWeekday: n('resetWeekday'),
      resetMax: n('resetMax'),
      resetCount: done,
    }),
  );
  const { data } = useQuery({
    queryKey: ['clients', 'renewalPreview', ask],
    queryFn: async () =>
      ClientRenewalPreviewSchema.parse(await json('/clients/renewalPreview', JSON.parse(ask))),
    placeholderData: (old) => old,
    retry: false,
  });
  if (n('expiryTime') < 0) {
    return (
      <Note>
        {L(
          '有效期自首次连接起算，到期后自动续期',
          'Starts on the first connection and renews when it expires',
        )}
      </Note>
    );
  }
  if (!n('expiryTime')) {
    const first = data?.suggestedExpiryTime || inDays(n('reset') || 1);
    return (
      <Note>
        {L('自动续期需要先设置到期时间', 'Auto-renewal needs an expiry date')}{' '}
        <Act onPress={() => sheet.put('client.expiryTime', first)}>
          {L(`设为 ${day(first)}`, `Set to ${day(first)}`)}
        </Act>
      </Note>
    );
  }
  if (!data) return null;
  if (!data.canRenew) {
    return (
      <Note>
        {L('续期次数已用完，到期后停用', 'No renewals left. The user is cut off at expiry.')}
      </Note>
    );
  }
  const [at, next] = [Date.parse(data.renewAt), Date.parse(data.nextExpiry)];
  return (
    <Note>
      {L(`将于 ${day(at)} 自动续期至 ${day(next)}`, `Renews on ${day(at)}, until ${day(next)}`)}
    </Note>
  );
}

/** `done` is how often it has renewed so far; someone new has no such number. */
export function Renewal({ sheet, done }: { sheet: Sheet; done?: number }) {
  const plan = renewalOf(sheet);
  const rows: Rows = [
    ['firstUse', 'sw', ['首次连接后开始计时', 'Start on first connection'], false],
    ['renew', 'pick', ['自动续期', 'Auto-renew'], 'none', null, PLANS],
    [
      'renewDays',
      'num.day',
      ['续期周期', 'Renew every'],
      0,
      null,
      null,
      ['renew', (v: string) => v === 'days'],
    ],
    [
      'renewWeekday',
      'pick',
      ['续期日', 'Renews on'],
      1,
      null,
      WEEKDAYS,
      ['renew', (v: string) => v === 'week'],
    ],
    [
      'renewDate',
      'num.date',
      ['续期日期', 'Renews on day'],
      1,
      null,
      null,
      ['renew', (v: string) => v === 'month'],
    ],
    [
      'client.resetMax',
      'num.times',
      ['续期次数上限', 'Max renewals'],
      '',
      done === undefined
        ? null
        : done
          ? [`已续期 ${done}${NB}次`, `Renewed ${done} ${done === 1 ? 'time' : 'times'} so far`]
          : ['尚未续期', 'Not renewed yet'],
      ['不限', 'No limit'],
      ['renew', (v: string) => v !== 'none'],
    ],
  ];
  return (
    <>
      <Form sheet={plan} rows={rows} />
      {plan.kind !== 'none' && <What sheet={sheet} done={done ?? 0} />}
      <Form
        sheet={plan}
        rows={[
          [
            'zeroOn',
            'num.date',
            ['每月流量重置日', 'Monthly reset day'],
            1,
            null,
            null,
            ['client.trafficReset', (v: string) => v === 'monthly'],
          ],
        ]}
      />
    </>
  );
}
