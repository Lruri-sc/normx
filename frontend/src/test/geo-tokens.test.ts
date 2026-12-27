import { describe, expect, it } from 'vitest';

import { canonicalToken, tokenFor } from '@/lib/xray/geoTokens';

describe('tokenFor', () => {
  const cases: Array<[string, string, string, 'site' | 'ip', string]> = [
    [
      'default site database uses the geosite shorthand',
      'geosite.dat',
      'google',
      'site',
      'geosite:google',
    ],
    ['default ip database uses the geoip shorthand', 'geoip.dat', 'cn', 'ip', 'geoip:cn'],
    [
      'custom site database falls back to ext',
      'my_rules.dat',
      'corp',
      'site',
      'ext:my_rules.dat:corp',
    ],
    ['custom ip database falls back to ext', 'my_ips.dat', 'office', 'ip', 'ext:my_ips.dat:office'],
    [
      'ip kind on the site database is not shorthand',
      'geosite.dat',
      'cn',
      'ip',
      'ext:geosite.dat:cn',
    ],
    [
      'site kind on the ip database is not shorthand',
      'geoip.dat',
      'cn',
      'site',
      'ext:geoip.dat:cn',
    ],
  ];

  it.each(cases)('%s', (_name, file, code, kind, expected) => {
    expect(tokenFor(file, code, kind)).toBe(expected);
  });
});

// One category has several spellings; the pages must not take them for different ones.
describe('canonicalToken', () => {
  it.each([
    ['GEOSITE:GOOGLE', 'geosite:google'],
    ['ext:geosite.dat:google', 'geosite:google'],
    ['ext:geoip.dat:CN', 'geoip:cn'],
    ['ext:my_rules.dat:corp', 'ext:my_rules.dat:corp'],
  ])('reads %s as %s', (written, one) => {
    expect(canonicalToken(written)).toBe(one);
  });

  it('keeps a negation and an attribute apart from the plain category', () => {
    expect(canonicalToken('!geoip:cn')).not.toBe(canonicalToken('geoip:cn'));
    expect(canonicalToken('geosite:google@ads')).not.toBe(canonicalToken('geosite:google'));
  });
});
