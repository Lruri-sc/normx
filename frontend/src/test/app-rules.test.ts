import { describe, expect, it } from 'vitest';

import type { CoreDoc } from '@/app/data/core';
import { newTroubles, ruleTroubles } from '@/app/data/core-check';
import type { Exit, Outside } from '@/app/data/exits';
import { dropExits, switchExits } from '@/app/data/reshape';
import {
  addRules,
  dropRules,
  fits,
  moveRule,
  ownRules,
  ruleBehind,
  ruleName,
  sendRest,
} from '@/app/data/rules';
import type { Asked, Rule } from '@/app/data/rules';

const API = { type: 'field', inboundTag: ['api'], outboundTag: 'api' };
const DNS = { type: 'field', ruleTag: 'xui-dns-allow', ip: ['10.0.0.2'], outboundTag: 'direct' };
const REST = { type: 'field', network: 'tcp,udp', outboundTag: 'direct' };
const to = (outboundTag: string, domain: string): Rule => ({
  type: 'field',
  domain: [domain],
  outboundTag,
});
const [A, B, C] = [to('tokyo', 'a.com'), to('direct', 'b.com'), to('blocked', 'c.com')];

const docOf = (rules: Rule[], shared: Rule[] = [], xray: object = {}): CoreDoc =>
  structuredClone({
    xray: {
      outbounds: [
        { tag: 'direct', protocol: 'freedom' },
        { tag: 'tokyo', protocol: 'vless' },
        { tag: 'blocked', protocol: 'blackhole' },
      ],
      routing: { rules },
      ...xray,
    },
    testUrl: '',
    shared: { rules: shared, nodeIds: [] },
  }) as unknown as CoreDoc;
const rulesOf = (doc: CoreDoc) => doc.xray.routing?.rules as unknown as Rule[];

describe('the order of the rules', () => {
  it('steps over the ones nobody sees, which stay where they are', () => {
    const doc = docOf([API, A, DNS, B, C]);
    expect(moveRule(doc, 1, 1)).toBe(3);
    expect(rulesOf(doc)).toEqual([API, B, DNS, A, C]);
  });

  it('stops at the ends', () => {
    const doc = docOf([API, A, B, REST]);
    expect(moveRule(doc, 1, -1)).toBe(1);
    expect(moveRule(doc, 2, 1)).toBe(2);
    expect(rulesOf(doc)).toEqual([API, A, B, REST]);
  });

  // The other servers read their copies from the top as well.
  it('gives the copies on other servers the same order, around what is only theirs', () => {
    const theirs = to('direct', 'only-there.com');
    const doc = docOf([A, B, C], [A, theirs, B]);
    moveRule(doc, 0, 1);
    expect(doc.shared.rules).toEqual([B, theirs, A]);
  });

  it('puts a new rule under the others but above where the rest goes', () => {
    const doc = docOf([API, A, REST]);
    addRules(doc, [{ domain: ['c.com'], outboundTag: 'blocked' }]);
    expect(rulesOf(doc)).toEqual([API, A, C, REST]);
  });

  it('takes the copy along when a rule goes', () => {
    const doc = docOf([A, B], [B, A]);
    dropRules(doc, [0]);
    expect([rulesOf(doc), doc.shared.rules]).toEqual([[B], [B]]);
  });
});

describe('where the rest goes', () => {
  const first = (doc: CoreDoc) => doc.xray.outbounds?.[0]?.tag;

  it('is the first exit of the list, without a rule of its own', () => {
    const doc = docOf([A, REST]);
    sendRest(doc, { tag: 'tokyo', group: false }, true);
    expect([rulesOf(doc), first(doc)]).toEqual([[A], 'tokyo']);
  });

  it('takes a last rule when it is a group, and only ever one', () => {
    const doc = docOf([A, REST]);
    sendRest(doc, { tag: 'fastest', group: true }, false);
    expect(rulesOf(doc)).toEqual([
      A,
      { type: 'field', network: 'tcp,udp', balancerTag: 'fastest' },
    ]);
    expect(ownRules(doc.xray).map((r) => r.i)).toEqual([0]);
  });
});

describe('what a rule is called', () => {
  it.each<[Rule, string]>([
    [{ comment: '家里看剧', domain: ['geosite:netflix'] }, '家里看剧'],
    [{ domain: ['geosite:netflix', 'domain:hulu.com'] }, 'Netflix、hulu.com'],
    [{ user: ['kevin'], domain: ['geosite:netflix'], port: '443' }, 'kevin · Netflix'],
    [{ port: '25,465' }, '端口 25, 465'],
    [{ ip: ['1.1.1.1', '8.8.8.8', '9.9.9.9'] }, '1.1.1.1 等 3\u00A0项'],
    [{}, '全部流量'],
  ])('%j', (rule, name) => {
    expect(ruleName(rule).replaceAll('\u2060', '')).toBe(name);
  });
});

