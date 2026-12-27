import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';

import { keys } from '@/api/queryKeys';
import { SharedRoutingSchema } from '@/generated/zod';
import type { XraySaved } from '@/generated/zod';
import { fetchXrayConfig } from '@/api/xray-config';
import type { XraySettingsValue } from '@/api/xray-config';
import { queryClient } from '@/queryClient';

import { act, get, json, post, undoable, why } from '../api';
import { L } from '../ui/lang';
import { same } from '../ui/path';
import type { Json } from '../ui/path';
import { Done, isChanged, useDraft } from '../ui/sheet';
import type { Saved, Sheet } from '../ui/sheet';
import { tell } from '../ui/view';
import { newTroubles } from './core-check';
import { absentFiles } from './geo';
import { refreshNodes, useNodes } from './nodes';
import { patternsIn, patternTroubles } from './patterns';

export type Template = XraySettingsValue;
/** The rules other servers run ahead of their own, and which servers those are. */
export interface Shared {
  rules: Json[];
  nodeIds: number[];
}
/** Everything saved together with the Xray template. */
export interface CoreDoc {
  xray: Template;
  testUrl: string;
  shared: Shared;
}

const coreQuery = {
  queryKey: keys.xray.config(),
  queryFn: fetchXrayConfig,
  staleTime: Infinity,
};
export const useCore = () => useQuery(coreQuery);
const sharedQuery = {
  queryKey: keys.nodes.routing(),
  queryFn: async () => {
    const { rules, hash, nodeIds } = SharedRoutingSchema.parse(await get('/nodes/routing'));
    return { rules: (Array.isArray(rules) ? rules : []) as Json[], hash, nodeIds };
  },
  staleTime: Infinity,
};
/** Nothing to ask for while this is the only server. */
export function useShared() {
  const { nodes } = useNodes();
  return useQuery({ ...sharedQuery, enabled: nodes.length > 0 });
}
const ALONE: Shared = { rules: [], nodeIds: [] };
/** For a server that has only just been connected, before its page has anything to edit. */
export async function follow(id: number) {
  const { rules, nodeIds } = await queryClient.fetchQuery({ ...sharedQuery, staleTime: 0 });
  await json('/nodes/routing', { rules, nodeIds: [...nodeIds.filter((n) => n !== id), id] });
  await refreshNodes();
}

export const refreshCore = () =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: keys.xray.config() }),
    queryClient.invalidateQueries({ queryKey: keys.nodes.routing() }),
    queryClient.invalidateQueries({ queryKey: keys.server.status() }),
  ]);

type Loaded = Awaited<ReturnType<typeof fetchXrayConfig>>;
const docOf = (data: Loaded, shared: Shared = ALONE): CoreDoc => ({
  xray: data.xraySetting,
  testUrl: data.outboundTestUrl ?? '',
  shared: { rules: shared.rules, nodeIds: shared.nodeIds },
});
/** Says whether it has to wait: a list the panel can fetch itself is fetched first. */
async function send(next: CoreDoc, base: CoreDoc): Promise<boolean> {
  let waits = false;
  if (!same(next.xray, base.xray) || next.testUrl !== base.testUrl) {
    const saved = await post<XraySaved | null>(
      '/xray/update',
      { xraySetting: JSON.stringify(next.xray, null, 2), outboundTestUrl: next.testUrl },
      { timeout: 6e4 },
    );
    waits = saved?.downloading ?? false;
  }
  if (!same(next.shared, base.shared)) {
    await json('/nodes/routing', next.shared);
    await refreshNodes();
  }
  await refreshCore();
  return waits;
}
const onceFetched = () =>
  L('Geo 数据下载完成后生效', 'It takes effect once the geo data has downloaded');
