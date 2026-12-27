import { useState } from 'react';

import type { ClientChangeInfo, ClientTrafficWindowInfo } from '@/lib/clients/usage-history';

import { useHere } from '../../data/nodes';
import { usedOf, useHistoryOf } from '../../data/people';
import type { Person, Seen } from '../../data/people';
import { amount, day } from '../../ui/format';
import { join, L, NB, T } from '../../ui/lang';
import { Act, Acts, Bars, Fact, Facts, Line, Note, Spec, Word } from '../../ui/parts';
import type { Sheet } from '../../ui/sheet';
import { WEEKDAYS } from './renewal';
import { lengthOf, PeriodSlot, RESETS } from './terms';

const PERIODS = 5;
const months =
  'January February March April May June July August September October November December';
/** A period that ran the whole month carries the month's name, any other one its last day. */
function periodName({ at, reason }: ClientTrafficWindowInfo, monthly: boolean): string {
  if (reason === 'earlier') return L('更早', 'Earlier');
  const end = new Date(at);
  if (!monthly || end.getDate() !== 1) return L(`截至 ${day(end)}`, `To ${day(end)}`);
  const month = (end.getMonth() + 11) % 12;
  return L(`${month + 1}${NB}月`, months.split(' ')[month]);
}

export function Usage({ p, sheet, state }: { p: Person; sheet: Sheet; state: Seen }) {
  const { data } = useHistoryOf(p.email);
  const here = useHere();
  const used = usedOf(p);
  const quota = Number(sheet.get('client.totalGB')) || 0;
  const period = String(sheet.get('client.trafficReset') || 'never');
  const past = data?.windows.slice(0, PERIODS) ?? [];
  const lifetime = data ? data.lifetimeUp + data.lifetimeDown : used;
  const away = (data?.nodes ?? []).filter((n) => n.up + n.down > 0);
  const rest = used - away.reduce((sum, n) => sum + n.up + n.down, 0);
  const shares = [
    ...(rest > 0 ? [`${here} ${amount(rest)}`] : []),
    ...away.map((n) => `${n.nodeName} ${amount(n.up + n.down)}`),
  ];
  return (
    <Spec title={L('用量', 'Usage')}>
      <Facts>
        <Fact name={L('本周期', 'This period')}>{amount(used)}</Fact>
        {quota ? (
          <Fact name={L('剩余', 'Remaining')} tone={state.why === 'quota' ? 'warn' : undefined}>
            {amount(Math.max(0, quota - used))}
          </Fact>
        ) : (
          <Fact name={L('流量重置', 'Reset')}>
            <Word opens="period">{T(RESETS[period] ?? RESETS.never)}</Word>
          </Fact>
        )}
        <Fact name={L('上传', 'Upload')}>{amount(p.traffic?.up ?? 0)}</Fact>
        <Fact name={L('累计', 'All time')}>{amount(lifetime)}</Fact>
      </Facts>
      {!quota && <PeriodSlot sheet={sheet} names={RESETS} />}
      {past.length > 0 && (
        <Bars
          show={amount}
          rows={[
            [L('本周期', 'Now'), used],
            ...past.map((w): [string, number] => [
              periodName(w, period === 'monthly'),
              w.up + w.down,
            ]),
          ]}
        />
      )}
      {away.length > 0 && (
        <Note>
          {L('各服务器用量：', 'By server: ')}
          {join(...shares)}
        </Note>
      )}
    </Spec>
  );
}

const dated = (until: number) =>
  until > 0
    ? day(until)
    : L(`首次连接后 ${lengthOf(until)}${NB}天`, `${lengthOf(until)} days after first connection`);
const capped = (value: string, unit: string) =>
  Number(value) ? `${value}${unit}` : L('不限', 'no limit');
