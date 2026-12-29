import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { HttpUtil } from '@/utils';
import { parseMsg } from '@/utils/zodValidate';
import { Status } from '@/models/status';
import { StatusSchema } from '@/schemas/status';
import { keys } from '@/api/queryKeys';

async function fetchStatus(): Promise<Status> {
  const msg = await HttpUtil.get('/panel/api/server/status');
  if (!msg?.success) throw new Error(msg?.reason || 'Failed to fetch status');
  const validated = parseMsg(msg, StatusSchema, 'server/status');
  return new Status(validated.obj);
}

export const statusQuery = { queryKey: keys.server.status(), queryFn: fetchStatus };
/** Asked for again and again, for as long as somebody is looking. */
export const liveStatus = {
  ...statusQuery,
  refetchInterval: 2000,
  refetchIntervalInBackground: false,
  staleTime: 0,
};

export function useStatusQuery() {
  const query = useQuery(liveStatus);

  const status = useMemo(() => query.data ?? new Status(), [query.data]);
  const refresh = async () => {
    await query.refetch();
  };

  return {
    status,
    fetched: query.data !== undefined || query.isError,
    fetchError: query.error ? (query.error as Error).message : '',
    refresh,
  };
}
