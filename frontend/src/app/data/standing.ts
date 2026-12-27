import { coreDown, isDown, nodeName, useNodes } from './nodes';
import type { Entry } from './entries';
import { useStatus } from './server';

/** Why nobody gets in right now: out of data, expired, paused, its server gone, its core stopped. */
export type Standing = '' | 'spent' | 'ended' | 'off' | 'lost' | 'halted';

export function useStanding(): (e: Entry) => { why: Standing; where?: string } {
  const { all } = useNodes();
  const { status, fetched } = useStatus();
  return (e) => {
    if (e.total > 0 && e.up + e.down >= e.total) return { why: 'spent' };
    if (e.expiryTime > 0 && e.expiryTime <= new Date().getTime()) return { why: 'ended' };
    if (!e.enable) return { why: 'off' };
    if (!e.nodeId) {
      const stopped = fetched && status.uptime && status.xray.state !== 'running';
      return { why: stopped ? 'halted' : '' };
    }
    const node = all.find((n) => n.id === e.nodeId);
    if (!node) return { why: '' };
    return {
      why: isDown(node) ? 'lost' : coreDown(node) ? 'halted' : '',
      where: nodeName(node),
    };
  };
}
