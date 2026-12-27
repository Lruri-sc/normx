import { useQuery } from '@tanstack/react-query';

import { queryClient } from '@/queryClient';

import { post } from '../api';
import { useCore } from './core';
import { groupsIn } from './exits';

/** What a group is doing right now, as the core sees it. */
export interface GroupNow {
  running: boolean;
  /** Fixed on this one until the core restarts. */
  override: string;
  selected: string[] | null;
}
const KEY = ['xray', 'groups'];

export function useGroupsNow(): Record<string, GroupNow> {
  const { data: core } = useCore();
  const tags = core ? groupsIn(core.xraySetting).map((g) => g.tag) : [];
  const { data = {} } = useQuery({
    queryKey: [...KEY, tags.join(',')],
    queryFn: () => post<Record<string, GroupNow>>('/xray/balancerStatus', { tags: tags.join(',') }),
    enabled: tags.length > 0,
    refetchInterval: 5000,
  });
  return data;
}
/** Which exit it uses at the moment. Several mean that every connection picks its own. */
export const leaderOf = (now?: GroupNow) =>
  now?.override || (now?.selected?.length === 1 ? now.selected[0] : '');

/** Keeps to one exit, or chooses by itself again. */
export async function pinGroup(tag: string, target: string) {
  await post('/xray/balancerOverride', { tag, target });
  await queryClient.invalidateQueries({ queryKey: KEY });
}
