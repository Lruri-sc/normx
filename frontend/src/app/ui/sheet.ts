import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';

import { L } from './lang';
import { getIn, same, setIn } from './path';
import type { Json } from './path';

/** What a form reads from and writes to. A form never knows whether it edits something that
 *  exists (a draft of it, applied from the dock) or something being made. */
export interface Sheet<T = unknown> {
  id: string;
  now: T;
  get: (key: string) => unknown;
  /** What the server has, before any change. */
  was: (key: string) => unknown;
  put: (key: string, value: unknown) => void;
  /** One change that sets several places, such as a new pair of keys. */
  putAll: (key: string, values: Json) => void;
  /** A change that touches several places but counts as one. `now` is the whole document. */
  edit: (key: string, change: (now: never) => unknown, clears?: string[]) => void;
  problem: (key: string) => string | undefined;
}

export type Problems = Record<string, string>;
/** Saved, with more to say than that: it may take effect a little later. */
export class Done {
  constructor(readonly text: string) {}
}
export type Saved = true | Done | string | Problems;
export type Save<T> = (next: T, base: T) => Promise<Saved>;

interface Change {
  key: string;
  run: (now: unknown) => unknown;
}
interface Draft {
  id: string;
  name: string;
  base: unknown;
  now: unknown;
  /** In the order they were made; a refresh from the server replays them on top. */
  changes: Change[];
  problems: Problems;
  save: Save<unknown>;
  risky?: (keys: string[]) => boolean;
  fresh?: () => Promise<unknown>;
  turn: number;
  version: number;
}

const setAll = <T>(now: T, values: Json): T =>
  Object.entries(values).reduce((next, [path, value]) => setIn(next, path, value), now);

const isEmpty = (at: unknown) =>
  typeof at === 'object' && at !== null && !Array.isArray(at) && !Object.keys(at).length;
/** A value taken away again takes the places that were only made for it along. */
function placed(now: unknown, path: string, value: unknown, base: unknown): unknown {
  const next = setIn(now, path, value);
  const up = path.slice(0, Math.max(path.lastIndexOf('.'), 0));
  if (value !== undefined || !up || /(^|\.)\d+$/.test(up)) return next;
  return isEmpty(getIn(next, up)) && getIn(base, up) === undefined
    ? placed(next, up, undefined, base)
    : next;
}

const drafts = new Map<string, Draft>();
const subs = new Set<() => void>();
let sums: { count: number; risky: boolean } = { count: 0, risky: false };

const keysOf = (changes: Change[]) => [...new Set(changes.map((c) => c.key))];
function changed(draft?: Draft) {
  if (draft) draft.version += 1;
  const all = [...drafts.values()].filter((d) => d.changes.length);
  sums = {
    count: all.reduce((n, d) => n + keysOf(d.changes).length, 0),
    risky: all.some((d) => d.risky?.(keysOf(d.changes)) ?? false),
  };
  for (const run of subs) run();
}
const subscribe = (run: () => void) => {
  subs.add(run);
  return () => {
    subs.delete(run);
  };
};

const played = (base: unknown, changes: Change[]) =>
  changes.reduce((now, change) => change.run(now), base);

/** What is still wrong once these places have been changed, and all there is inside them. */
function settled(problems: Problems, places: string[]): Problems {
  const left = Object.entries(problems).filter(
    ([at]) => !places.some((place) => at === place || at.startsWith(`${place}.`)),
  );
  return left.length === Object.keys(problems).length ? problems : Object.fromEntries(left);
}

function record(draft: Draft, key: string, run: Change['run'], clears: string[] = []) {
  const kept = draft.changes.filter(
    (c) => c.key === key || !clears.some((at) => c.key === at || c.key.startsWith(`${at}.`)),
  );
  // Typing on in the same place rewrites its own change; anything in between stays in between.
  if (kept.at(-1)?.key === key) kept.pop();
  draft.changes = [...kept, { key, run }];
  draft.now = played(draft.base, draft.changes);
  // A value put back where it was is no change at all.
  const without = draft.changes.filter((c) => c.key !== key);
  if (same(played(draft.base, without), draft.now)) draft.changes = without;
  draft.problems = settled(draft.problems, [key, ...clears]);
  changed(draft);
}

export interface DraftOptions<T> {
  /** Shown when saving fails, so it is clear what did not go through. */
  name: string;
  save: Save<T>;
  /** Changes that restart the panel say so before they are applied. */
  risky?: (keys: string[]) => boolean;
  /** What the server has at this moment. A document saved as a whole is laid over it, so
   *  that nothing changed elsewhere in the meantime is undone. */
  fresh?: () => Promise<T>;
  /** Saved ahead of the others, because they change what it has written. */
  first?: boolean;
  /** Saved after the others: the panel may not be here any more afterwards. */
  last?: boolean;
}

