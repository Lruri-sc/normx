import type { XraySettingsValue } from '@/api/xray-config';
import { freedomDomainStrategyFromWire } from '@/lib/xray/outbound-form-adapter';

// Freedom resolves through the socket layer, so the outbound root and its own
// settings only hold legacy aliases the core warns about (infra/conf/xray.go).
const LEGACY_FREEDOM_STRATEGY_KEYS = ['domainStrategy', 'targetStrategy'] as const;

type Outbound = Record<string, unknown>;

const DIRECT = { tag: 'direct', protocol: 'freedom' };
const BLOCKED = { tag: 'blocked', protocol: 'blackhole', settings: {} };

// The core lowercases a protocol id before it resolves the handler, so matching
// it exactly would append a second "direct" the core refuses to load.
export function isDirectFreedomOutbound(o: Outbound | undefined): boolean {
  const protocol = o?.protocol;
  return (
    typeof protocol === 'string' && protocol.toLowerCase() === 'freedom' && o?.tag === 'direct'
  );
}

function directFreedom(t: XraySettingsValue | null): Outbound | undefined {
  return t?.outbounds?.find((o) => isDirectFreedomOutbound(o)) as Outbound | undefined;
}

export function directFreedomStrategy(t: XraySettingsValue | null): string {
  const outbound = directFreedom(t);
  if (!outbound) return 'AsIs';
  return freedomDomainStrategyFromWire(outbound) || 'AsIs';
}

// The core refuses to load two outbounds sharing a tag, so a "direct" held by
// a non-freedom egress keeps it and the Basics controls have nothing to edit.
function isDirectTagTaken(t: XraySettingsValue | null): boolean {
  return !directFreedom(t) && !!t?.outbounds?.some((o) => o?.tag === 'direct');
}

export function ensureDirectFreedomOutbound(t: XraySettingsValue): Outbound | undefined {
  if (!Array.isArray(t.outbounds)) t.outbounds = [];
  const found = directFreedom(t);
  if (found) return found;
  if (isDirectTagTaken(t)) return undefined;
  const created: Outbound = { protocol: 'freedom', tag: 'direct', settings: {} };
  t.outbounds.push(created as never);
  return created;
}

export function setDirectFreedomStrategy(t: XraySettingsValue, next: string): void {
  const ob = ensureDirectFreedomOutbound(t);
  if (!ob) return;
  // Drop the legacy placements, or the loader keeps warning and the core keeps
  // preferring the root key it resets over the sockopt value set here.
  const settings = (ob.settings ?? {}) as Outbound;
  for (const key of LEGACY_FREEDOM_STRATEGY_KEYS) delete settings[key];
  ob.settings = settings;
  const stream = (ob.streamSettings ?? {}) as Outbound;
  const sockopt = (stream.sockopt ?? {}) as Outbound;
  if (next === 'AsIs') delete sockopt.domainStrategy;
  else sockopt.domainStrategy = next;
  if (Object.keys(sockopt).length === 0) delete stream.sockopt;
  else stream.sockopt = sockopt;
  if (Object.keys(stream).length === 0) delete ob.streamSettings;
  else ob.streamSettings = stream;
}

export function setDefaultOutboundTag(t: XraySettingsValue, tag: string): void {
  if (!tag) return;
  if (!Array.isArray(t.outbounds)) t.outbounds = [];
  const idx = t.outbounds.findIndex((o) => o?.tag === tag);
  if (idx < 0) {
    if (tag === 'direct') t.outbounds.push({ ...DIRECT } as never);
    else if (tag === 'blocked') t.outbounds.push({ ...BLOCKED } as never);
    else return;
    const newIdx = t.outbounds.length - 1;
    const [moved] = t.outbounds.splice(newIdx, 1);
    t.outbounds.unshift(moved);
  } else if (idx > 0) {
    const [moved] = t.outbounds.splice(idx, 1);
    t.outbounds.unshift(moved);
  }
}

export function propagateOutboundTagRename(
  t: XraySettingsValue,
  oldTag: string,
  newTag: string,
): void {
  if (!oldTag || !newTag || oldTag === newTag) return;

  const rules = t.routing?.rules;
  if (Array.isArray(rules)) {
    for (const rule of rules) {
      if (rule?.outboundTag === oldTag) rule.outboundTag = newTag;
    }
  }

  const balancers = t.routing?.balancers;
  if (Array.isArray(balancers)) {
    for (const balancer of balancers) {
      if (balancer?.fallbackTag === oldTag) balancer.fallbackTag = newTag;
      if (Array.isArray(balancer?.selector)) {
        balancer.selector = balancer.selector.map((sel) => (sel === oldTag ? newTag : sel));
      }
    }
  }

  if (Array.isArray(t.outbounds)) {
    for (const outbound of t.outbounds) {
      const sockopt = (outbound as { streamSettings?: { sockopt?: { dialerProxy?: string } } })
        ?.streamSettings?.sockopt;
      if (sockopt?.dialerProxy === oldTag) sockopt.dialerProxy = newTag;
    }
  }
}
