import { describe, expect, it } from 'vitest';

import { isKey, passwordTrouble } from '@/app/data/secrets';
import { tuningTroubles } from '@/app/data/wg';

const KEY = `${'+/v7'.repeat(10)}+/s=`;

it('knows a whole key in each of the ways it can be written', () => {
  const loose = KEY.replaceAll('+', '-').replaceAll('/', '_').replace('=', '');
  expect([KEY, loose, 'fb'.repeat(32)].map(isKey)).toEqual([true, true, true]);
  expect(['', KEY.slice(4), 'fb'.repeat(31), `${KEY.slice(0, 40)}+_s=`].map(isKey)).toEqual([
    false,
    false,
    false,
    false,
  ]);
});

it('wants a password of exactly the length its cipher works with', () => {
  const [short, long] = [16, 32].map((n) => Buffer.alloc(n, 7).toString('base64'));
  const fits = (cipher: string, password: string) => !passwordTrouble(cipher, password);
  const [half, full] = ['2022-blake3-aes-128-gcm', '2022-blake3-aes-256-gcm'];
  expect([fits(half, short), fits(half, long), fits(full, long)]).toEqual([true, false, true]);
  // A link to an entrance with several users carries two of them, and both have to fit.
  expect([fits(full, `${long}:${long}`), fits(full, `${long}:${short}`)]).toEqual([true, false]);
  expect([fits('aes-256-gcm', 'any'), fits('aes-256-gcm', '')]).toEqual([true, false]);
});

// The panel turns each of these down when it saves, in English and without naming the row.
describe('how AmneziaWG hides itself', () => {
  const usual = { jc: 5, jmin: 10, jmax: 50, s1: 30, s2: 45, s3: 10, s4: 5 };
  const rows = (more: object) => Object.keys(tuningTroubles({ ...usual, ...more })).sort();

  it('is fine the way it comes', () => {
    expect(rows({ h1: '', i1: '', headerProtectionKey: '', rekeyAfterTime: '' })).toEqual([]);
  });

  it('cannot have junk that is longer at the least than at the most', () => {
    expect(rows({ jmin: 60 })).toEqual(['jmin']);
  });

  it('cannot make both handshake messages the same length', () => {
    expect([rows({ s2: 86 }), rows({ s2: 87 })]).toEqual([['s2'], []]);
  });

  it('cannot give two kinds of packet the same header', () => {
    const [h1, h2, h3, h4] = ['100-800', '900 - 1600', '1700', '4294967295'];
    expect(rows({ h1, h2, h3, h4 })).toEqual([]);
    expect(rows({ h1, h2: '700-900', h3, h4 })).toEqual(['h2']);
    // Left blank, the second kind is a plain 2.
    expect(rows({ h1: '2' })).toEqual(['h1']);
    expect([rows({ h1: '800-100' }), rows({ h1: 'x' }), rows({ h1: '4294967296' })]).toEqual([
      ['h1'],
      ['h1'],
      ['h1'],
    ]);
  });

  it('needs room in front of every packet for a protected header', () => {
    expect(rows({ headerProtectionKey: KEY })).toEqual(['s3', 's4']);
    expect(rows({ headerProtectionKey: KEY, s3: 12, s4: 12 })).toEqual([]);
    expect(rows({ headerProtectionKey: 'abc', s3: 12, s4: 12 })).toEqual(['headerProtectionKey']);
  });

  it('has to renew a session before it runs out, also against the times it comes with', () => {
    expect(rows({ rekeyAfterTime: '100-140', rejectAfterTime: '170-200' })).toEqual([]);
    expect(rows({ rekeyAfterTime: '100-180' })).toEqual(['rekeyAfterTime']);
    expect(rows({ rejectAfterTime: '120-200' })).toEqual(['rejectAfterTime']);
    expect(rows({ keepaliveTimeout: '0', contentPaddingAddition: '0' })).toEqual([
      'keepaliveTimeout',
    ]);
  });

  it('cannot open with a packet nobody can build', () => {
    expect(rows({ i1: '<b 0x01ff><r 64><t>', i2: ' ' })).toEqual([]);
    for (const i3 of ['<r 64', '<x 1>', '<r>', '<r 70000>', '<>']) {
      expect([i3, rows({ i3 })]).toEqual([i3, ['i3']]);
    }
  });
});
