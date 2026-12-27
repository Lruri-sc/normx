import { describe, expect, it } from 'vitest';

import {
  fused,
  headers,
  jsonText,
  lines,
  numbers,
  pairs,
  place,
  shaped,
  words,
  written,
} from '@/app/ui/lens';
import type { Shape } from '@/app/ui/lens';
import { withDefaults } from '@/app/ui/form';
import type { Rows } from '@/app/ui/form';
import { renewalOf } from '@/app/pages/people/renewal';
import { getIn, setIn } from '@/app/ui/path';
import { inside } from '@/app/ui/sheet';
import type { Sheet } from '@/app/ui/sheet';

/** A sheet over a plain value, with what the server had kept apart. */
function over(doc: unknown) {
  let now = doc;
  const sheet: Sheet = {
    id: 'x',
    now,
    get: (key) => getIn(now, key),
    was: (key) => getIn(doc, key),
    put: (key, value) => void (now = setIn(now, key, value)),
    putAll: (_key, values) => {
      for (const [at, value] of Object.entries(values)) now = setIn(now, at, value);
    },
    edit: (_key, change) => void (now = change(now as never)),
    problem: () => undefined,
  };
  return { sheet, now: () => now };
}
const trip = (shape: Shape, value: unknown) => shape.read(shape.write(value, undefined));

describe('values written another way', () => {
  it('keeps every value of a header that comes more than once', () => {
    const shape = headers(true);
    expect(shape.write('Accept: a\nAccept: b\nHost: x.com:8080', undefined)).toEqual({
      Accept: ['a', 'b'],
      Host: ['x.com:8080'],
    });
    expect(trip(shape, 'Accept: a\nAccept: b')).toBe('Accept: a\nAccept: b');
  });

  it('does not lose a header line that has no colon yet', () => {
    expect(headers(false).write('X-One\n\nHost: a', undefined)).toEqual({ 'X-One': '', Host: 'a' });
  });

  it('splits a line at its first equals sign only', () => {
    expect(pairs().write('80=[::1]:80\n:path = /find?a=b', undefined)).toEqual({
      80: '[::1]:80',
      ':path': '/find?a=b',
    });
  });

  it('keeps half-typed JSON as text and turns it into an object once it parses', () => {
    const shape = jsonText();
    expect(shape.write('{"a": 1', undefined)).toBe('{"a": 1');
    expect(shape.write('{"a": 1}', undefined)).toEqual({ a: 1 });
    expect(shape.write('42', undefined)).toBe('42');
    expect(shape.write('  ', {})).toBeUndefined();
  });

  it('fills one numbered place without moving the others', () => {
    expect(place('secrets', 2).write('token', ['id'])).toEqual(['id', '', 'token']);
    expect(place('secrets', 1).write('', ['id', 'key', 'token'])).toEqual(['id', '', 'token']);
    expect(place('secrets', 2).write('', ['id', '', 'token'])).toEqual(['id']);
  });

  it('leaves a word among numbers alone, for the check to find', () => {
    expect(numbers().write('900, x, 256', undefined)).toEqual([900, 'x', 256]);
  });

  it('writes an emptied text as an empty list, not as one empty line', () => {
    expect(lines().write('', ['a'])).toEqual([]);
    expect(lines().write('a\nb', undefined)).toEqual(['a', 'b']);
  });
});

describe('a shaped sheet', () => {
  const rows: Rows = [['alpn', 'text', ['ALPN', 'ALPN'], 'h2, http/1.1']];

  it('reads and writes the real place, also inside an item of a list', () => {
    const { sheet, now } = over({ hosts: [{ snis: ['a', 'b'] }] });
    const form = shaped(inside(sheet, 'hosts.0'), { sni: words('snis') });
    expect(form.get('sni')).toBe('a, b');
    form.put('sni', 'c，d');
    expect(now()).toEqual({ hosts: [{ snis: ['c', 'd'] }] });
  });

  it('leaves out what the server never had once it is back to the default', () => {
    const { sheet, now } = over({});
    const form = withDefaults(shaped(sheet, { alpn: words() }), rows);
    expect(form.get('alpn')).toBe('h2, http/1.1');
    form.put('alpn', 'h3');
    expect(now()).toEqual({ alpn: ['h3'] });
    form.put('alpn', 'h2, http/1.1');
    expect(now()).toEqual({});
  });
});

describe('one row over several places', () => {
  const span = {
    range: {
      of: ['from', 'to'],
      read: (from: number, to: number) => `${from}-${to}`,
      write: (text: string) => {
        const [from, to] = text.split('-').map(Number);
        return { from, to: to || from };
      },
    },
  };

  it('writes all of them at once, and says nothing while there is none', () => {
    const { sheet, now } = over({ other: 1 });
    const row = fused(sheet, span);
    expect(row.get('range')).toBeUndefined();
    row.put('range', '5-9');
    expect(now()).toEqual({ other: 1, from: 5, to: 9 });
    expect(row.get('range')).toBe('5-9');
  });
});

describe('a block the server keeps as text', () => {
  // The server takes any text at all for “set”, so an empty block has to leave none.
  it('is edited field by field, and leaves no text once it is empty', () => {
    const { sheet, now } = over({ mux: '{"enabled":true,"odd":1}' });
    const mux = written(sheet, 'mux');
    mux.put('concurrency', 8);
    expect(JSON.parse((now() as { mux: string }).mux)).toEqual({
      enabled: true,
      odd: 1,
      concurrency: 8,
    });
    mux.put('', {});
    expect((now() as { mux: string }).mux).toBe('');
  });

  it('starts afresh over text that is not JSON', () => {
    const { sheet, now } = over({ mux: 'oops' });
    written(sheet, 'mux').put('enabled', true);
    expect((now() as { mux: string }).mux).toBe('{"enabled":true}');
  });
});

// Three numbers on the server of which only one may count.
describe('how someone is renewed', () => {
  it('goes from one way to another without leaving the first behind', () => {
    const { sheet, now } = over({ client: { reset: 30, email: 'a' } });
    expect(renewalOf(sheet).kind).toBe('days');
    renewalOf(sheet).put('renew', 'month');
    expect(now()).toEqual({ client: { email: 'a', reset: 0, resetDay: 1, resetWeekday: 0 } });
    expect(renewalOf(sheet).kind).toBe('month');
  });

  it('keeps a day of the month that exists', () => {
    const { sheet, now } = over({ client: { resetDay: 1 } });
    renewalOf(sheet).put('renewDate', 45);
    expect(getIn(now(), 'client.resetDay')).toBe(31);
  });
});
