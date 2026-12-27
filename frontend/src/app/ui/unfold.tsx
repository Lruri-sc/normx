import { useEffect, useRef } from 'react';
import type { ComponentProps, ReactNode, RefObject } from 'react';

interface Span {
  top: number;
  bottom: number;
}
/** How far the page has to move for `box`, or the first `most` of it, to be in the clear. */
export function pull(box: Span, clear: Span, most = Infinity): number {
  const up = box.top - clear.top;
  if (up < 0) return up;
  const missing = Math.min(box.bottom, box.top + most) - clear.bottom;
  return Math.max(0, Math.min(missing, up));
}

/** What the bars at the top and the bottom, and a keyboard on the screen, leave free. */
function clearing(): Span {
  const seen = window.visualViewport;
  const free = { top: 0, bottom: seen ? seen.offsetTop + seen.height : window.innerHeight };
  for (const bar of document.querySelectorAll('.bar, .dock')) {
    const { top, bottom, height } = bar.getBoundingClientRect();
    if (!height) continue;
    if (top <= 0) free.top = Math.max(free.top, bottom);
    else free.bottom = Math.min(free.bottom, top);
  }
  return free;
}
function move(top: number, behavior: ScrollBehavior) {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (Math.abs(top) > 1) window.scrollBy({ top, behavior: calm ? 'auto' : behavior });
}

const AIR = 16;
/** For a press that changes something elsewhere on the page. */
export function bringUp(first: Element, last = first) {
  const { top } = first.getBoundingClientRect();
  const { bottom } = last.getBoundingClientRect();
  move(pull({ top: top - AIR, bottom: bottom + AIR }, clearing()), 'smooth');
}

/** The line that was pressed stays in sight, as long as it is no taller than this. */
const LINE = 96;
/** What opens at the edge of the screen pulls the page up as it grows, never its own line away. */
function useInSight(ref: RefObject<HTMLElement | null>, most?: number) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    let tall = 0;
    const watch = new ResizeObserver(() => {
      const grown = el.offsetHeight > tall;
      const first = !tall;
      tall = el.offsetHeight;
      if (!grown) return;
      const { top, bottom } = el.getBoundingClientRect();
      const line = el.previousElementSibling?.getBoundingClientRect().top ?? top;
      const by = pull({ top: Math.max(line, top - LINE), bottom }, clearing(), most);
      // While it unfolds the page keeps pace with it, frame by frame.
      // What grows later on may have been scrolled past on purpose.
      if (by > 0 || first) move(by, el.getAnimations().length ? 'auto' : 'smooth');
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [ref, most]);
}

/** The inside of a line that was opened: enough of it comes up to see what it is. */
const PART = 320;
export function Inset({ children, ...more }: ComponentProps<'div'>) {
  const ref = useRef<HTMLDivElement>(null);
  useInSight(ref, PART);
  return (
    <div className="inset" ref={ref} {...more}>
      {children}
    </div>
  );
}

/** What opens in place, right below the word that opens it. */
export function Unfold({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useInSight(ref);
  return (
    <div className="choose fresh" ref={ref}>
      {children}
    </div>
  );
}
