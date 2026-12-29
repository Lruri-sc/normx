/** The focus moves in the same moment as the key or the click that moves it, in ms. */
const MOMENT = 50;
/** A password filler rests no longer between two steps, and nobody writes and moves on as fast. */
const STEP = 100;

/** Tells which way the focus of a form goes: at once where somebody puts it, and otherwise only
 *  where it stays, for a filler runs through all the lines. `filled` is whether it was one. */
export function follow(form: HTMLElement, moved: (filled: boolean) => void) {
  let touched = -Infinity;
  let wrote = -Infinity;
  let filled = false;
  let later = 0;
  const soon = () => {
    window.clearTimeout(later);
    later = window.setTimeout(() => {
      later = 0;
      moved(filled);
    }, STEP);
  };
  // To the page the keys of Safari's own filler are as real as any, so of all keys only Tab counts.
  const hand = (e: Event) => {
    const moves = !(e instanceof KeyboardEvent) || e.key === 'Tab';
    if (e.isTrusted && moves) touched = performance.now();
  };
  const write = () => {
    wrote = performance.now();
    if (later) soon();
  };
  const focus = (e: Event) => {
    const now = performance.now();
    const somebody = now - touched < MOMENT;
    // It let go in between, or its own window was in front and the page hears of it only now.
    const nowhere = !(e as FocusEvent).relatedTarget;
    filled = !somebody && (nowhere || now - wrote < STEP);
    soon();
    if (somebody) moved(false);
  };
  const heard = [
    [document, 'mousedown', hand],
    [document, 'keydown', hand],
    [form, 'input', write],
    [form, 'focusin', focus],
  ] as const;
  for (const [who, what, then] of heard) who.addEventListener(what, then);
  return () => {
    window.clearTimeout(later);
    for (const [who, what, then] of heard) who.removeEventListener(what, then);
  };
}
