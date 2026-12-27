import { describe, expect, it } from 'vitest';

import { applyBalancerDeletion, applyOutboundsDeletion } from '@/lib/xray/reference-cleanup';
import type { XraySettingsValue } from '@/api/xray-config';

function tpl(parts: Record<string, unknown>): XraySettingsValue {
  return parts as unknown as XraySettingsValue;
}

function dialerProxyOf(tt: XraySettingsValue, tag: string): string | undefined {
  const o = tt.outbounds?.find((x) => x?.tag === tag);
  return (o as { streamSettings?: { sockopt?: { dialerProxy?: string } } } | undefined)
    ?.streamSettings?.sockopt?.dialerProxy;
}

describe('outbound deletion', () => {
  it('drops a rule whose only destination was the deleted outbound', () => {
    const tt = tpl({
      outbounds: [{ tag: 'proxy-us' }],
      routing: {
        rules: [{ type: 'field', inboundTag: ['in-443'], outboundTag: 'proxy-us' }],
        balancers: [],
      },
    });
    applyOutboundsDeletion(tt, [0]);
    expect(tt.routing!.rules).toEqual([]);
    expect(tt.outbounds).toEqual([]);
  });

  it('keeps a rule that still has a balancer, dropping only the dead outboundTag', () => {
    const tt = tpl({
      outbounds: [{ tag: 'proxy-us' }],
      routing: {
        rules: [{ type: 'field', outboundTag: 'proxy-us', balancerTag: 'eu-pool' }],
        balancers: [{ tag: 'eu-pool', selector: ['direct'] }],
      },
    });
    applyOutboundsDeletion(tt, [0]);
    expect(tt.routing!.rules).toHaveLength(1);
    expect(tt.routing!.rules![0].outboundTag).toBeUndefined();
    expect(tt.routing!.rules![0].balancerTag).toBe('eu-pool');
  });

  it('reduces a multi-target selector and leaves the balancer and its rules intact', () => {
    const tt = tpl({
      outbounds: [{ tag: 'proxy-us' }, { tag: 'proxy-uk' }],
      routing: {
        rules: [{ type: 'field', inboundTag: ['in'], balancerTag: 'pool' }],
        balancers: [{ tag: 'pool', selector: ['proxy-us', 'proxy-uk'] }],
      },
    });
    applyOutboundsDeletion(tt, [0]);
    expect(tt.routing!.balancers![0].selector).toEqual(['proxy-uk']);
    expect(tt.routing!.rules).toHaveLength(1);
    expect(tt.routing!.rules![0].balancerTag).toBe('pool');
    expect((tt.outbounds || []).map((o) => o?.tag)).toEqual(['proxy-uk']);
  });

  it('cascade-removes a balancer whose selector is emptied, repairing its rules', () => {
    const tt = tpl({
      outbounds: [{ tag: 'proxy-us' }],
      routing: {
        rules: [
          { type: 'field', inboundTag: ['in'], balancerTag: 'pool' },
          { type: 'field', outboundTag: 'direct', balancerTag: 'pool' },
        ],
        balancers: [{ tag: 'pool', selector: ['proxy-us'] }],
      },
    });

    applyOutboundsDeletion(tt, [0]);
    expect(tt.routing!.balancers).toEqual([]);
    expect(tt.routing!.rules).toHaveLength(1);
    expect(tt.routing!.rules![0].outboundTag).toBe('direct');
    expect(tt.routing!.rules![0].balancerTag).toBeUndefined();
  });

  it('cascade-removes the burst observer when deleting an outbound removes the last leastLoad balancer', () => {
    const tt = tpl({
      outbounds: [{ tag: 'll-out' }],
      routing: {
        rules: [],
        balancers: [{ tag: 'll', selector: ['ll-out'], strategy: { type: 'leastLoad' } }],
      },
      burstObservatory: { subjectSelector: ['ll-out'] },
    });
    applyOutboundsDeletion(tt, [0]);
    expect(tt.burstObservatory).toBeUndefined();
    expect(tt.routing!.balancers).toEqual([]);
  });

  it('cascade-switches from burst to regular observer when only leastPing remains', () => {
    const tt = tpl({
      outbounds: [{ tag: 'lp-out' }, { tag: 'll-out' }],
      routing: {
        rules: [],
        balancers: [
          { tag: 'lp', selector: ['lp-out'], strategy: { type: 'leastPing' } },
          { tag: 'll', selector: ['ll-out'], strategy: { type: 'leastLoad' } },
        ],
      },
      burstObservatory: { subjectSelector: ['lp-out', 'll-out'] },
    });
    applyOutboundsDeletion(tt, [1]);
    expect(tt.burstObservatory).toBeUndefined();
    expect((tt.observatory as { subjectSelector: string[] }).subjectSelector).toEqual(['lp-out']);
    expect(tt.routing!.balancers).toEqual([
      { tag: 'lp', selector: ['lp-out'], strategy: { type: 'leastPing' } },
    ]);
  });

  it('cascade-keeps burst observer when leastPing is removed but leastLoad remains', () => {
    const tt = tpl({
      outbounds: [{ tag: 'lp-out' }, { tag: 'll-out' }],
      routing: {
        rules: [],
        balancers: [
          { tag: 'lp', selector: ['lp-out'], strategy: { type: 'leastPing' } },
          { tag: 'll', selector: ['ll-out'], strategy: { type: 'leastLoad' } },
        ],
      },
      burstObservatory: { subjectSelector: ['lp-out', 'll-out'] },
    });
    applyOutboundsDeletion(tt, [0]);
    expect(tt.observatory).toBeUndefined();
    expect((tt.burstObservatory as { subjectSelector: string[] }).subjectSelector).toEqual([
      'll-out',
    ]);
    expect(tt.routing!.balancers).toEqual([
      { tag: 'll', selector: ['ll-out'], strategy: { type: 'leastLoad' } },
    ]);
  });

  it('clears a fallbackTag and a dialerProxy pointing at the deleted outbound', () => {
    const tt = tpl({
      outbounds: [
        { tag: 'proxy-us' },
        { tag: 'chain', streamSettings: { sockopt: { dialerProxy: 'proxy-us' } } },
      ],
      routing: {
        rules: [],
        balancers: [{ tag: 'pool', selector: ['proxy-us', 'proxy-uk'], fallbackTag: 'proxy-us' }],
      },
    });
    applyOutboundsDeletion(tt, [0]);
    expect(tt.routing!.balancers![0].selector).toEqual(['proxy-uk']);
    expect(tt.routing!.balancers![0].fallbackTag).toBe('');
    expect(dialerProxyOf(tt, 'chain')).toBeUndefined();
  });

  it('never cascade-removes a tagless balancer (an empty tag must not match others)', () => {
    const tt = tpl({
      outbounds: [{ tag: 'proxy-us' }],
      routing: {
        rules: [],
        balancers: [
          { tag: '', selector: ['proxy-us'] },
          { tag: '', selector: ['keep-me'] },
        ],
      },
    });
    applyOutboundsDeletion(tt, [0]);
    expect(tt.routing!.balancers).toHaveLength(2);
  });

  it('does not throw on null entries in rules/balancers/outbounds (unvalidated config)', () => {
    const tt = tpl({
      outbounds: [{ tag: 'proxy-us' }, null],
      routing: {
        rules: [null, { type: 'field', inboundTag: ['in'], outboundTag: 'proxy-us' }],
        balancers: [null, { tag: 'pool', selector: ['keep'] }],
      },
    });
    applyOutboundsDeletion(tt, [0]);
    expect(tt.routing!.balancers).toEqual([{ tag: 'pool', selector: ['keep'] }]);
  });

  it('drops a rule that loses BOTH destinations in one cascade', () => {
    const tt = tpl({
      outbounds: [{ tag: 'proxy-us' }],
      routing: {
        rules: [{ type: 'field', outboundTag: 'proxy-us', balancerTag: 'pool' }],
        balancers: [{ tag: 'pool', selector: ['proxy-us'] }],
      },
    });
    applyOutboundsDeletion(tt, [0]);
    expect(tt.routing!.rules).toEqual([]);
    expect(tt.routing!.balancers).toEqual([]);
  });

  it('cleans a disabled rule too', () => {
    const tt = tpl({
      outbounds: [{ tag: 'proxy-us' }],
      routing: {
        rules: [{ type: 'field', enabled: false, inboundTag: ['in'], outboundTag: 'proxy-us' }],
        balancers: [],
      },
    });
    applyOutboundsDeletion(tt, [0]);
    expect(tt.routing!.rules).toEqual([]);
  });

  it('leaves unrelated rules and outbounds untouched', () => {
    const tt = tpl({
      outbounds: [{ tag: 'proxy-us' }, { tag: 'direct' }],
      routing: {
        rules: [
          { type: 'field', inboundTag: ['in'], outboundTag: 'proxy-us' },
          { type: 'field', inboundTag: ['in2'], outboundTag: 'direct' },
        ],
        balancers: [],
      },
    });
    applyOutboundsDeletion(tt, [0]);
    expect(tt.routing!.rules).toHaveLength(1);
    expect(tt.routing!.rules![0].outboundTag).toBe('direct');
    expect((tt.outbounds || []).map((o) => o?.tag)).toEqual(['direct']);
  });

  it('removes an outbound nothing points at', () => {
    const tt = tpl({ outbounds: [{ tag: 'lonely' }], routing: { rules: [], balancers: [] } });
    applyOutboundsDeletion(tt, [0]);
    expect(tt.outbounds).toEqual([]);
  });
});

