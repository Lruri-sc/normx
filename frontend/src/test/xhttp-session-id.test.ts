import { describe, expect, it } from 'vitest';

import { validateSessionIDRoom } from '@/lib/xray/xhttp-session-id';
import { XHttpStreamSettingsSchema } from '@/schemas/protocols/stream/xhttp';

// xray-core #6258: sessionPlacement/sessionKey were renamed to
// sessionIDPlacement/sessionIDKey. The schema must lift legacy keys off
// stored configs so an upgraded panel never silently drops them.
describe('XHttpStreamSettingsSchema legacy migration', () => {
  it('lifts legacy sessionPlacement/sessionKey onto the renamed keys', () => {
    const parsed = XHttpStreamSettingsSchema.parse({
      sessionPlacement: 'cookie',
      sessionKey: 'x_session',
    });
    expect(parsed.sessionIDPlacement).toBe('cookie');
    expect(parsed.sessionIDKey).toBe('x_session');
    // legacy keys must not survive — we never emit both names
    expect((parsed as Record<string, unknown>).sessionPlacement).toBeUndefined();
    expect((parsed as Record<string, unknown>).sessionKey).toBeUndefined();
  });

  it('prefers an explicit new key over a legacy one', () => {
    const parsed = XHttpStreamSettingsSchema.parse({
      sessionPlacement: 'cookie',
      sessionIDPlacement: 'header',
    });
    expect(parsed.sessionIDPlacement).toBe('header');
  });

  it('defaults the new fields to empty', () => {
    const parsed = XHttpStreamSettingsSchema.parse({});
    expect(parsed.sessionIDTable).toBe('');
    expect(parsed.sessionIDLength).toBe('');
  });
});

// Verdicts read off `xray run -test` on 26.6.27, 26.10.10 and 26.12.22; only the one-character
// table was worked out from the core's sum.
describe('validateSessionIDRoom', () => {
  const tooFew = 'sessionIDLengthTooShort';

  it.each([
    ['Base62', '6'],
    ['hex', '8'],
    ['number', '10'],
    ['ab', '31'],
    ['ab', '1-31'],
    ['ABCdef0123', '9-10'],
    ['', ''],
  ])('accepts table %j with length %j', (table, length) => {
    expect(validateSessionIDRoom(table, length)).toBeUndefined();
  });

  it.each([
    ['hex', ''],
    ['Base62', '5'],
    ['hex', '7'],
    ['number', '1-9'],
    ['ab', '30'],
    ['ab', '1-30'],
    ['a', '1-2147483647'],
  ])('refuses table %j with length %j', (table, length) => {
    expect(validateSessionIDRoom(table, length)).toBe(tooFew);
  });
});