/** Read afresh: subscriptions, address rotation and other windows change it too. */
export async function readCore(): Promise<CoreDoc> {
  const data = await queryClient.fetchQuery({ ...coreQuery, staleTime: 0 });
  const known = queryClient.getQueryData(sharedQuery.queryKey);
  return docOf(data, known ? await queryClient.fetchQuery(sharedQuery) : undefined);
}
const save = async (next: CoreDoc, base: CoreDoc): Promise<Saved> => {
  const bad = newTroubles(next, base);
  if (Object.keys(bad).length) return bad;
  try {
    const unreadable = await patternTroubles(patternsIn(next.xray), patternsIn(base.xray));
    if (Object.keys(unreadable).length) return unreadable;
    const absent = await absentFiles(next.xray, base.xray);
    if (Object.keys(absent).length) return absent;
    return (await send(next, base)) ? new Done(L('已保存，', 'Saved. ') + onceFetched()) : true;
  } catch (e) {
    return why(e);
  }
};
export function useCoreSheet(): Sheet<CoreDoc> | null {
  const { data } = useCore();
  const { data: shared } = useShared();
  const base = useMemo(() => data && docOf(data, shared), [data, shared]);
  return useDraft('core', base, {
    name: L('Xray 配置', 'Xray configuration'),
    save,
    fresh: readCore,
    first: true,
  });
}

export interface Amended {
  back: () => Promise<void>;
  /** Saved, but waiting for a file to download before it takes effect. */
  waits: boolean;
}
/** What is saved right now with one thing changed, and the way back. */
export async function amend(change: (doc: CoreDoc) => void): Promise<Amended> {
  const before = await readCore();
  const after = structuredClone(before);
  change(after);
  const [wrong] = Object.values(newTroubles(after, before));
  if (wrong) throw new Error(wrong);
  const waits = await send(after, before);
  const settled = await readCore();
  const back = async () => {
    const now = await readCore();
    if (!same(now, settled)) {
      throw new Error(
        L('配置已被再次修改，无法撤销', 'The configuration has changed since and can’t be undone'),
      );
    }
    await send(before, now);
  };
  return { back, waits };
}
/** Something outside the template that belongs to the same press. */
export interface Also {
  run: () => Promise<unknown>;
  back: () => Promise<unknown>;
}
/** A press takes effect at once and can be taken back. While something is still unsaved it
 *  joins that instead, or the two would write over each other. */
export function usePress() {
  const sheet = useCoreSheet();
  return async (
    id: string,
    change: (doc: CoreDoc) => void,
    text: string,
    also?: Also,
  ): Promise<boolean> => {
    if (isChanged('core')) {
      const { ok } = await act(id, async () => {
        // Tried on a copy first: what cannot be done says so now, not when it is applied.
        if (sheet) change(structuredClone(sheet.now));
        await also?.run();
      });
      if (!ok) return false;
      sheet?.edit(`${id}:${new Date().getTime()}`, (now: CoreDoc) => {
        const next = structuredClone(now);
        change(next);
        return next;
      });
      tell(L('已加入待应用的更改', 'Added to your unapplied changes'));
      return true;
    }
    let done: Amended | undefined;
    return undoable(
      id,
      async () => {
        done = await amend(change);
        await also?.run();
      },
      () => (done?.waits ? `${text}${L('', ' ')}${onceFetched()}` : text),
      async () => {
        await done?.back();
        await also?.back();
      },
    );
  };
}
/** What Xray was actually given: the template plus every entrance and its users. */
export const useRunning = (on: boolean) =>
  useQuery({
    queryKey: ['server', 'runningConfig'],
    queryFn: () => get<unknown>('/server/getConfigJson'),
    enabled: on,
    staleTime: 0,
  });
export const defaultTemplate = () => get<Template>('/setting/getDefaultJsonConfig');

export interface Probe {
  tag: string;
  alive: boolean;
  delay: number;
  lastSeenTime: number;
  lastTryTime: number;
}
export function useProbes(): Probe[] {
  const { observatory, burstObservatory } = useCore().data?.xraySetting ?? {};
  const watches = Boolean(observatory || burstObservatory);
  const { data = [] } = useQuery({
    queryKey: ['server', 'observatory'],
    queryFn: async () => (await get<Probe[] | null>('/server/xrayObservatory')) ?? [],
    refetchInterval: 5000,
    enabled: watches,
  });
  return watches ? data : [];
}
export const useMetricsState = () =>
  useQuery({
    queryKey: ['server', 'metricsState'],
    queryFn: () =>
      get<{ enabled: boolean; listen: string; reason: string }>('/server/xrayMetricsState'),
    refetchInterval: 1e4,
  });