describe('balancer deletion', () => {
  it('drops a rule whose only destination was the deleted balancer', () => {
    const tt = tpl({
      routing: {
        rules: [{ type: 'field', inboundTag: ['in'], balancerTag: 'pool' }],
        balancers: [{ tag: 'pool', selector: ['a'] }],
      },
    });
    applyBalancerDeletion(tt, 0);
    expect(tt.routing!.balancers).toEqual([]);
    expect(tt.routing!.rules).toEqual([]);
  });

  it('keeps a rule that still has an outbound, dropping only the dead balancerTag', () => {
    const tt = tpl({
      routing: {
        rules: [{ type: 'field', outboundTag: 'direct', balancerTag: 'pool' }],
        balancers: [{ tag: 'pool', selector: ['a'] }],
      },
    });
    applyBalancerDeletion(tt, 0);
    expect(tt.routing!.rules).toHaveLength(1);
    expect(tt.routing!.rules![0].balancerTag).toBeUndefined();
    expect(tt.routing!.rules![0].outboundTag).toBe('direct');
  });

  it('removes the observer when deleting the last leastPing balancer', () => {
    const tt = tpl({
      routing: {
        rules: [],
        balancers: [{ tag: 'b1', selector: ['a'], strategy: { type: 'leastPing' } }],
      },
      observatory: { subjectSelector: ['a'] },
    });
    applyBalancerDeletion(tt, 0);
    expect(tt.observatory).toBeUndefined();
    expect(tt.routing!.balancers).toEqual([]);
  });

  it('removes the burst observer when deleting the last leastLoad balancer', () => {
    const tt = tpl({
      routing: {
        rules: [],
        balancers: [{ tag: 'll', selector: ['a'], strategy: { type: 'leastLoad' } }],
      },
      burstObservatory: { subjectSelector: ['a'] },
    });
    applyBalancerDeletion(tt, 0);
    expect(tt.burstObservatory).toBeUndefined();
    expect(tt.routing!.balancers).toEqual([]);
  });

  it('removes the burst observer when deleting the last fallback balancer', () => {
    const tt = tpl({
      routing: { rules: [], balancers: [{ tag: 'rf', selector: ['a'], fallbackTag: 'direct' }] },
      burstObservatory: { subjectSelector: ['a'] },
    });
    applyBalancerDeletion(tt, 0);
    expect(tt.burstObservatory).toBeUndefined();
    expect(tt.routing!.balancers).toEqual([]);
  });

  it('switches from burst to regular observer when the deleted balancer was the last burst-required one', () => {
    const tt = tpl({
      routing: {
        rules: [],
        balancers: [
          { tag: 'lp', selector: ['lp-out'], strategy: { type: 'leastPing' } },
          { tag: 'll', selector: ['ll-out'], strategy: { type: 'leastLoad' } },
        ],
      },
      burstObservatory: { subjectSelector: ['lp-out', 'll-out'] },
    });
    applyBalancerDeletion(tt, 1);
    expect(tt.burstObservatory).toBeUndefined();
    expect((tt.observatory as { subjectSelector: string[] }).subjectSelector).toEqual(['lp-out']);
    expect(tt.routing!.balancers).toEqual([
      { tag: 'lp', selector: ['lp-out'], strategy: { type: 'leastPing' } },
    ]);
  });

  it('keeps burst observer when deleting leastPing but a burst-required balancer remains', () => {
    const tt = tpl({
      routing: {
        rules: [],
        balancers: [
          { tag: 'lp', selector: ['lp-out'], strategy: { type: 'leastPing' } },
          { tag: 'll', selector: ['ll-out'], strategy: { type: 'leastLoad' } },
        ],
      },
      burstObservatory: { subjectSelector: ['lp-out', 'll-out'] },
    });
    applyBalancerDeletion(tt, 0);
    expect(tt.observatory).toBeUndefined();
    expect((tt.burstObservatory as { subjectSelector: string[] }).subjectSelector).toEqual([
      'll-out',
    ]);
    expect(tt.routing!.balancers).toEqual([
      { tag: 'll', selector: ['ll-out'], strategy: { type: 'leastLoad' } },
    ]);
  });

  it('leaves the rules alone when nothing pointed at the balancer', () => {
    const tt = tpl({
      routing: {
        rules: [{ type: 'field', inboundTag: ['in'], outboundTag: 'direct' }],
        balancers: [{ tag: 'pool', selector: ['a'] }],
      },
    });
    applyBalancerDeletion(tt, 0);
    expect(tt.routing!.rules).toHaveLength(1);
  });
});

