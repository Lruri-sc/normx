import { useSyncExternalStore } from 'react';

export interface Store<T extends object> {
  get: () => T;
  set: (part: Partial<T> | ((now: T) => Partial<T>)) => void;
  use: <R>(pick: (now: T) => R) => R;
  on: (run: () => void) => () => void;
}

/** A module-level store. `pick` must return a stable value: a primitive or a kept reference. */
export function store<T extends object>(initial: T): Store<T> {
  let now = initial;
  const subs = new Set<() => void>();
  const on = (run: () => void) => {
    subs.add(run);
    return () => {
      subs.delete(run);
    };
  };
  return {
    get: () => now,
    on,
    set(part) {
      now = { ...now, ...(typeof part === 'function' ? part(now) : part) };
      for (const run of subs) run();
    },
    use: <R>(pick: (now: T) => R) =>
      useSyncExternalStore(
        on,
        () => pick(now),
        () => pick(now),
      ),
  };
}

/** A choice this browser remembers. The first one is for who never made it, or made one that is gone. */
export const choice = <T extends string>(key: string, all: readonly T[]) => ({
  read(): T {
    try {
      const kept = localStorage.getItem(key);
      return all.find((one) => one === kept) ?? all[0];
    } catch {
      return all[0];
    }
  },
  write(one: T) {
    try {
      localStorage.setItem(key, one);
    } catch {
      /* Private windows may refuse storage; the choice then lasts for this tab. */
    }
  },
});
