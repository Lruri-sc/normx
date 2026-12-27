import { describe, expect, it } from 'vitest';

import {
  DEFAULT_ECH_PAIR,
  DOH_ENDPOINT_GROUPS,
  ECH_DOMAIN_PRESETS,
  ECH_DOH_SEPARATOR,
  parseDynamicEch,
} from '@/lib/xray/ech-presets';

function optionValues(groups: typeof DOH_ENDPOINT_GROUPS): string[] {
  return groups.flatMap((g) => g.endpoints.map((o) => o.value));
}

describe('dynamic ECH presets', () => {
  it('every shipped DoH preset is one Xray can actually resolve', () => {
    // A preset with any other scheme passes review but never resolves, because
    // Xray matches the scheme by literal prefix before dialing.
    const bad = optionValues(DOH_ENDPOINT_GROUPS).filter(
      (v) => !parseDynamicEch(`cloudflare-ech.com+${v}`),
    );
    expect(bad).toEqual([]);
  });

  it('every ECH target domain is a bare registrable name, not a URL', () => {
    // Xray splits the string on the first '+', so a scheme in the domain half
    // would be sent to the DNS resolver verbatim and never resolve.
    const bad = ECH_DOMAIN_PRESETS.filter((d) => !/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(d.value));
    expect(bad.map((d) => d.value)).toEqual([]);
  });

  it.each(['https', 'h2c', 'udp'])('reads the %s scheme Xray supports', (scheme) => {
    const dohUrl = `${scheme}://dns.example.com/dns-query`;
    expect(parseDynamicEch(`cloudflare-ech.com+${dohUrl}`)).toEqual({
      domain: 'cloudflare-ech.com',
      dohUrl,
    });
  });

  it('starts from a pair Xray can resolve', () => {
    expect(parseDynamicEch(DEFAULT_ECH_PAIR)).toEqual({
      domain: 'cloudflare-ech.com',
      dohUrl: 'https://dns.alidns.com/dns-query',
    });
  });

  it.each(['http', 'quic', 'tcp', 'tls', 'doq', 'ftp'])('rejects the %s scheme', (scheme) => {
    // Accepting these would ship a config that fails at the client, where the
    // operator cannot see the panel's advice any more.
    const url = `${scheme}://1.1.1.1/dns-query`;
    expect(parseDynamicEch(`cloudflare-ech.com+${url}`)).toBeNull();
  });

  it('splits an existing dynamic value back into its two halves', () => {
    expect(
      parseDynamicEch(`cloudflare-ech.com${ECH_DOH_SEPARATOR}https://dns.google/dns-query`),
    ).toEqual({ domain: 'cloudflare-ech.com', dohUrl: 'https://dns.google/dns-query' });
  });

  it('does not mistake a local ECHConfigList (base64) for a dynamic value', () => {
    // "Get New ECH Cert" writes a base64 blob; the helper must not try to
    // reverse-engineer it.
    expect(parseDynamicEch('AEX+DQBB')).toBeNull();
    expect(parseDynamicEch('')).toBeNull();
  });

  it('lower-cases a pasted scheme so Xray prefix-matches it', () => {
    // Xray compares with strings.HasPrefix(server, "https://") — case-sensitive.
    expect(parseDynamicEch('cloudflare-ech.com+HTTPS://dns.google/dns-query')?.dohUrl).toBe(
      'https://dns.google/dns-query',
    );
    expect(parseDynamicEch('cloudflare-ech.com+UDP://1.1.1.1')?.dohUrl).toBe('udp://1.1.1.1');
  });

  it.each([
    'https://dns.google/dns-query extra',
    'https://dns.google /dns-query',
    'https://?x',
    'dns.google',
    '',
  ])('rejects the resolver %j, which Xray would dial and never reach', (resolver) => {
    expect(parseDynamicEch(`cloudflare-ech.com+${resolver}`)).toBeNull();
  });
});
