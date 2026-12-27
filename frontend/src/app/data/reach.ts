import { useCore, useProbes } from './core';
import type { Template } from './core';
import { exitName, membersOf, netOf, useOutside, useTests } from './exits';
import type { Exit, Group, Net } from './exits';
import { L, list, post } from '../ui/lang';
import { ownRules, targetOf } from './rules';
import type { Numbered } from './rules';

/** Where each rule leads, and which of those places are known to be out of reach. */
export function useReach(net: Net, rules: Numbered[]) {
  const testOf = useTests();
  const probes = useProbes();
  /** The last test says so, or the core's own probes. */
  const isDead = (x: Exit): boolean => {
    if (x.from === 'group') {
      const { fallbackTag } = x.raw as Group;
      const all = membersOf(net, x.raw as Group);
      return all.length > 0 && !fallbackTag && all.every(isDead);
    }
    const { result } = testOf(x.raw) ?? {};
    if (result) return !result.success;
    const probe = probes.find((p) => p.tag === x.tag);
    return Boolean(probe && probe.lastTryTime > 0 && !probe.alive);
  };
  const leads = (r: Numbered) => {
    const x = net.byTag(targetOf(r.rule));
    return x && net.works(r.rule) && net.runs(x) ? x : undefined;
  };
  const used = [...rules.map(leads), net.rest].filter((x): x is Exit => Boolean(x));
  return {
    isDead,
    leads,
    /** The ones that traffic is sent to. */
    dead: [...new Set(used.filter(isDead).map(exitName))],
  };
}

/** The same title wherever it is said. */
export const outOfReach = (names: string[]) =>
  L(
    `${list(names)}${post(names.at(-1) ?? '')}不可用`,
    `${list(names)} ${names.length > 1 ? 'are' : 'is'} unavailable`,
  );
/** For the pages that show no exits, but would be wrong to say that all is well. */
export function useDeadExits(): string[] {
  const xray: Template = useCore().data?.xraySetting ?? {};
  return useReach(netOf(xray, useOutside()), ownRules(xray)).dead;
}
