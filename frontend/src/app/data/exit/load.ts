import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';

import { keys } from '@/api/queryKeys';
import { queryClient } from '@/queryClient';
import { resolveLoopbackFallback } from '@/lib/xray/balancer-loopback';
import { OpenVPNStatusMapSchema } from '@/schemas/xray';
import type { OpenVPNPreflightReport } from '@/generated/types';

import { get, json, post } from '../../api';
import { L } from '../../ui/lang';
import { useDraft } from '../../ui/sheet';
import type { Sheet } from '../../ui/sheet';
import { useCore } from '../core';
import type { Template } from '../core';
import { exitName, outboundsIn } from '../exits';
import type { Exit, Group, Net } from '../exits';
import { many, ruleName, rulesIn, targetOf } from '../rules';
import type { Rule } from '../rules';
import { docOf, viaOf } from './model';
import type { ExitDoc } from './model';
import { saverOf } from './save';

/** A draft of one exit. It is laid over whatever the server has at the moment it is applied. */
export function useExitSheet(x: Exit): Sheet<ExitDoc> | null {
  const { data } = useCore();
  const saved =
    data &&
    outboundsIn(data.xraySetting).find((raw, i) => (x.tag ? raw.tag === x.tag : `@${i}` === x.id));
  const base = useMemo(() => saved && docOf(saved), [saved]);
  const save = useMemo(() => saverOf(x.id), [x.id]);
  const name = exitName(x);
  return useDraft(`exit:${x.id}`, base, { name: L(`出站“${name}”`, `Outbound “${name}”`), save });
}

export interface Uses {
  rules: string[];
  groups: string[];
  /** Others that connect through it. */
  exits: string[];
}
/** Who sends traffic there. A rule that is switched off does not. */
export function usesOf(
  xray: Template,
  net: Net,
  tag: string,
  entryOf?: (tag: string) => string,
): Uses {
  const on = (rule: Rule) => rule.enabled !== false;
  const isMember = net.byTag(tag)?.from !== 'group';
  return {
    rules: rulesIn(xray)
      .filter((r) => tag && targetOf(r) === tag && on(r))
      .map((r) => ruleName(r, entryOf)),
    groups: net.exits
      .filter((g) => g.from === 'group' && g.tag !== tag)
      .filter((g) => {
        const { selector, fallbackTag = '' } = g.raw as Group;
        return (
          resolveLoopbackFallback(xray, fallbackTag) === tag ||
          (isMember && many(selector).some((start) => start && tag.startsWith(start)))
        );
      })
      .map(exitName),
    exits: net.exits.filter((o) => tag && viaOf(o.raw) === tag).map(exitName),
  };
}

export type TunnelState =
  | 'disabled'
  | 'notApplied'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error';
export function useTunnel(tag: string): { state: TunnelState; error?: string } | undefined {
  const { data } = useQuery({
    queryKey: keys.xray.openvpnStatus(),
    queryFn: async () => OpenVPNStatusMapSchema.parse((await get('/xray/openvpnStatus')) ?? {}),
    refetchInterval: 5000,
  });
  return data && (data[tag] ?? { state: 'notApplied' });
}
export async function reconnect(tag: string) {
  await post('/xray/reconnectOpenVPN', { tag });
  await queryClient.invalidateQueries({ queryKey: keys.xray.openvpnStatus() });
}
export interface Profile {
  profile: string;
  username: string;
  password: string;
  serverName?: string;
}
/** Read by the same parser that will run it. */
export const inspect = (profile: Profile) =>
  json<OpenVPNPreflightReport>('/xray/openvpnPreflight', profile);
