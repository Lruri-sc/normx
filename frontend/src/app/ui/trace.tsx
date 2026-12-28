import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

import { calm, fit, LINE_END, lines } from './pens';

/** Seconds until a keystroke is at its highest, and until nothing is left of it. */
const RISE = 0.24;
const GONE = RISE * 7;
/** How far the line moves in a second, and how far apart its points are, in px. */
const SPEED = 180;
const STEP = 1.5;

type Side = 0 | 1;
interface Beat {
  at: number;
  tall: number;
  side: Side;
}
/** Up fast, down slowly and level at both ends: any number of them on top of each other have no kink. */
const bump = (t: number) =>
  t <= 0 || t >= GONE ? 0 : (t / RISE) ** 3 * Math.exp(3 - (3 * t) / RISE);

/** The line chart of the front page before there is anything to show: it rises while somebody types. */
export function Trace({ of }: { of: RefObject<HTMLFormElement | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    const form = of.current;
    const g = el?.getContext('2d');
    if (!el || !form || !g) return undefined;
    let beats: Beat[] = [];
    let raf = 0;
    let room = fit(el);
    const draw = () => {
      raf = 0;
      const { w, h, fine } = room;
      const now = performance.now() / 1000;
      const end = w - LINE_END;
      if (end <= 0) return;
      beats = beats.filter(({ at }) => (now - at - GONE) * SPEED < w);
      const n = Math.ceil(end / STEP) + 1;
      const x = (i: number) => (i / (n - 1)) * end;
      const height = (side: Side) => (_: unknown, i: number) => {
        const t = now - (end - x(i)) / SPEED;
        const sum = beats.reduce(
          (all, b) => all + (b.side === side ? b.tall * bump(t - b.at) : 0),
          0,
        );
        // However fast one types, it never goes through the top.
        return 1 - Math.exp(-1.25 * sum);
      };
      const points = Array.from({ length: n });
      const css = getComputedStyle(el);
      g.setTransform(fine, 0, 0, fine, 0, 0);
      g.globalAlpha = 1;
      g.clearRect(0, 0, w, h);
      lines(
        {
          g,
          w,
          h,
          ink: css.color,
          paper: css.getPropertyValue('--canvas'),
          n,
          x,
          seen: points.map(() => true),
          a: points.map(height(0)),
          b: points.map(height(1)),
          read: -1,
          fade: 0.3 * w,
          lid: 1,
          rest: 0,
        },
        true,
      );
      if (beats.length && !calm.matches) wake();
    };
    const wake = () => {
      raf ||= requestAnimationFrame(draw);
    };
    const typed = ({ target }: Event) => {
      if (calm.matches) return;
      const side = (target as HTMLInputElement).name === 'username' ? 0 : 1;
      beats.push({ at: performance.now() / 1000, tall: 0.25 + Math.random() * 0.5, side });
      wake();
    };
    form.addEventListener('input', typed);
    const size = new ResizeObserver(() => {
      room = fit(el);
      cancelAnimationFrame(raf);
      draw();
    });
    size.observe(el);
    const mode = new MutationObserver(wake);
    mode.observe(document.documentElement, { attributeFilter: ['data-mode'] });
    return () => {
      form.removeEventListener('input', typed);
      size.disconnect();
      mode.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [of]);
  return <canvas ref={canvas} aria-hidden="true" />;
}
