import {
  isOutboundDisabled,
  runningOutbounds,
  resolveOutboundAvailability,
  switchOutboundOn,
} from '@/lib/xray/outbound-availability';
import { cleanupOrphanedBalancerLoopbacks } from '@/lib/xray/balancer-loopback';
import { applyBalancerDeletion, applyOutboundsDeletion } from '@/lib/xray/reference-cleanup';

import { L } from '../ui/lang';
import type { CoreDoc } from './core';
import { groupsIn, isLoopback, outboundsIn } from './exits';
import type { Exit, Outside } from './exits';
import { changeRule, rulesIn, twinOf } from './rules';

/** Whatever happens to a rule here happens to its copy for the other servers as well. */
export function withTwins(doc: CoreDoc, run: () => void) {
  const pairs = rulesIn(doc.xray)
    .map((rule) => [rule, twinOf(doc, rule)] as const)
    .filter(([, at]) => at >= 0);
  run();
  const left = rulesIn(doc.xray);
  const gone = new Set<number>();
  for (const [rule, at] of pairs) {
    if (left.includes(rule)) doc.shared.rules[at] = structuredClone(rule);
    else gone.add(at);
  }
  doc.shared.rules = doc.shared.rules.filter((_, i) => !gone.has(i));
}

/** Without a way out the core drops everything, so the last one stays. */
function mustLeave(doc: CoreDoc, outside: Outside) {
  const own = outboundsIn(doc.xray);
  const running = [
    ...runningOutbounds(own, resolveOutboundAvailability(doc.xray, outside)).filter(
      (o) => !isLoopback(String(o.tag ?? '')),
    ),
    ...outside.feeds,
  ];
  if (!running.length) {
    throw new Error(L('至少保留一个可用的出站', 'At least one outbound must stay enabled'));
  }
}

/** By tag, or by place for one without: the list may have changed since it was looked at. */
const placeOf = (doc: CoreDoc, x: Exit) =>
  x.from === 'group'
    ? groupsIn(doc.xray).findIndex((g) => g.tag === x.tag)
    : x.tag
      ? outboundsIn(doc.xray).findIndex((o) => o.tag === x.tag)
      : x.at;

export function switchExits(doc: CoreDoc, exits: Exit[], on: boolean, outside: Outside) {
  for (const x of exits) {
    const raw = outboundsIn(doc.xray)[placeOf(doc, x)];
    if (!raw || isOutboundDisabled(raw) === !on) continue;
    switchOutboundOn(raw);
    if (!on) raw.enabled = false;
  }
  if (!on) mustLeave(doc, outside);
}
export function switchRules(doc: CoreDoc, which: number[], on: boolean) {
  for (const i of which) {
    changeRule(doc, i, (rule) => {
      const { enabled: _was, ...rest } = rule;
      return on ? rest : { ...rest, enabled: false };
    });
  }
}
/** Rules and groups that pointed there are repaired, or go too when nothing is left of them. */
export function dropExits(doc: CoreDoc, exits: Exit[], outside: Outside) {
  withTwins(doc, () => {
    applyOutboundsDeletion(
      doc.xray,
      exits.filter((x) => x.from === 'own').map((x) => placeOf(doc, x)),
    );
    for (const x of exits.filter((e) => e.from === 'group')) {
      const at = placeOf(doc, x);
      if (at >= 0) applyBalancerDeletion(doc.xray, at);
    }
    cleanupOrphanedBalancerLoopbacks(doc.xray);
  });
  mustLeave(doc, outside);
}
