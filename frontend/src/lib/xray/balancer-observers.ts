import type { XraySettingsValue } from '@/api/xray-config';
import { normalizeStrategyType, type BalancerObject } from '@/schemas/routing';

export const DEFAULT_OBSERVATORY = Object.freeze({
  subjectSelector: [] as string[],
  probeURL: 'https://www.google.com/generate_204',
  probeInterval: '1m',
  enableConcurrency: true,
});

export const DEFAULT_BURST_OBSERVATORY = Object.freeze({
  subjectSelector: [] as string[],
  pingConfig: {
    destination: 'https://www.google.com/generate_204',
    interval: '1m',
    connectivity: '',
    timeout: '5s',
    sampling: 2,
    httpMethod: 'HEAD',
  },
});

interface Plain {
  probeURL?: string;
  probeInterval?: string;
}
interface Burst {
  pingConfig?: { destination?: string; interval?: string };
}
/** Both kinds open a page every so often: one taking over from the other goes on as it was. */
function plainFrom({ pingConfig }: Burst = {}) {
  return {
    ...DEFAULT_OBSERVATORY,
    ...(pingConfig?.destination && { probeURL: pingConfig.destination }),
    ...(pingConfig?.interval && { probeInterval: pingConfig.interval }),
  };
}
function burstFrom({ probeURL, probeInterval }: Plain = {}) {
  return {
    ...DEFAULT_BURST_OBSERVATORY,
    pingConfig: {
      ...DEFAULT_BURST_OBSERVATORY.pingConfig,
      ...(probeURL && { destination: probeURL }),
      ...(probeInterval && { interval: probeInterval }),
    },
  };
}

export function collectSelectors(list: BalancerObject[]): string[] {
  const out = new Set<string>();
  list.forEach((b) => (b.selector || []).forEach((s) => s && out.add(s)));
  return [...out];
}

export function balancerRequiresBurstObservatory(b: BalancerObject): boolean {
  const type = normalizeStrategyType(b.strategy?.type ?? '');
  return (
    type === 'leastLoad' ||
    ((type === 'random' || type === 'roundRobin') && (b.fallbackTag ?? '').length > 0)
  );
}

// syncObservatories keeps the (burst)observatory sections aligned with the
// balancer strategies that actually require them. Observatories have no runtime
// reload API in xray-core, so creating OR removing one forces a full process
// restart — that's why an observer-less balancer never gets one and stays a
// live, routing-only change applied through the core API.
//
// xray-core binds the Observatory feature to a Random/RoundRobinStrategy only
// when its fallbackTag is set (issue #5605): with a fallbackTag the strategy
// calls RequireFeatures(Observatory) and the core aborts startup with "not all
// dependencies are resolved" if none exists; without a fallbackTag it never even
// consults an observatory. leastLoad needs the burst observer, while leastPing
// can use any extension.Observatory result with Alive/Delay. When a burst
// observer is required, keep all observer-backed balancers on burstObservatory
// to avoid xray-core resolving the earlier regular observatory feature instead.
//
// So each observer lives exactly as long as something requires it, and is
// dropped the moment nothing does — clearing the last fallbackTag (or deleting
// the last leastLoad) removes the burst observer again. A no-fallback
// Random/RoundRobin balancer never expands the observer either, because those
// strategies do not consume observer data.
export function syncObservatories(t: XraySettingsValue) {
  const balancers = (t.routing?.balancers || []) as BalancerObject[];

  const leastPings = balancers.filter(
    (b) => normalizeStrategyType(b.strategy?.type) === 'leastPing',
  );
  const required = balancers.filter(balancerRequiresBurstObservatory);
  if (required.length > 0) {
    t.burstObservatory ??= burstFrom(t.observatory as Plain | undefined);
    delete t.observatory;
    (t.burstObservatory as { subjectSelector: string[] }).subjectSelector = collectSelectors([
      ...required,
      ...leastPings,
    ]);
  } else {
    if (leastPings.length > 0) {
      t.observatory ??= plainFrom(t.burstObservatory as Burst | undefined);
      (t.observatory as { subjectSelector: string[] }).subjectSelector =
        collectSelectors(leastPings);
    } else {
      delete t.observatory;
    }
    delete t.burstObservatory;
  }
}
