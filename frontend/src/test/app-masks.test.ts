import { describe, expect, it } from 'vitest';

import { maskTroubles } from '@/app/data/masks';

const said = (kind: 'tcp' | 'udp', type: string, settings: object) =>
  Object.keys(maskTroubles({ [kind]: [{ type, settings }] }, 'fm')).map((key) =>
    key.replace(`fm.${kind}.0.settings.`, ''),
  );

// Each of these passes the panel, and then the core refuses the whole configuration over it.
describe('a mask the core would not take', () => {
  it('fragments with no span to cut, or a last piece of nothing', () => {
    const cut = (packets: string, lengths: string[], delays: string[] = []) =>
      said('tcp', 'fragment', { packets, lengths, delays });
    expect(cut('tlshello', ['100-200'])).toEqual([]);
    expect(cut('1-3', ['0', '100-200'], ['10-20'])).toEqual([]);
    expect(cut('3-1', ['100-200'])).toEqual(['packets']);
    expect(cut('1-3', ['100-200', '0'])).toEqual(['lengths']);
    expect(cut('1-3', ['100-200'], ['soon'])).toEqual(['delays']);
  });

  it('has a password too short, counted in bytes', () => {
    const word = (password: string) => said('udp', 'salamander', { password });
    expect([word('abc'), word('abcd'), word('密码')]).toEqual([['password'], [], []]);
  });

  it('hops more often than every five seconds', () => {
    const hop = (interval: string) => said('udp', 'udphop', { mode: 'intervalRemote', interval });
    expect([hop('5-10'), hop('4-10'), hop('')]).toEqual([[], ['interval'], []]);
  });

  it('plays someone who is not a complete player', () => {
    const player = {
      username: 'Steve',
      uuid: '069a79f4-44e9-4726-a5be-fca90e38aaf5',
      texturesValue: 'v',
      texturesSignature: 's',
    };
    const play = (...profiles: object[]) => said('tcp', 'xmc', { password: 'p', profiles });
    expect(play(player)).toEqual([]);
    expect(play()).toEqual(['profiles']);
    expect(play(player, { ...player, username: 'no', uuid: 'x' })).toEqual([
      'profiles.1.username',
      'profiles.1.uuid',
    ]);
  });

  it('names a variable the way no script could', () => {
    const noise = (reuse: string) => said('udp', 'noise', { noise: [{ reuse }] });
    expect([noise('id_1'), noise('1id')]).toEqual([[], ['noise.0.reuse']]);
  });

  it('fills up with bytes there are none of', () => {
    const fill = (randRange?: string) =>
      said('tcp', 'header-custom', { clients: [[{ rand: 5, randRange }]] });
    expect([fill(), fill('200-100'), fill('7')]).toEqual([[], [], []]);
    expect([fill('0-256'), fill('a-z')]).toEqual(Array(2).fill(['clients.0.0.randRange']));
  });

  it('writes the names of DNS queries with letters that are not 32 different ones', () => {
    const query = (more: object) =>
      said('udp', 'xdns', { domains: [{ names: ['a.com'], ...more }] });
    const letters = 'abcdefghijklmnopqrstuvwxyz234567';
    expect(query({ alphabet: letters, edns0: 0, lenLimit: 255, labelLimit: 63 })).toEqual([]);
    expect(query({ alphabet: letters.toUpperCase() })).toEqual([]);
    expect(query({ alphabet: letters.replace('b', 'a') })).toEqual(['domains.0.alphabet']);
    expect(query({ edns0: 511, lenLimit: 256, labelLimit: 64 })).toEqual([
      'domains.0.edns0',
      'domains.0.lenLimit',
      'domains.0.labelLimit',
    ]);
  });

  it('talks on a channel of the game itself, or on one channel for both', () => {
    const talk = (dataChannel: string, paddingChannel = '') =>
      said('tcp', 'xmc', { yggdrasil: { api: 'https://a.b' }, dataChannel, paddingChannel });
    expect([talk(''), talk('my_mod:a/b')]).toEqual([[], []]);
    expect([talk('minecraft:brand'), talk('My:Mod')]).toEqual(Array(2).fill(['dataChannel']));
    expect([talk('xmc:pad'), talk('a:b', 'a:b')]).toEqual(Array(2).fill(['paddingChannel']));
  });

  it('pads with no length', () => {
    const pad = (length: string, delay?: string) =>
      said('tcp', 'xmc', {
        yggdrasil: { api: 'https://a.b' },
        paddings: [{ direction: 'c2s', length, delay }],
      });
    expect([pad('44'), pad('50-150', '10')]).toEqual([[], []]);
    expect([pad(''), pad('150-50')]).toEqual(Array(2).fill(['paddings.0.length']));
    expect(pad('44', 'soon')).toEqual(['paddings.0.delay']);
  });

  it('meets nowhere, without a STUN server and its port', () => {
    const meet = (...stunServers: string[]) =>
      said('udp', 'realm', { url: 'realm://t@a.b:443/id', stunServers });
    expect([meet('stun.a.com:3478'), meet('[::1]:3478')]).toEqual([[], []]);
    expect([meet(), meet('stun.a.com')]).toEqual(Array(2).fill(['stunServers']));
  });

  it('gives QUIC windows no packet fits in, or a speed without its unit', () => {
    const quic = (quicParams: object) =>
      Object.keys(maskTroubles({ quicParams }, 'fm')).map((k) => k.replace('fm.quicParams.', ''));
    expect(
      quic({ maxIdleTimeout: 0, initStreamReceiveWindow: 16384, brutalUp: '100 mbps' }),
    ).toEqual([]);
    expect(quic({ maxIdleTimeout: 3, initStreamReceiveWindow: 16383, brutalUp: '100' })).toEqual([
      'maxIdleTimeout',
      'initStreamReceiveWindow',
      'brutalUp',
    ]);
    expect(quic({ congestion: 'force-brutal' })).toEqual(['brutalUp']);
  });
});
