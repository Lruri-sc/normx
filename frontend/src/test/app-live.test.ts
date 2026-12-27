import { describe, expect, it } from 'vitest';

import { onlineAt, partsOf } from '@/app/data/live';

describe('one push from the server', () => {
  it('turns bytes moved since the last one into bytes a second, by who sent it', () => {
    const said = partsOf({
      clientTraffics: [
        { email: 'kevin', up: 100, down: 900 },
        { email: 'kevin', up: 0, down: 1000 },
        { email: 'idle', up: 0, down: 0 },
      ],
      clientTrafficSource: 'tuic',
      clientTrafficIntervalMs: 2000,
    });
    expect([...said.keys()]).toEqual(['people:tuic']);
    expect(said.get('people:tuic')).toEqual({ live: { people: { kevin: 1000 } }, ms: 2000 });
  });

  it('tells entrances from exits', () => {
    const said = partsOf({
      traffics: [
        { IsInbound: true, Tag: 'in-443', Up: 0, Down: 5000 },
        { IsInbound: false, Tag: 'tokyo', Up: 5000, Down: 0 },
      ],
    });
    expect(said.get('tags:here')?.live).toEqual({
      entries: { 'in-443': 1000 },
      exits: { tokyo: 1000 },
    });
  });

  // What is not mentioned has not stopped: another source may still be speaking for it.
  it('says nothing about what it leaves out', () => {
    expect(partsOf({ onlineClients: ['kevin'] }).size).toBe(0);
  });
});

describe('who is on an entrance', () => {
  const here = { enable: true, tag: 'in-443', nodeId: null, originNodeGuid: '' };
  const online = { '': ['kevin', '林晚'], 'node:7': ['小满'] };

  it('is whoever is online on its server while it carries anything', () => {
    expect(onlineAt(here, online, { '': ['in-443'] })).toEqual(['kevin', '林晚']);
    expect(onlineAt(here, online, { '': ['in-80'] })).toEqual([]);
    expect(onlineAt({ ...here, nodeId: 7 }, online, { 'node:7': ['in-443'] })).toEqual(['小满']);
  });

  it('is nobody on one that is switched off', () => {
    expect(onlineAt({ ...here, enable: false }, online, { '': ['in-443'] })).toEqual([]);
  });

  it('is not known when its server does not say, or only says part of it', () => {
    expect(onlineAt({ ...here, nodeId: 9 }, online, {})).toBeUndefined();
    expect(onlineAt(here, online, { '': ['in-80', '\0'] })).toBeUndefined();
    expect(onlineAt(here, online, { '': null })).toEqual(['kevin', '林晚']);
  });
});
