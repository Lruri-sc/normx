import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { profileTrouble } from '@/app/data/exit/tunnel';
import type { OpenVPNFinding } from '@/generated/types';

const said = (found: Partial<OpenVPNFinding>, profile = '') =>
  profileTrouble(
    {
      entries: [],
      inspected: true,
      validated: false,
      truncated: false,
      terminal: { line: 0, capability: 'rejected', ...found },
    },
    profile,
  );

describe('what is wrong with an OpenVPN profile', () => {
  // The parser only ever misses the certificate; what is really missing is the sign-in.
  it('asks for the sign-in where the profile has one', () => {
    const missing = { directive: 'cert', code: 'missing_required' };
    expect(said(missing, 'client\nauth-user-pass\n')).toContain('用户名和密码');
    expect(said(missing, 'client\n# auth-user-pass\n')).toContain('cert');
  });

  it('names the line', () => {
    expect(said({ line: 19, directive: 'fragment', code: 'conflicting_directive' })).toBe(
      '第 19\u00a0行 fragment 与其他行冲突',
    );
  });

  // Added on the server, a reason would come up as a bare code.
  it('has words for every reason the panel gives itself', () => {
    const source = readFileSync('../internal/openvpn/profile.go', 'utf8');
    const codes = [...source.matchAll(/validationError\{"(\w+)"/g)].map(([, code]) => code);
    expect(codes).toContain('credentials_separate');
    expect(codes.filter((code) => said({ code }).includes(code))).toEqual([]);
  });
});
