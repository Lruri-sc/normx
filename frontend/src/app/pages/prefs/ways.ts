import { useCoreSheet } from '../../data/core';
import { exitName, netOf, protocolOf, useOutside } from '../../data/exits';
import type { Option } from '../../ui/form';

/** Exits and groups the panel's own connections can leave through. */
export function useWays(): Option[] {
  const core = useCoreSheet();
  const outside = useOutside();
  if (!core) return [];
  return netOf(core.now.xray, outside)
    .exits.filter((x) => x.tag && x.from !== 'back' && protocolOf(x.raw) !== 'blackhole')
    .map((x) => [x.tag, [exitName(x), exitName(x)]]);
}