describe('which rule answered', () => {
  const asked: Asked = {
    host: 'www.netflix.com',
    port: 443,
    network: 'tcp',
    protocol: 'tls',
    through: 'in-1',
    who: 'kevin',
  };

  it.each<[Rule, string]>([
    [{ domain: ['domain:netflix.com'] }, 'yes'],
    [{ domain: ['full:netflix.com'] }, 'no'],
    [{ domain: ['geosite:netflix'] }, 'maybe'],
    [{ domain: 'domain:hulu.com,domain:netflix.com' }, 'yes'],
    [{ domain: ['domain:netflix.com'], port: '80,8000-9000' }, 'no'],
    [{ port: '400-500', network: 'udp' }, 'no'],
    [{ user: ['林晚'] }, 'no'],
    [{ inboundTag: ['in-2', 'in-1'], user: ['kevin'] }, 'yes'],
    [{ sourceIP: ['10.0.0.0/8'] }, 'no'],
    [{ ip: ['1.1.1.1'] }, 'maybe'],
  ])('%j: %s', (rule, answer) => {
    expect(fits(rule, asked)).toBe(answer);
  });

  it('reads ranges of addresses bit by bit', () => {
    const at = (host: string) => fits({ ip: ['172.16.0.0/12'] }, { ...asked, host });
    expect([at('172.31.255.1'), at('172.32.0.1'), at('::1')]).toEqual(['yes', 'no', 'no']);
  });

  it('is the first one that leads there, works, and could have matched', () => {
    const rules = [
      { ...to('tokyo', 'domain:netflix.com'), enabled: false },
      to('direct', 'domain:netflix.com'),
      to('tokyo', 'domain:hulu.com'),
      to('tokyo', 'geosite:netflix'),
      to('tokyo', 'domain:netflix.com'),
    ].map((rule, i) => ({ i, rule }));
    const works = (rule: Rule) => rule.enabled !== false;
    expect(ruleBehind(rules, asked, { outboundTag: 'tokyo' }, works)?.i).toBe(3);
  });
});

describe('taking exits away', () => {
  const outside = { feeds: [], reverseTags: [] } as unknown as Outside;
  const exit = (tag: string, from: Exit['from'] = 'own') =>
    ({ id: tag, tag, from, at: 0, raw: { tag } }) as unknown as Exit;
  const grouped = (rules: Rule[], shared: Rule[] = []) =>
    docOf(rules, shared, {
      routing: { rules, balancers: [{ tag: 'fast', selector: ['tokyo'] }] },
    });
  const viaGroup = { type: 'field', domain: ['d.com'], balancerTag: 'fast' };

  it('takes along the group left empty, the rules left without an exit, and their copies', () => {
    const doc = grouped([A, B, viaGroup], [viaGroup, B]);
    dropExits(doc, [exit('tokyo')], outside);
    expect(doc.xray.outbounds?.map((o) => o.tag)).toEqual(['direct', 'blocked']);
    expect(doc.xray.routing?.balancers ?? []).toEqual([]);
    expect([rulesOf(doc), doc.shared.rules]).toEqual([[B], [B]]);
  });

  it('refuses to pause the last way out', () => {
    const doc = docOf([B]);
    const pause = () =>
      switchExits(
        doc,
        ['direct', 'tokyo', 'blocked'].map((t) => exit(t)),
        false,
        outside,
      );
    expect(pause).toThrow('至少保留一个可用的出站');
  });
});

describe('what would keep the core from starting', () => {
  it.each([
    ['443, 8000-9000', undefined],
    ['env:PORT', undefined],
    ['9000-8000', '格式：443'],
    ['70000', '格式：443'],
    ['80;443', '格式：443'],
  ])('port %s', (port, trouble) => {
    const said = ruleTroubles({ port, outboundTag: 'direct' }).port;
    if (trouble) expect(said).toContain(trouble);
    else expect(said).toBeUndefined();
  });

  it('asks a rule for a condition and an exit', () => {
    expect(Object.keys(ruleTroubles({ type: 'field' })).sort()).toEqual(['', 'outboundTag']);
  });

  it('asks for real addresses, or for a list of them', () => {
    const rows = (rule: object) =>
      Object.keys(ruleTroubles({ outboundTag: 'direct', port: '443', ...rule }));
    expect(rows({ ip: ['!geoip:cn', '10.0.0.0/8'], sourceIP: '::1', localIP: '10.0.0.1' })).toEqual(
      [],
    );
    expect(rows({ ip: ['a.com'], source: ['10.0.0'], localIP: ['10.0.0.0/33'] })).toEqual([
      'ip',
      'sourceIP',
      'localIP',
    ]);
    expect(rows({ webhook: { url: 'https://a.com', deduplication: -5 } })).toEqual([
      'webhook.deduplication',
    ]);
  });

  it('finds groups that fall back on each other', () => {
    const ring = [
      { tag: 'a', selector: ['tokyo'], fallbackTag: '_bl_b' },
      { tag: 'b', selector: ['tokyo'], fallbackTag: '_bl_a' },
    ];
    const next = docOf([], [], { routing: { rules: [], balancers: ring } });
    const text = Object.values(newTroubles(next, docOf([])))[0];
    expect(text).toContain('循环引用');
  });

  // Somebody's config may have run for years with something this would not accept.
  it('lets an old trouble be, and stops only at a new one', () => {
    const odd = { type: 'field', domain: ['x.com'], balancerTag: 'gone' };
    const base = docOf([odd]);
    expect(newTroubles(docOf([odd, A]), base)).toEqual({});
    const worse = newTroubles(docOf([odd, { ...A, port: '1-0' }]), base);
    expect(Object.keys(worse)).toEqual(['xray.routing.rules.1.port']);
  });
});
