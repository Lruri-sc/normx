import { queryOptions, useQuery } from '@tanstack/react-query';

import { HttpUtil } from '@/utils';
import { NodeOverviewSchema } from '@/schemas/node';
import type { NodeRecord } from '@/schemas/node';
import { keys } from '@/api/queryKeys';

export type { NodeRecord };

async function fetchNodeOverview() {
  const msg = await HttpUtil.get('/panel/api/nodes/overview');
  if (!msg.success || msg.obj == null)
    throw new Error(msg.reason || 'Failed to fetch node overview');
  return NodeOverviewSchema.parse(msg.obj);
}

const emptyNodes: NodeRecord[] = [];

export const nodeOverviewQuery = queryOptions({
  queryKey: keys.nodes.overview(),
  queryFn: fetchNodeOverview,
});

export function useNodeOverviewQuery() {
  const query = useQuery({ ...nodeOverviewQuery, refetchInterval: 5_000 });
  return {
    nodes: query.data?.nodes ?? emptyNodes,
    fleet: query.data?.fleet,
    nodesUpdatedAt: query.dataUpdatedAt,
    loading: query.isFetching,
    fetched: query.data !== undefined || query.isError,
    fetchError: query.isLoadingError ? query.error.message : '',
    refreshError: query.isRefetchError ? query.error.message : '',
    refetch: query.refetch,
  };
}