function plan(text: string) {
  const [first = '', on = ''] = text.split(':');
  const [days, date, week, max, zero = 'never'] = first.split('/');
  const renews = Number(date)
    ? L(`每月 ${date}${NB}日自动续期`, `renews on day ${date} of every month`)
    : Number(week)
      ? L(
          `每${T(WEEKDAYS[Number(week) - 1][1])}自动续期`,
          `renews every ${T(WEEKDAYS[Number(week) - 1][1])}`,
        )
      : Number(days)
        ? L(`每 ${days}${NB}天自动续期`, `renews every ${days} days`)
        : L('关闭自动续期', 'auto-renewal off');
  const times = Number(max)
    ? L(`续期次数上限 ${max}${NB}次`, `up to ${max} renewals`)
    : L('续期次数不限', 'unlimited renewals');
  const every = RESETS[zero] ?? RESETS.never;
  const zeroes =
    zero === 'never'
      ? L('关闭流量重置', 'traffic reset off')
      : zero === 'monthly'
        ? L(`每月 ${on}${NB}日重置流量`, `traffic resets on day ${on} of every month`)
        : L(`${T(every)}重置流量`, `traffic resets ${T(every).toLowerCase()}`);
  return { renews, times, zeroes };
}
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The log keeps raw values; what is shown is what happened. */
export function said({ field, oldValue: was, newValue: now, source }: ClientChangeInfo): string {
  const [from, to] = [Number(was) || 0, Number(now) || 0];
  const set: Record<string, () => string> = {
    name: () => L(`重命名，原名称 ${was}`, `Renamed from ${was}`),
    subId: () => L('更换订阅 ID', 'Subscription ID changed'),
    expiry() {
      if (!to) return L('到期时间改为永久', 'Expiry removed');
      if (source === 'auto-renew')
        return L(`自动续期至 ${dated(to)}`, `Renewed until ${dated(to)}`);
      if (to > 0 && from > 0 && to > from)
        return L(`续期至 ${dated(to)}`, `Extended until ${dated(to)}`);
      return L(`到期时间改为 ${dated(to)}`, `Expiry changed to ${dated(to)}`);
    },
    dataLimit() {
      if (!to) return L('流量上限改为不限', 'Data limit removed');
      return from
        ? L(
            `流量上限从 ${amount(from)} 改为 ${amount(to)}`,
            `Data limit changed from ${amount(from)} to ${amount(to)}`,
          )
        : L(`流量上限设为 ${amount(to)}`, `Data limit set to ${amount(to)}`);
    },
    enable: () => (now === 'true' ? L('启用', 'Enabled') : L('停用', 'Disabled')),
    limitIp: () => L(`IP 数量上限改为 ${capped(now, `${NB}个`)}`, `IP limit: ${capped(now, '')}`),
    limitHwid: () =>
      L(`设备数量上限改为 ${capped(now, `${NB}台`)}`, `Device limit: ${capped(now, '')}`),
    adTag: () => (now ? L('更改推广标签', 'Ad tag changed') : L('清除推广标签', 'Ad tag removed')),
    group: () =>
      now ? L(`分组改为 ${now}`, `Group set to ${now}`) : L('清除分组', 'Group removed'),
    renewalPlan() {
      const [a, b] = [plan(was), plan(now)];
      return capital(
        join(...(['renews', 'times', 'zeroes'] as const).map((k) => a[k] !== b[k] && b[k])),
      );
    },
  };
  return set[field]?.() ?? `${field}${L('：', ': ')}${was || '—'} → ${now || '—'}`;
}
const FEW = 6;
export function History({ p }: { p: Person }) {
  const { data } = useHistoryOf(p.email);
  const [all, setAll] = useState(false);
  const changes = data?.changes ?? [];
  const more = changes.length - FEW;
  const shown = all || more < 2 ? changes : changes.slice(0, FEW);
  return (
    <Spec title={L('更改记录', 'Change log')}>
      {shown.map((c) => (
        <Line
          key={c.id}
          name={said(c)}
          note={c.source === 'tgbot' && L('来自 Telegram 机器人', 'From the Telegram bot')}
          value={day(c.at)}
        />
      ))}
      {Boolean(p.createdAt) && shown.length === changes.length && (
        <Line name={L('创建', 'Created')} value={day(p.createdAt ?? 0)} />
      )}
      {shown.length < changes.length && (
        <Acts>
          <Act onPress={() => setAll(true)}>
            {L(`查看其余 ${more}${NB}条`, `Show ${more} more`)}
          </Act>
        </Acts>
      )}
    </Spec>
  );
}
