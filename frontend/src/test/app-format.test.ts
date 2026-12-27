import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  ago,
  amount,
  daysUntil,
  day,
  lasting,
  moment,
  percent,
  plain,
  speed,
  taste,
} from '@/app/ui/format';

const NB = '\u00A0';
const said = (text: string) => text.replaceAll(NB, ' ');
const at = (month: number, date: number, hour = 0, minute = 0, year = 2026) =>
  new Date(year, month - 1, date, hour, minute).getTime();

beforeEach(() => {
  vi.useFakeTimers({ now: at(6, 15, 10) });
});
afterEach(() => {
  vi.useRealTimers();
  taste.set({ unit: 'bytes', calendar: 'gregorian' });
});

describe('sizes', () => {
  it.each([
    [0, '0 B'],
    [1023, '1023 B'],
    [1536, '2 KB'],
    [1.5 * 1024 ** 2, '1.5 MB'],
    [100 * 1024 ** 3, '100 GB'],
    [12.34 * 1024 ** 3, '12.3 GB'],
    // Never four digits: 1000 MB is a gigabyte to anyone reading it.
    [1000 * 1024 ** 2, '0.98 GB'],
    [-5, '0 B'],
    [Number.NaN, '0 B'],
  ])('%d bytes: %s', (bytes, text) => {
    expect(said(amount(bytes))).toBe(text);
  });

  it('goes by thousands for bits, as carriers do', () => {
    expect(said(speed(1024 ** 2))).toBe('1.0 MB/s');
    taste.set({ unit: 'bits' });
    expect(said(speed(1e6 / 8))).toBe('1.0 Mbps');
  });

  it('shows a tenth of a percent only while it matters', () => {
    expect([0.4, 9.96, 42.4, 3].map((n) => plain(percent(n)))).toEqual([
      '0.4%',
      '10.0%',
      '42%',
      '3%',
    ]);
  });
});

describe('days', () => {
  // Beside a date the count has to agree with the calendar, whatever the hour.
  it('are counted on the calendar, not in lots of 24 hours', () => {
    expect(daysUntil(at(6, 16, 15))).toBe(1);
    expect(daysUntil(at(6, 16))).toBe(1);
    expect(daysUntil(at(6, 15, 23))).toBe(0);
    vi.setSystemTime(at(6, 15, 23, 59));
    expect(daysUntil(at(6, 18))).toBe(3);
  });

  it('are told by the hour today, by name yesterday, by number after that', () => {
    expect([at(6, 15, 9, 58), at(6, 15, 7), at(6, 14, 23), at(6, 12)].map(ago).map(said)).toEqual([
      '2 分钟前',
      '3 小时前',
      '昨天',
      '3 天前',
    ]);
    expect(ago(0)).toBe('从未连接');
  });

  it('say their year only when it is not obvious', () => {
    expect(said(day(at(7, 1)))).toBe('7 月 1 日');
    expect(said(day(at(7, 1, 0, 0, 2027)))).toBe('2027 年 7 月 1 日');
  });

  it('are left out for something of today', () => {
    expect(said(moment(at(6, 15, 8, 5)))).toBe('08:05');
    expect(said(moment(at(6, 14, 8, 5)))).toBe('6 月 14 日 08:05');
  });

  it.each([
    [59, '59 秒'],
    [3599, '59 分钟'],
    [172799, '47 小时'],
    [172800, '2 天'],
  ])('%d seconds: %s', (seconds, text) => {
    expect(said(lasting(seconds))).toBe(text);
  });
});
