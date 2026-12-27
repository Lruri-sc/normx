import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  effectiveDefaultOutbound,
  resolveOutboundAvailability,
  runningOutbounds,
  type ExternalOutbounds,
} from '@/lib/xray/outbound-availability';
import type { XraySettingsValue } from '@/schemas/xray';

const template = (value: unknown) => value as XraySettingsValue;
const lost = (settings: XraySettingsValue, external: ExternalOutbounds = {}) => {
  const { outbounds, balancers } = resolveOutboundAvailability(settings, external);
  return { outbounds: Object.fromEntries(outbounds), balancers: [...balancers] };
};

describe('resolveOutboundAvailability', () => {
  it('follows a chain through every hop and names the hop each outbound lost', () => {
    const settings = template({
      outbounds: [
        { tag: 'hop', enabled: false },
        { tag: 'mid', streamSettings: { sockopt: { dialerProxy: 'hop' } } },
        {
          tag: 'end',
          streamSettings: {
            xhttpSettings: { downloadSettings: { sockopt: { dialerProxy: 'mid' } } },
          },
        },
        { tag: 'direct' },
      ],
    });
    expect(lost(settings)).toEqual({
      outbounds: { hop: '', mid: 'hop', end: 'mid' },
      balancers: [],
    });
  });

  it('loses a balancer only when no member and no fallback is left', () => {
    const settings = template({
      outbounds: [
        { tag: 'eu-1', enabled: false },
        { tag: 'us-1', enabled: false },
        { tag: 'us-2' },
        { tag: 'spare' },
      ],
      routing: {
        balancers: [
          { tag: 'empty', selector: ['eu-'] },
          { tag: 'member', selector: ['us-'] },
          { tag: 'fallback', selector: ['eu-'], fallbackTag: 'spare' },
          { tag: 'external', selector: ['eu-', 'sub-'] },
          { tag: 'foreign', selector: ['nothing-'] },
        ],
      },
    });
    expect(lost(settings, { after: [{ tag: 'sub-1' }] }).balancers).toEqual(['empty']);
  });

  it('loses a balancer whose fallback loopback leads to a lost balancer', () => {
    const settings = template({
      outbounds: [
        { tag: 'eu-1', enabled: false },
        { tag: 'us-1', enabled: false },
        { tag: '_bl_us', protocol: 'loopback' },
      ],
      routing: {
        rules: [{ inboundTag: ['_bl_us'], balancerTag: 'us' }],
        balancers: [
          { tag: 'eu', selector: ['eu-1'], fallbackTag: '_bl_us' },
          { tag: 'us', selector: ['us-1'] },
        ],
      },
    });
    expect(lost(settings).balancers.sort()).toEqual(['eu', 'us']);
  });
});

interface SharedCase {
  name: string;
  outbounds: unknown[];
  balancers?: unknown[];
  reverseTags?: string[];
  prepend?: unknown[];
  append?: unknown[];
  want: { outbounds: string[]; balancers: string[]; running: string[] };
}

// The Go config builder runs the same cases, so the page cannot drift from what the core gets.
describe('cases shared with the config builder', () => {
  const cases = JSON.parse(
    readFileSync('../internal/web/service/testdata/outbound_availability.json', 'utf8'),
  ) as SharedCase[];

  it.each(cases)('$name', ({ outbounds, balancers, reverseTags, prepend, append, want }) => {
    const settings = template({ outbounds, routing: { balancers } });
    const external = { reverseTags, before: prepend, after: append };
    const availability = resolveOutboundAvailability(settings, external);
    const everything = [...(prepend ?? []), ...outbounds, ...(append ?? [])] as Array<{
      tag?: string;
      protocol: string;
    }>;
    expect({
      outbounds: [...availability.outbounds.keys()].sort(),
      balancers: [...availability.balancers].sort(),
      running: runningOutbounds(everything, availability).map((o) => o.tag ?? o.protocol),
    }).toEqual(want);
    const shown = effectiveDefaultOutbound(settings, external);
    expect(shown?.tag || shown?.protocol).toBe(want.running[0]);
  });
});

it('loses a loopback fed by a rule that lists its inbounds in one string', () => {
  const lost = resolveOutboundAvailability(
    template({
      outbounds: [{ tag: 'direct' }, { tag: 'us-1', enabled: false }, { tag: '_bl_us' }],
      routing: {
        rules: [{ inboundTag: '_bl_us,_bl_other', balancerTag: 'us' }],
        balancers: [{ tag: 'us', selector: ['us-1'] }],
      },
    }),
  );
  expect([...lost.outbounds.keys()]).toEqual(['us-1', '_bl_us']);
});