describe('deleting several outbounds at once', () => {
  it('removes every selected outbound and repairs the rules that used them', () => {
    const tt = tpl({
      outbounds: [{ tag: 'a' }, { tag: 'b' }, { tag: 'c' }],
      routing: {
        rules: [
          { type: 'field', outboundTag: 'a' },
          { type: 'field', outboundTag: 'b' },
          { type: 'field', outboundTag: 'c' },
        ],
        balancers: [],
      },
    });
    applyOutboundsDeletion(tt, [0, 2]);
    expect(tt.outbounds).toEqual([{ tag: 'b' }]);
    expect(tt.routing!.rules).toEqual([{ type: 'field', outboundTag: 'b' }]);
  });

  it('removes a balancer only when every one of its targets is deleted together', () => {
    const make = () =>
      tpl({
        outbounds: [{ tag: 'a' }, { tag: 'b' }, { tag: 'c' }],
        routing: {
          rules: [{ type: 'field', balancerTag: 'pool' }],
          balancers: [{ tag: 'pool', selector: ['a', 'b'] }],
        },
      });

    const partial = make();
    applyOutboundsDeletion(partial, [0]);
    expect(partial.routing!.balancers).toEqual([{ tag: 'pool', selector: ['b'] }]);

    const both = make();
    applyOutboundsDeletion(both, [0, 1]);
    expect(both.routing!.balancers).toEqual([]);
    expect(both.routing!.rules).toEqual([]);
    expect(both.outbounds).toEqual([{ tag: 'c' }]);
  });

  it('clears fallbackTag and dialerProxy for every outbound deleted together', () => {
    const tt = tpl({
      outbounds: [
        { tag: 'a' },
        { tag: 'b' },
        { tag: 'chain-a', streamSettings: { sockopt: { dialerProxy: 'a' } } },
        { tag: 'chain-b', streamSettings: { sockopt: { dialerProxy: 'b' } } },
      ],
      routing: {
        rules: [],
        balancers: [{ tag: 'pool', selector: ['a', 'b', 'keep'], fallbackTag: 'a' }],
      },
    });
    applyOutboundsDeletion(tt, [0, 1]);
    expect(tt.routing!.balancers![0].selector).toEqual(['keep']);
    expect(tt.routing!.balancers![0].fallbackTag).toBe('');
    expect(dialerProxyOf(tt, 'chain-a')).toBeUndefined();
    expect(dialerProxyOf(tt, 'chain-b')).toBeUndefined();
  });

  it('removes both observers when multiple deletions empty every balancer', () => {
    const tt = tpl({
      outbounds: [{ tag: 'lp-out' }, { tag: 'll-out' }],
      routing: {
        rules: [],
        balancers: [
          { tag: 'lp', selector: ['lp-out'], strategy: { type: 'leastPing' } },
          { tag: 'll', selector: ['ll-out'], strategy: { type: 'leastLoad' } },
        ],
      },
      observatory: { subjectSelector: ['lp-out', 'll-out'] },
      burstObservatory: { subjectSelector: ['lp-out', 'll-out'] },
    });
    applyOutboundsDeletion(tt, [0, 1]);
    expect(tt.observatory).toBeUndefined();
    expect(tt.burstObservatory).toBeUndefined();
    expect(tt.routing!.balancers).toEqual([]);
  });

  it('drops untagged outbounds by position without shifting the others', () => {
    const tt = tpl({
      outbounds: [{ protocol: 'freedom' }, { tag: 'a' }, { protocol: 'blackhole' }, { tag: 'b' }],
      routing: { rules: [], balancers: [] },
    });
    applyOutboundsDeletion(tt, [0, 2, 3]);
    expect(tt.outbounds).toEqual([{ tag: 'a' }]);
  });
});
