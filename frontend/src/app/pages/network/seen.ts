import { store } from '../../ui/store';
import type { Json } from '../../ui/path';

/** What is being asked, and what is ticked. Kept while a rule or an exit is looked at. */
export const asking = store<{ text: string; more: boolean; q: Json }>({
  text: '',
  more: false,
  q: {},
});
export const picking = store<{ on: boolean; keys: ReadonlySet<string>; sure: boolean }>({
  on: false,
  keys: new Set(),
  sure: false,
});
export const stopPicking = () => picking.set({ on: false, keys: new Set(), sure: false });
export const flip = (key: string) =>
  picking.set(({ keys }) => {
    const next = new Set(keys);
    if (!next.delete(key)) next.add(key);
    return { keys: next, sure: false };
  });
