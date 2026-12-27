import { serializeOverride } from '@/lib/hosts/json-override';

import { getIn, setIn } from './path';
import type { Json } from './path';
import type { Lens, Sheet } from './sheet';

/** Runs a function that edits in place on a copy, for logic shared with older code. */
export const onCopy =
  <T>(change: (copy: T) => void) =>
  (now: T): T => {
    const copy = structuredClone(now);
    change(copy);
    return copy;
  };

function at(root: unknown, path: string): unknown {
  let now = root;
  for (const key of path.split('.')) now = (now as Json | undefined)?.[key];
  return now;
}
/** Unlike a sheet's own path, a number here names a key of an object, and empty parents go too. */
function put(root: unknown, path: string, value: unknown): Json {
  const [key, ...rest] = path.split('.');
  const copy = { ...((root as Json | undefined) ?? {}) };
  if (rest.length) {
    const inner = put(copy[key], rest.join('.'), value);
    if (Object.keys(inner).length || copy[key] !== undefined) copy[key] = inner;
  } else if (value === undefined) delete copy[key];
  else copy[key] = value;
  return copy;
}
export const keyed = (path: string): Lens => ({
  at: path,
  get: (now: never) => at(now, path),
  set: (now: never, value) => put(now, path, value === '' ? undefined : value),
});

/** One form over two drafts: each key goes to the sheet that owns it. */
export function either(owns: (key: string) => boolean, a: Sheet, b: Sheet): Sheet {
  const of = (key: string) => (owns(key) ? a : b);
  return {
    id: `${a.id}+${b.id}`,
    now: b.now,
    get: (key) => of(key).get(key),
    was: (key) => of(key).was(key),
    put: (key, value) => of(key).put(key, value),
    putAll: (key, values) => of(Object.keys(values)[0] ?? key).putAll(key, values),
    edit: b.edit,
    problem: (key) => of(key).problem(key),
  };
}

/** One value written two ways: as the server keeps it, and as a row shows it.
 *  Unlike a lens it also works on one item of a list. */
export interface Shape {
  /** Where the value really is, when the row goes by another name. */
  at?: string;
  read: (value: unknown) => unknown;
  /** Gets `undefined` when the row is back to its default. */
  write: (value: unknown, old: unknown) => unknown;
}
export type Shapes = Record<string, Shape>;

export function shaped<T>(sheet: Sheet<T>, shapes: Shapes): Sheet<T> {
  const at = (key: string) => shapes[key]?.at ?? key;
  const read = (key: string, value: unknown) =>
    shapes[key] && value !== undefined ? shapes[key].read(value) : value;
  return {
    ...sheet,
    get: (key) => read(key, sheet.get(at(key))),
    was: (key) => read(key, sheet.was(at(key))),
    put(key, value) {
      const shape = shapes[key];
      sheet.put(at(key), shape ? shape.write(value, sheet.get(at(key))) : value);
    },
    problem: (key) => sheet.problem(at(key)),
  };
}

