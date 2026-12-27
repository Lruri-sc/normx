export type Json = Record<string, unknown>;

const isIndex = (key: string) => /^\d+$/.test(key);
const bag = (value: unknown): value is Json => typeof value === 'object' && value !== null;

export function getIn(root: unknown, path: string): unknown {
  let at: unknown = root;
  if (!path) return root;
  for (const key of path.split('.')) {
    if (!bag(at)) return undefined;
    at = at[key];
  }
  return at;
}

/** Copies only what is on the way, so untouched branches keep their identity. */
export function setIn<T>(root: T, path: string, value: unknown): T {
  const [key, ...rest] = path.split('.');
  const from: unknown = bag(root) ? root : isIndex(key) ? [] : {};
  const copy = (Array.isArray(from) ? [...from] : { ...(from as Json) }) as Json;
  if (rest.length) copy[key] = setIn(copy[key], rest.join('.'), value);
  else if (value === undefined && !Array.isArray(copy)) delete copy[key];
  else copy[key] = value;
  return copy as T;
}

export function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!bag(a) || !bag(b) || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every((key) => key in b && same(a[key], b[key]));
}
