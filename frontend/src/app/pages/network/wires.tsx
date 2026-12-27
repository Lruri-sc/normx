import { useEffect, useLayoutEffect, useRef } from 'react';

export interface Plan {
  /** Every rule on the page, top to bottom; the spine starts at the first. */
  rules: string[];
  /** Entrances that are open and follow these rules. */
  ins: { key: string; cut: boolean }[];
  /** Rules that lead somewhere, and where. */
  outs: { key: string; to: string; cut: boolean }[];
  /** The way one question takes. */
  hot: string[];
}
interface Span {
  l: number;
  r: number;
  y: number;
}
const GAP = 16;

/** Lines leave from the end of a name, gather in a spine beside the rules, then go on to an exit. */
function draw(box: HTMLElement, { rules, ins, outs, hot }: Plan, still: boolean): string {
  const from = box.getBoundingClientRect();
  const at = new Map<string, Span>();
  for (const el of box.querySelectorAll<HTMLElement>('[data-n]')) {
    const name = el.querySelector('b');
    if (!name) continue;
    const range = document.createRange();
    range.selectNodeContents(name);
    const r = range.getBoundingClientRect();
    at.set(el.dataset.n as string, {
      l: r.left - from.left,
      r: r.right - from.left,
      y: r.top + r.height / 2 - from.top,
    });
  }
  const all = (keys: string[]) => keys.map((k) => at.get(k)).filter((s): s is Span => Boolean(s));
  const [first] = all(rules);
  if (!first) return '';
  const n = (v: number) => v.toFixed(1);
  const spine = first.l - 30;
  const left = Math.max(...all(ins.map((e) => e.key)).map((s) => s.r)) + GAP;
  const right = Math.max(...all(rules).map((s) => s.r)) + GAP;
  const bend = (x1: number, y1: number, x2: number, y2: number) => {
    const mid = n((x1 + x2) / 2);
    return `C${mid} ${n(y1)} ${mid} ${n(y2)} ${n(x2)} ${n(y2)}`;
  };
  const comes = (key: string) => {
    const a = at.get(key);
    return a ? `M${n(a.r + GAP)} ${n(a.y)}H${n(left)}${bend(left, a.y, spine, first.y)}` : '';
  };
  const branch = (key: string) => {
    const a = at.get(key);
    if (!a) return '';
    const end = n(first.l - 12);
    return a === first
      ? `M${n(spine)} ${n(a.y)}H${end}`
      : `M${n(spine)} ${n(first.y)}V${n(a.y - 10)}Q${n(spine)} ${n(a.y)} ${n(spine + 10)} ${n(a.y)}H${end}`;
  };
  const goes = ({ key, to }: { key: string; to: string }) => {
    const a = at.get(key);
    const b = at.get(to);
    return a && b
      ? `M${n(a.r + GAP)} ${n(a.y)}H${n(right)}${bend(right, a.y, b.l - GAP, b.y)}`
      : '';
  };
  const quiet = [
    ...ins.filter((e) => !e.cut).map((e) => comes(e.key)),
    ...outs.map((o) => branch(o.key)),
    ...outs.filter((o) => !o.cut).map(goes),
  ].join('');
  const cut = [
    ...ins.filter((e) => e.cut).map((e) => comes(e.key)),
    ...outs.filter((o) => o.cut).map(goes),
  ].join('');
  const lit = [
    ...ins.filter((e) => !e.cut && hot.includes(e.key)).map((e) => [comes(e.key), 0] as const),
    ...outs
      .filter((o) => hot.includes(o.key))
      .flatMap((o) => [[branch(o.key), 100] as const, [goes(o), 180] as const]),
  ];
  return [
    `<path d="${quiet}"/>`,
    cut && `<path class="cut" d="${cut}"/>`,
    ...lit.map(
      ([d, ms]) =>
        `<path class="hot" pathLength="1" style="${still ? 'animation:none' : `animation-delay:${ms}ms`}" d="${d}"/>`,
    ),
  ]
    .filter(Boolean)
    .join('');
}

/** Drawn from where the names really ended up, so it follows the text at any width. */
export function Wires({ plan }: { plan: Plan }) {
  const ref = useRef<SVGSVGElement>(null);
  const shown = useRef({ hot: '', art: '' });
  const now = useRef(plan);
  const paint = () => {
    const svg = ref.current;
    const box = svg?.parentElement;
    if (!svg || !box || getComputedStyle(svg).display === 'none') return;
    const hot = now.current.hot.join('|');
    // Live figures redraw the page every few seconds; the same answer is not drawn in twice.
    const still = hot === shown.current.hot;
    const art = draw(box, now.current, true);
    if (still && art === shown.current.art) return;
    shown.current = { hot, art };
    svg.innerHTML = still ? art : draw(box, now.current, false);
  };
  useLayoutEffect(() => {
    now.current = plan;
    paint();
  });
  useEffect(() => {
    const box = ref.current?.parentElement;
    if (!box) return undefined;
    const watch = new ResizeObserver(paint);
    watch.observe(box);
    void document.fonts?.ready.then(paint);
    return () => watch.disconnect();
  }, []);
  return <svg ref={ref} className="wires" aria-hidden="true" />;
}
