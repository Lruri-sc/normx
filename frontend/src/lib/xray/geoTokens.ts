import type { GeoKind } from '@/generated/types';

const DEFAULT_SITE_FILE = 'geosite.dat';
const DEFAULT_IP_FILE = 'geoip.dat';

const LONG_FORMS: Array<[RegExp, string]> = [
  [/^ext(?:-domain|-site)?:geosite\.dat:/, 'geosite:'],
  [/^ext(?:-ip)?:geoip\.dat:/, 'geoip:'],
];

export function tokenFor(file: string, code: string, kind: GeoKind): string {
  if (kind === 'ip' && file === DEFAULT_IP_FILE) return `geoip:${code}`;
  if (kind === 'site' && file === DEFAULT_SITE_FILE) return `geosite:${code}`;
  return `ext:${file}:${code}`;
}

/**
 * Xray treats category codes case-insensitively and accepts both the
 * `geosite:cn` shorthand and its `ext:geosite.dat:cn` long form, so tokens are
 * compared through this normal form. Only comparison uses it — whatever the
 * user typed is what stays in the rule.
 */
export function canonicalToken(token: string): string {
  const lowered = token.trim().toLowerCase();
  for (const [pattern, shorthand] of LONG_FORMS) {
    if (pattern.test(lowered)) return lowered.replace(pattern, shorthand);
  }
  return lowered;
}