/** A draft of something the server already has. It outlives the page, so changes made on
 *  several pages are applied together, and a refresh from the server slides in underneath. */
export function useDraft<T>(
  id: string,
  base: T | undefined,
  options: DraftOptions<T>,
): Sheet<T> | null {
  const { name, save, risky, fresh, first = false, last = false } = options;
  const turn = Number(last) - Number(first);
  useEffect(() => {
    if (base === undefined) return;
    const draft = drafts.get(id);
    if (!draft) {
      drafts.set(id, {
        id,
        name,
        base,
        now: base,
        changes: [],
        problems: {},
        save: save as Save<unknown>,
        risky,
        fresh,
        turn,
        version: 0,
      });
      changed();
      return;
    }
    draft.save = save as Save<unknown>;
    draft.fresh = fresh;
    draft.name = name;
    if (draft.base === base) return;
    draft.base = base;
    draft.now = played(base, draft.changes);
    changed(draft);
  }, [id, base, name, save, risky, fresh, turn]);

  const seen = useSyncExternalStore(
    subscribe,
    () => drafts.get(id)?.version ?? -1,
    () => -1,
  );
  return useMemo(() => {
    const draft = drafts.get(id);
    if (!draft && base === undefined) return null;
    const at = draft ?? { now: base, base, problems: {} as Problems };
    const live = () => drafts.get(id);
    return {
      id,
      now: at.now as T,
      get: (key) => getIn(at.now, key),
      was: (key) => getIn(at.base, key),
      put(key, value) {
        const target = live();
        // Replacing a list as a whole must not leave edits of its old items behind.
        if (target) record(target, key, (now) => placed(now, key, value, target.base), [key]);
      },
      putAll(key, values) {
        const target = live();
        if (!target) return;
        const run = (now: unknown) =>
          Object.entries(values).reduce((all, [at, v]) => placed(all, at, v, target.base), now);
        record(target, key, run, Object.keys(values));
      },
      edit(key, change, clears) {
        const target = live();
        if (target) record(target, key, change as (now: unknown) => unknown, clears);
      },
      problem: (key) => at.problems[key],
    };
    // `seen` moves whenever this draft changes; the draft itself is mutable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, base, seen]);
}

export function useDrafts() {
  return useSyncExternalStore(
    subscribe,
    () => sums,
    () => sums,
  );
}
export const hasChanges = () => sums.count > 0;
export const isChanged = (id: string) => Boolean(drafts.get(id)?.changes.length);

export function discard(id?: string) {
  for (const draft of drafts.values()) {
    if (id && draft.id !== id) continue;
    draft.changes = [];
    draft.problems = {};
    draft.now = draft.base;
    draft.version += 1;
  }
  changed();
}
/** Whatever it described is gone, and its unsaved changes with it. */
export function forget(id: string) {
  if (drafts.delete(id)) changed();
}

export interface Outcome {
  saved: string[];
  failed: { name: string; why: string }[];
  problems: number;
  /** What there is to say beyond “applied”. */
  said?: string;
  /** What the first problem says, for when its row is not on this page. */
  first?: string;
}
async function send(draft: Draft): Promise<{ answer: Saved; next: unknown; sent: Set<Change> }> {
  let sent = new Set<Change>();
  let next = draft.now;
  try {
    if (draft.fresh) {
      draft.base = await draft.fresh();
      draft.now = played(draft.base, draft.changes);
    }
    sent = new Set(draft.changes);
    next = draft.now;
    return { answer: await draft.save(next, draft.base), next, sent };
  } catch (e) {
    return { answer: e instanceof Error ? e.message : String(e), next, sent };
  }
}
export async function apply(): Promise<Outcome> {
  const outcome: Outcome = { saved: [], failed: [], problems: 0 };
  const waiting = [...drafts.values()]
    .filter((d) => d.changes.length)
    .sort((a, b) => a.turn - b.turn);
  for (const draft of waiting) {
    const { answer, next, sent } = await send(draft);
    if (answer === true || answer instanceof Done) {
      outcome.saved.push(draft.name);
      if (answer !== true) outcome.said = answer.text;
      draft.base = next;
      // Something typed while saving is still unsaved.
      draft.changes = draft.changes.filter((c) => !sent.has(c));
      draft.problems = {};
      draft.now = played(next, draft.changes);
    } else if (typeof answer === 'string') {
      outcome.failed.push({ name: draft.name, why: answer });
    } else {
      draft.problems = answer;
      outcome.problems += Object.keys(answer).length;
      outcome.first ??= `${draft.name}${L('：', ': ')}${Object.values(answer)[0]}`;
    }
    changed(draft);
  }
  return outcome;
}

/** The same sheet for something that does not exist yet: nothing is kept once you leave.
 *  What it started with stands in for what the server has. */
export function useBlank<T>(initial: T | (() => T), id = 'new') {
  const [now, setNow] = useState<T>(initial);
  const [first] = useState(now);
  const [problems, setProblems] = useState<Problems>({});
  const clear = useCallback(
    (...places: string[]) => setProblems((old) => settled(old, places)),
    [],
  );
  const sheet = useMemo<Sheet<T>>(
    () => ({
      id,
      now,
      get: (key) => getIn(now, key),
      was: (key) => getIn(first, key),
      put(key, value) {
        clear(key);
        setNow((old) => setIn(old, key, value));
      },
      putAll(key, values) {
        clear(key, ...Object.keys(values));
        setNow((old) => setAll(old, values));
      },
      edit(key, change) {
        clear(key);
        setNow(change as (now: T) => T);
      },
      problem: (key) => problems[key],
    }),
    [id, now, first, problems, clear],
  );
  return { sheet, setNow, setProblems };
}

/** Only to look at: what is already known, until the rest arrives. */
export const still = <T>(now: T): Sheet<T> => ({
  id: 'still',
  now,
  get: (key) => getIn(now, key),
  was: (key) => getIn(now, key),
  put: () => {},
  putAll: () => {},
  edit: () => {},
  problem: () => undefined,
});

/** How a row's short key is found in, and written to, what the server stores. */
export type Lens =
  | string
  | {
      get: (now: never) => unknown;
      set: (now: never, value: unknown) => unknown;
      clears?: string[];
      /** Where a check says what is wrong with it. */
      at?: string;
    };
export type Lenses = Record<string, Lens>;

/** The same sheet, spoken to in a form's own words. */
export function through<T>(sheet: Sheet<T>, lenses: Lenses, prefix = ''): Sheet<T> {
  // `certs.0.key` follows the lens of `certs`: items of a list need no lens of their own.
  const find = (key: string): [Lens, string] => {
    if (key in lenses) return [lenses[key], ''];
    const parts = key.split('.');
    for (let n = parts.length - 1; n > 0; n -= 1) {
      const head = parts.slice(0, n).join('.');
      if (head in lenses) return [lenses[head], parts.slice(n).join('.')];
    }
    return [`${prefix}${key}`, ''];
  };
  const spot = (lens: string, rest: string) => (rest ? `${lens}.${rest}` : lens);
  const read = (key: string, from: 'get' | 'was') => {
    const [lens, rest] = find(key);
    if (typeof lens === 'string') return sheet[from](spot(lens, rest));
    const root = from === 'get' ? sheet.now : sheet.was('');
    if (root === undefined) return undefined;
    const whole = lens.get(root as never);
    return rest ? getIn(whole, rest) : whole;
  };
  const write = (now: T, key: string, value: unknown): T => {
    const [lens, rest] = find(key);
    if (typeof lens === 'string') return setIn(now, spot(lens, rest), value);
    return lens.set(now as never, rest ? setIn(lens.get(now as never), rest, value) : value) as T;
  };
  const clearsOf = (key: string) => {
    const [lens, rest] = find(key);
    return typeof lens === 'string' ? [spot(lens, rest)] : (lens.clears ?? []);
  };
  return {
    id: `${sheet.id}:${prefix}`,
    now: sheet.now,
    get: (key) => read(key, 'get'),
    was: (key) => read(key, 'was'),
    put(key, value) {
      const [lens, rest] = find(key);
      if (typeof lens === 'string') sheet.put(spot(lens, rest), value);
      else sheet.edit(key, (now: T) => write(now, key, value), lens.clears);
    },
    putAll(key, values) {
      const all = Object.entries(values);
      sheet.edit(
        key,
        (now: T) => all.reduce((next, [k, value]) => write(next, k, value), now),
        all.flatMap(([k]) => clearsOf(k)),
      );
    },
    edit: sheet.edit,
    problem(key) {
      const [lens, rest] = find(key);
      const at = typeof lens === 'string' ? lens : lens.at;
      return (at && sheet.problem(spot(at, rest))) || sheet.problem(key);
    },
  };
}
/** One item of a list, or any part of the whole, as a sheet of its own. */
export const inside = <T>(sheet: Sheet<T>, path: string): Sheet<T> => {
  const to = (key: string) => (key ? `${path}.${key}` : path);
  return {
    ...sheet,
    id: `${sheet.id}.${path}`,
    get: (key) => sheet.get(to(key)),
    was: (key) => sheet.was(to(key)),
    put: (key, value) => sheet.put(to(key), value),
    putAll: (key, values) =>
      sheet.putAll(
        to(key),
        Object.fromEntries(Object.entries(values).map(([k, value]) => [to(k), value])),
      ),
    problem: (key) => sheet.problem(to(key)),
  };
};
