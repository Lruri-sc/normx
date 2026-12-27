import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';

import { keys } from '@/api/queryKeys';
import { queryClient } from '@/queryClient';
import type { SubBalancer, SubBalancerProblem, SubBalancerStrategy } from '@/schemas/subBalancer';

import { get, post, why } from '../api';
import { L, NB } from '../ui/lang';
import { same } from '../ui/path';
import { useDraft } from '../ui/sheet';
import type { Problems, Saved, Sheet } from '../ui/sheet';
import { secondsOf } from './exit/group';

/** One line in a subscription that stands for several entrances; the app picks among them. */
export interface Mix {
  id?: number;
  /** Only until the server has given it an id. */
  key?: string;
  remark: string;
  strategy: SubBalancerStrategy;
  inboundIds: number[];
  /** By `w` and the entrance’s id. Lower is picked more often; blank counts as 1. */
  weights: Record<string, number | ''>;
  url: string;
  /** Seconds. */
  every: number | '';
  sampling: number | '';
  sortOrder: number;
  enabled: boolean;
  problems?: SubBalancerProblem[];
}
interface Doc {
  mixes: Mix[];
}

let made = 0;
export const newMix = (inboundIds: number[], remark: string): Mix => {
  made += 1;
  return {
    key: `new${made}`,
    remark,
    strategy: 'leastPing',
    inboundIds,
    weights: {},
    url: '',
    every: '',
    sampling: '',
    sortOrder: 1,
    enabled: true,
  };
};
/** Only these two look at how the entrances do; the others go by turn or by chance. */
export const isWatching = (m: Pick<Mix, 'strategy'>) =>
  m.strategy === 'leastPing' || m.strategy === 'leastLoad';

const mixOf = (b: SubBalancer): Mix => ({
  id: b.id,
  remark: b.remark,
  strategy: b.strategy,
  inboundIds: b.inboundIds,
  weights: Object.fromEntries(
    Object.entries(b.memberWeights ?? {}).map(([id, weight]) => [`w${id}`, weight]),
  ),
  url: b.observatory?.destination ?? '',
  every: secondsOf(b.observatory?.interval) ?? '',
  sampling: b.observatory?.sampling || '',
  sortOrder: b.sortOrder,
  enabled: b.enabled,
  problems: b.problems,
});
/** The server replaces the whole row, so what does not apply is left out and thereby cleared. */
export function bodyOf(m: Mix) {
  const weights = Object.fromEntries(
    m.inboundIds
      .map((id) => [id, Number(m.weights[`w${id}`] || 1)] as const)
      .filter(([, weight]) => weight !== 1),
  );
  const watch = {
    ...(m.url.trim() && { destination: m.url.trim() }),
    ...(m.every && { interval: `${m.every}s` }),
    ...(m.sampling && { sampling: m.sampling }),
  };
  return {
    remark: m.remark.trim(),
    strategy: m.strategy,
    inboundIds: m.inboundIds,
    sortOrder: m.sortOrder,
    enabled: m.enabled,
    ...(m.strategy === 'leastLoad' &&
      Object.keys(weights).length > 0 && { memberWeights: JSON.stringify(weights) }),
    ...(isWatching(m) && Object.keys(watch).length > 0 && { observatory: JSON.stringify(watch) }),
  };
}

export function mixTroubles(mixes: Mix[]): Problems {
  const bad: Problems = {};
  mixes.forEach((m, i) => {
    const mark = (key: string, text: string | false) => {
      if (text) bad[`mixes.${i}.${key}`] ??= text;
    };
    mark(
      'remark',
      !m.remark.trim() &&
        L('请填写名称，将显示在客户端中', 'Name is required. It’s shown in clients.'),
    );
    mark('remark', [...m.remark].length > 256 && L('内容过长', 'Too long'));
    mark(
      'inboundIds',
      !m.inboundIds.length && L('至少选择一个入站', 'Select at least one inbound'),
    );
    mark(
      'sortOrder',
      !(Number.isInteger(m.sortOrder) && m.sortOrder >= 1) &&
        L(`请输入不小于 1${NB}的整数`, 'Enter a whole number, 1 or more'),
    );
    if (m.strategy === 'leastLoad') {
      for (const id of m.inboundIds) {
        const weight = m.weights[`w${id}`];
        mark(
          `weights.w${id}`,
          Boolean(weight) && !(Number(weight) > 0) && L('必须大于 0', 'Must be greater than 0'),
        );
      }
    }
    if (!isWatching(m)) return;
    mark(
      'url',
      Boolean(m.url.trim()) &&
        !/^https?:\/\/[^\s/]+/i.test(m.url.trim()) &&
        L('请输入以 https:// 开头的完整 URL', 'Enter a full URL, starting with https://'),
    );
    mark(
      'every',
      Boolean(m.every) &&
        Number(m.every) < 60 &&
        L(`间隔不能小于 60${NB}秒`, 'At least 60 seconds'),
    );
    mark(
      'sampling',
      Boolean(m.sampling) &&
        !(Number.isInteger(m.sampling) && Number(m.sampling) >= 1 && Number(m.sampling) <= 1000) &&
        L(`请输入 1 到 1000${NB}之间的整数`, 'Enter a whole number from 1 to 1000'),
    );
  });
  return bad;
}

const mixesQuery = {
  queryKey: keys.subBalancers.list(),
  queryFn: async () => (await get<SubBalancer[] | null>('/sub-balancers')) ?? [],
};
export const useMixes = () => useQuery(mixesQuery);
const refresh = () => queryClient.invalidateQueries({ queryKey: keys.subBalancers.root() });

/** Added already when a later step failed: a second try must not add it again. */
const added = new Map<string, number>();
async function add(m: Mix) {
  const known = m.key && added.get(m.key);
  if (known) {
    await post(`/sub-balancers/${known}`, bodyOf(m));
    return;
  }
  const { id } = await post<{ id: number }>('/sub-balancers', bodyOf(m));
  if (m.key) added.set(m.key, id);
}
async function save({ mixes }: Doc, { mixes: base }: Doc): Promise<Saved> {
  const bad = mixTroubles(mixes);
  if (Object.keys(bad).length) return bad;
  try {
    for (const old of base.filter((b) => !mixes.some((m) => m.id === b.id))) {
      await post(`/sub-balancers/${old.id}/del`);
    }
    for (const m of mixes) {
      const old = base.find((b) => b.id === m.id && m.id !== undefined);
      if (!old) await add(m);
      else if (!same(bodyOf(m), bodyOf(old))) await post(`/sub-balancers/${m.id}`, bodyOf(m));
    }
  } catch (e) {
    return why(e);
  } finally {
    await refresh();
  }
  return true;
}
export function useMixSheet(): Sheet<Doc> | null {
  const { data } = useMixes();
  const base = useMemo(() => data && { mixes: data.map(mixOf) }, [data]);
  return useDraft('mixes', base, { name: L('订阅负载均衡', 'Subscription balancers'), save });
}
