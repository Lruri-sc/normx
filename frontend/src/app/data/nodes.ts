import { useQuery } from '@tanstack/react-query';

import { keys } from '@/api/queryKeys';
import { defaultSettingsQuery } from '@/api/queries/defaultSettings';
import { nodeOverviewQuery, useNodeOverviewQuery } from '@/api/queries/useNodesQuery';
import type { NodeRecord } from '@/api/queries/useNodesQuery';
import { queryClient } from '@/queryClient';

import { json, post, Refused } from '../api';
import { plain } from '../reason';
import { ago, lasting } from '../ui/format';
import { L } from '../ui/lang';

export type { NodeRecord };
export type Channel = 'preserve' | 'stable' | 'dev';

export function useDefaults() {
  return useQuery(defaultSettingsQuery).data ?? {};
}
/** What this machine is called: the name it was given, or plainly what it is. */
export function useHere(): string {
  const { serverName } = useDefaults();
  return (serverName as string) || L('本机', 'This server');
}
/** The same in the middle of a sentence, where a plain English noun takes no capital. */
export const midway = (here: string) => (here === 'This server' ? 'this server' : here);

export const nodeName = (n: Pick<NodeRecord, 'name' | 'address'>) => n.name || n.address || '';
export const isDown = (n: NodeRecord) => n.enable !== false && n.status === 'offline';
export const coreDown = (n: NodeRecord) =>
  n.status === 'online' && Boolean(n.xrayState) && n.xrayState !== 'running';

/** What a server is doing, in a few words, and whether that is bad news. */
export function nodeNow(n: NodeRecord): readonly [text: string, bad: boolean] {
  if (!n.transitive && n.enable === false) return [L('已停用', 'Disabled'), false];
  if (n.status === 'offline') {
    const at = (n.lastHeartbeat ?? 0) * 1000;
    if (!at) return [L('从未连接', 'Never connected'), true];
    return [L(`${ago(at)}离线`, `Offline since ${ago(at).toLowerCase()}`), true];
  }
  if (n.status !== 'online') return [L('连接中…', 'Connecting…'), false];
  if (coreDown(n)) return [L('Xray 未运行', 'Xray isn’t running'), true];
  return [
    n.uptimeSecs
      ? L(`已运行 ${lasting(n.uptimeSecs)}`, `Up ${lasting(n.uptimeSecs)}`)
      : L('运行中', 'Running'),
    false,
  ];
}

/** Servers this panel looks after, without the ones that are only seen through another. */
export function useNodes() {
  const query = useNodeOverviewQuery();
  return {
    ...query,
    all: query.nodes,
    nodes: query.nodes.filter((n) => !n.transitive),
  };
}
export interface Server {
  /** 0 is this machine. */
  id: number;
  name: string;
  address: string;
  /** Whether something new can be put on it right now. */
  ready: boolean;
}
/** Every server an entrance can live on, this one first. */
export function useServers(): Server[] {
  const name = useHere();
  const { nodes } = useNodes();
  return [
    { id: 0, name, address: '', ready: true },
    ...nodes
      .filter((n) => n.enable !== false)
      .map((n) => ({
        id: n.id,
        name: nodeName(n),
        address: n.address ?? '',
        ready: n.status === 'online',
      })),
  ];
}
export const refreshNodes = () => queryClient.invalidateQueries({ queryKey: keys.nodes.root() });

export interface Probe {
  status: string;
  latencyMs: number;
  error?: string;
  xrayState?: string;
}
const OUTRUN = /newer heartbeat while probing/;
/** What it last said of itself, for when its own report came in while it was being asked. */
const reported = async (id: number): Promise<Probe> => {
  const { nodes } = await queryClient.fetchQuery({ ...nodeOverviewQuery, staleTime: 0 });
  const n = nodes.find((one) => one.id === id);
  return { status: n?.status ?? '', latencyMs: n?.latencyMs ?? 0, error: n?.lastError };
};
export const probeNode = async (id: number): Promise<Probe> => {
  const result = await post<Probe>(`/nodes/probe/${id}`).catch((error: unknown) => {
    if (error instanceof Refused && OUTRUN.test(error.raw)) return reported(id);
    throw error;
  });
  await refreshNodes();
  return { ...result, error: result.error && plain(result.error) };
};
/** What a server reports is a second or two old, so what it was just told to do shows up late. */
async function untilUp(id: number, tries = 6): Promise<void> {
  const now = await probeNode(id).catch(() => undefined);
  if (tries <= 1 || !now?.xrayState || now.xrayState === 'running') return;
  await new Promise((done) => window.setTimeout(done, 700));
  await untilUp(id, tries - 1);
}
export const restartNode = async (id: number, target: 'xray' | 'panel') => {
  await post(`/nodes/${target === 'xray' ? 'restartXray' : 'restartPanel'}/${id}`, undefined, {
    timeout: 12e3,
  });
  if (target === 'xray') await untilUp(id);
  else await refreshNodes();
};
export const updateNodes = async (ids: number[], channel: Channel) => {
  const answers = await json<{ id: number; name?: string; ok: boolean; error?: string }[]>(
    '/nodes/updatePanel',
    { ids, channel },
  );
  const wrong = answers.find((a) => !a.ok);
  if (wrong) throw new Refused(wrong.error, wrong.name ?? String(wrong.id));
  await refreshNodes();
};
