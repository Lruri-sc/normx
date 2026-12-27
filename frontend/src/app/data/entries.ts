import { useQuery } from '@tanstack/react-query';

import { keys } from '@/api/queryKeys';
import { SlimInboundListSchema } from '@/schemas/inbound';
import { queryClient } from '@/queryClient';
import { parseMsg } from '@/utils/zodValidate';
import { HttpUtil } from '@/utils';

import { Refused } from '../api';
import { entryName } from './protocols';

/** One inbound as the list sends it: its settings are still JSON text. */
export interface Entry {
  id: number;
  protocol: string;
  remark: string;
  tag: string;
  port: number;
  listen: string;
  shareAddr?: string;
  shareAddrStrategy?: string;
  enable: boolean;
  up: number;
  down: number;
  total: number;
  expiryTime: number;
  nodeId?: number | null;
  settings: string;
  streamSettings: string;
  originNodeGuid?: string;
  subSortIndex?: number;
  excludeFromSub?: boolean;
  clientStats?: { email: string; up: number; down: number; enable?: boolean }[] | null;
  fallbackParent?: { masterId: number; path?: string } | null;
}

async function fetchEntries(): Promise<Entry[]> {
  const msg = await HttpUtil.get('/panel/api/inbounds/list/slim');
  if (!msg?.success) throw new Refused(msg?.reason);
  const { obj } = parseMsg(msg, SlimInboundListSchema, 'inbounds/list/slim');
  return (obj ?? []) as unknown as Entry[];
}
/** Rules name an entrance by its tag; people know it by its name. */
export function nameByTag(entries: readonly Entry[], tag: string): string {
  const e = entries.find((one) => one.tag === tag);
  return e ? entryName(e) : tag;
}
export const entriesQuery = { queryKey: keys.inbounds.slim(), queryFn: fetchEntries };
export const useEntries = () => useQuery(entriesQuery);
export const refreshEntries = () =>
  queryClient.invalidateQueries({ queryKey: keys.inbounds.root() });
