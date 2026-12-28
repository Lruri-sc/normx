import { describe, expect, it } from 'vitest';

import { countryName, makerOf } from '@/app/data/exit/vendors';
import { feedOf } from '@/app/data/feeds';
import type { Feed } from '@/app/data/feeds';
import { fileIn } from '@/app/data/geo';
import { cutLink, describeLink, linkName } from '@/app/data/links';
import { named } from '@/app/ui/lang';

describe('what a link is called', () => {
  it('drops the person it belongs to, wherever the server put them', () => {
    expect(linkName('网页-kevin', 'kevin')).toBe('网页');
    expect(linkName('kevin | 网页', 'kevin')).toBe('网页');
    expect(linkName('kevin', 'kevin')).toBe('');
  });

  it('does not cut a word that only happens to end like them', () => {
    expect(linkName('Canada', 'da')).toBe('Canada');
    expect(linkName('data', 'da')).toBe('data');
  });

  it('says how it connects, and never the same thing twice', () => {
    const link = (type: string, security: string, name: string) =>
      describeLink(
        `vless://id@a.example:443?type=${type}&security=${security}#${name}`,
        'kevin',
        0,
      );
    expect(link('ws', 'tls', 'kevin')).toEqual({ name: 'VLESS', note: 'WebSocket · TLS' });
    // As on the network page: plain TCP goes without saying.
    expect(link('tcp', 'reality', 'Web-kevin')).toEqual({ name: 'Web', note: 'VLESS · REALITY' });
    expect(describeLink('gibberish', 'kevin', 2)).toEqual({ name: '第 3\u00a0条', note: '' });
  });

  it.each([
    ['vless://id@a.example:443?type=tcp', '#Web-kevin', '#Web-kevin'],
    ['vless://id@a.example:443?type=tcp', '#%E4%B8%9C%E4%BA%AC-01', '#东京-01'],
    // Too short to stand on a line of its own, or no name at all.
    ['vless://id@a.example:443?typ', 'e=tcp#PQ', 'e=tcp#PQ'],
    ['vmess://eyJ2IjoiMiIsInBzIjoiVG9y', 'eW8ifQ==', 'eW8ifQ=='],
  ])('ends %s%s with a piece that is never broken: %s', (body, end, shown) => {
    expect(cutLink(body + end)).toEqual([body, shown]);
  });
});

it('gives an exit to the subscription with the longest matching beginning', () => {
  const feeds = [{ tagPrefix: 'hk-' }, { tagPrefix: 'hk-pro-' }, { tagPrefix: '' }] as Feed[];
  expect(feedOf(feeds, 'hk-pro-1')?.tagPrefix).toBe('hk-pro-');
  expect(feedOf(feeds, 'hk-1')?.tagPrefix).toBe('hk-');
  expect(feedOf(feeds, 'jp-1')).toBeUndefined();
});

it('knows whose service an exit is, and not by its name alone', () => {
  const wg = (tag: string, more = {}) => makerOf({ tag, protocol: 'wireguard', ...more });
  expect([wg('warp'), wg('nord-us9001'), wg('home', { piaHostname: 'x' }), wg('home')]).toEqual([
    'warp',
    'nord',
    'pia',
    undefined,
  ]);
  expect(makerOf({ tag: 'warp', protocol: 'socks' })).toBeUndefined();
  expect(makerOf({ tag: 'warp-masque', protocol: 'masque' })).toBe('warp');
});

it('calls Britain by its name though one service writes it differently', () => {
  expect(countryName('uk')).toBe(countryName('gb'));
  expect(countryName('jp')).toBe('日本');
});

it.each([
  ['https://a.example/x/geosite.dat', 'geosite.dat'],
  ['https://a.example/geoip.dat.gz?raw=1', 'geoip.dat'],
  ['https://a.example/list.txt', ''],
  ['https://a.example/', ''],
])('finds the file in %s: %s', (url, file) => {
  expect(fileIn(url)).toBe(file);
});

it('names several things in a sentence only as long as they fit on a line', () => {
  const say = (...names: string[]) => named(names, (n) => `${n} 个入口`);
  expect(say('网页', 'WireGuard', 'CDN')).toBe('网页、WireGuard、CDN');
  expect(say('Shadowsocks 24432', 'AmneziaWG 24436')).toBe('2 个入口');
  expect(say('香港沙田大埔专线', '东京一号机房备用')).toBe('2 个入口');
  expect(say('香港沙田大埔专线零一高速流媒体解锁备用线路')).toMatch(/^香港/);
});