const text = (value: unknown) => String(value ?? '');
/** A list of words on one line. */
export const words = (at?: string): Shape => ({
  at,
  read: (value) => (Array.isArray(value) ? value.join(', ') : value),
  write: (value) =>
    value === undefined
      ? undefined
      : text(value)
          .split(/[\s,，、]+/)
          .filter(Boolean),
});
/** A list with one item per line, such as the text of a certificate. */
export const lines = (at?: string): Shape => ({
  at,
  read: (value) => (Array.isArray(value) ? value.join('\n') : value),
  write: (value) => (value === undefined ? undefined : value === '' ? [] : text(value).split('\n')),
});
/** Headers, one `Name: value` per line. Some places on the server keep a list per name. */
export const headers = (many: boolean, at?: string): Shape => ({
  at,
  read: (value) =>
    Object.entries((value ?? {}) as Record<string, unknown>)
      .flatMap(([name, all]) =>
        (Array.isArray(all) ? all : [all]).map((v) => `${name}: ${text(v)}`),
      )
      .join('\n'),
  write(value) {
    if (value === undefined) return undefined;
    const all: Record<string, string | string[]> = {};
    for (const line of text(value).split('\n')) {
      const cut = line.includes(':') ? line.indexOf(':') : line.length;
      const name = line.slice(0, cut).trim();
      if (!name) continue;
      const rest = line.slice(cut + 1).trim();
      all[name] = many ? [...((all[name] as string[] | undefined) ?? []), rest] : rest;
    }
    return all;
  },
});
/** A map, one `name = value` per line. */
export const pairs = (at?: string): Shape => ({
  at,
  read: (value) =>
    Object.entries((value ?? {}) as Record<string, unknown>)
      .map(([name, to]) => `${name} = ${text(to)}`)
      .join('\n'),
  write(value) {
    if (value === undefined) return undefined;
    const all: Record<string, string> = {};
    for (const line of text(value).split('\n')) {
      const cut = line.includes('=') ? line.indexOf('=') : line.length;
      const name = line.slice(0, cut).trim();
      if (name) all[name] = line.slice(cut + 1).trim();
    }
    return all;
  },
});
/** Text while it is not valid JSON yet, so nothing typed is lost; saving refuses the text. */
export const jsonText = (at?: string): Shape => ({
  at,
  read: (value) => (typeof value === 'string' ? value : JSON.stringify(value, null, 2)),
  write(value) {
    if (value === undefined || text(value).trim() === '') return undefined;
    try {
      const parsed: unknown = JSON.parse(text(value));
      return typeof parsed === 'object' && parsed !== null ? parsed : value;
    } catch {
      return value;
    }
  },
});
/** One numbered place of a list; the places before it stay, empty if need be. */
export const place = (at: string, i: number): Shape => ({
  at,
  read: (value) => (Array.isArray(value) ? value[i] : undefined),
  write(value, old) {
    const all = Array.isArray(old) ? [...(old as unknown[])] : [];
    while (all.length < i) all.push('');
    all[i] = value ?? '';
    while (all.length && all.at(-1) === '') all.pop();
    return all;
  },
});
/** Numbers that a blank row leaves out. */
export const numbers = (at?: string): Shape => ({
  at,
  read: (value) => (Array.isArray(value) ? value.join(', ') : value),
  write: (value) =>
    value === undefined || text(value).trim() === ''
      ? undefined
      : text(value)
          .split(/[\s,，、]+/)
          .filter(Boolean)
          .map((n) => (/^\d+$/.test(n) ? Number(n) : n)),
});

/** One row over several places that only make sense together, such as `10.0.0.0/24`. */
export interface Fusion {
  of: string[];
  read: (...values: never[]) => unknown;
  /** The new values, by place. */
  write: (value: never, get: (key: string) => unknown) => Json;
}
/** `raw` is the sheet as the server words it, when `sheet` already speaks a form's own words. */
export function fused<T>(
  sheet: Sheet<T>,
  fusions: Record<string, Fusion>,
  raw: Sheet<T> = sheet,
): Sheet<T> {
  const read = (key: string, from: 'get' | 'was') => {
    const fusion = fusions[key];
    if (!fusion) return sheet[from](key);
    const all = fusion.of.map((k) => raw[from](k));
    return all.every((v) => v === undefined) ? undefined : fusion.read(...(all as never[]));
  };
  return {
    ...sheet,
    get: (key) => read(key, 'get'),
    was: (key) => read(key, 'was'),
    put(key, value) {
      const fusion = fusions[key];
      if (fusion) raw.putAll(key, fusion.write(value as never, raw.get));
      else sheet.put(key, value);
    },
    problem: (key) =>
      sheet.problem(key) ?? fusions[key]?.of.map((k) => raw.problem(k)).find(Boolean),
  };
}

/** A block the server keeps as JSON text, as a sheet of its own. Blank fields are left out,
 *  and a block with nothing in it becomes no text at all. */
export function written(sheet: Sheet, key: string): Sheet {
  const read = (from: 'get' | 'was') => parsedText(sheet[from](key));
  const write = (next: unknown) => sheet.put(key, serializeOverride(next));
  return {
    ...sheet,
    id: `${sheet.id}.${key}`,
    get: (path) => getIn(read('get'), path),
    was: (path) => getIn(read('was'), path),
    put: (path, value) => write(path ? setIn(read('get'), path, value) : value),
    putAll: (_, values) =>
      write(Object.entries(values).reduce((now, [p, v]) => setIn(now, p, v), read('get'))),
    problem: (path) => sheet.problem(path ? `${key}.${path}` : key),
  };
}
const parsedText = (value: unknown): Json => {
  try {
    const all: unknown = JSON.parse(String(value || '{}'));
    return typeof all === 'object' && all !== null ? (all as Json) : {};
  } catch {
    return {};
  }
};
