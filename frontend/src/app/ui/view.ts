import type { ReactNode } from 'react';

import { L, NB } from './lang';
import { store } from './store';

export interface Toast {
  /** A new one each time, so the same words said twice are seen to be said twice. */
  id: number;
  text: ReactNode;
  act?: string;
  run?: () => void;
}

/** What is open on the page right now. Moving to another page clears all of it. */
export const view = store<{
  /** The word whose choices are showing. One at a time. */
  open: string;
  /** The list item being edited in place. */
  item: string;
  /** Why the last thing typed into a choice was refused. */
  oops: string;
  busy: string;
  toast: Toast | null;
}>({ open: '', item: '', oops: '', busy: '', toast: null });

export const toggle = (name: string) =>
  view.set((now) => ({ open: now.open === name ? '' : name, oops: '' }));

let timer = 0;
let said = 0;
export function tell(text: ReactNode, act = '', run?: () => void) {
  view.set({ toast: { id: (said += 1), text, act, run } });
  window.clearTimeout(timer);
  timer = window.setTimeout(hush, act ? 6000 : 3200);
}
export function hush() {
  window.clearTimeout(timer);
  if (view.get().toast) view.set({ toast: null });
}

/** Says how many rows were marked instead of saved, once the first of them is in view.
 *  `hidden` runs when none of them is on this page. */
export function marked(n: number, hidden?: () => void): string {
  requestAnimationFrame(() => {
    const first = document.querySelector('.row small.bad');
    if (first) first.scrollIntoView({ block: 'center' });
    else hidden?.();
  });
  return L(
    `${n}${NB}项设置无效，已标出`,
    n === 1 ? '1 invalid setting, marked on the page' : `${n} invalid settings, marked on the page`,
  );
}

/** Runs one thing at a time and shows which one, so a second press does nothing. */
export async function during<R>(id: string, run: () => Promise<R>): Promise<R | undefined> {
  if (view.get().busy) return undefined;
  view.set({ busy: id });
  try {
    return await run();
  } finally {
    view.set({ busy: '' });
  }
}

/** Leaves the item being edited for the one around it, and stands on its line again. */
export function leaveItem() {
  const line = lineOf(view.get().item);
  const around = line?.closest<HTMLElement>('[data-inside]')?.dataset.inside;
  view.set({ item: around ?? '', open: '' });
  line?.focus({ preventScroll: true });
}
const lineOf = (item: string) =>
  document.querySelector<HTMLElement>(`[data-item="${CSS.escape(item)}"]`);

/** The keyboard follows to the first empty field of an item that was just added. */
export const startItem = (id: string) =>
  requestAnimationFrame(() => {
    const boxes = document.querySelectorAll<HTMLInputElement>(
      `[data-inside="${CSS.escape(id)}"] .in`,
    );
    [...boxes].find((box) => !box.value)?.focus({ preventScroll: true });
  });
/** What was pressed may have gone with its item: the keyboard goes to the end of the list then. */
export const keepPlace = (list: string) =>
  requestAnimationFrame(() => {
    if (document.activeElement === document.body) lineOf(list)?.focus({ preventScroll: true });
  });
