export const POINTS = 60;
/** A moving picture leaves out two values on either side: they tell which way the line is going there. */
export const SPARE = 4;

/** The least of something that is told apart, and how many of a unit make up the next one. */
export type Grain = readonly [least: number, times: number];
export const WHOLE: Grain = [1, 1000];
export const BYTES: Grain = [1024, 1024];
/** Counted in bytes as well, but read as Kbps, Mbps and Gbps. */
export const BITS: Grain = [125, 1000];

/** One picture: up to two series on the same scale, oldest first. */
export interface Track {
  /** Another id is another picture, and that one grows from nothing. */
  id: string;
  /** Seconds between two points. */
  step: number;
  /** Milliseconds; the points in between are evenly spaced. */
  last: number;
  /** `null` where nothing was recorded. */
  a: (number | null)[];
  b?: (number | null)[];
  /** With a ceiling the unused share is drawn as well. */
  limit?: number;
  live?: boolean;
  grain?: Grain;
}
/** How many values wide the picture is. */
export const spanOf = ({ a, live }: Track) => (a.length || POINTS) - (live ? SPARE : 0);
export interface Reading {
  a: number;
  b: number;
  at: number;
}

/** Goes straight from one known value to the next, over holes of up to `most` places. */
export function bridge(values: (number | null)[], most: number) {
  const out = [...values];
  let from = -1;
  values.forEach((to, i) => {
    if (to === null) return;
    const start = values[from] ?? null;
    if (start !== null && i - from - 1 <= most) {
      for (let k = from + 1; k < i; k += 1)
        out[k] = start + ((to - start) * (k - from)) / (i - from);
    }
    from = i;
  });
  return out;
}

/** Through every value and never past one: the rational quadratic of Delbourgo and Gregory. */
export function curve(y: number[]): (t: number) => number {
  const n = y.length;
  if (n < 2) return () => y[0] ?? 0;
  const d = y.slice(1).map((v, i) => v - y[i]);
  const rough = y.map((_, i) => {
    const [before, after] = [d[i - 1] ?? d[i], d[i] ?? d[i - 1]];
    return before * after > 0 ? Math.sign(after) * Math.sqrt(before * after) : 0;
  });
  // It bends as much right before a value as right after it. Any other slope shows as a kink.
  const slope = rough.map((as, i) => {
    if (!as || !i || i === n - 1) return as;
    const [before, after] = [d[i - 1], d[i]];
    const both = 1 / before + 1 / after;
    const far = 2 - rough[i - 1] / before - rough[i + 1] / after;
    return (far + Math.sqrt(far ** 2 + 4 * both * (before + after))) / (2 * both);
  });
  return (t) => {
    const i = Math.min(n - 2, Math.max(0, Math.floor(t)));
    if (!d[i]) return y[i];
    const f = Math.min(1, Math.max(0, t - i));
    const both = f * (1 - f);
    const from = slope[i] / d[i];
    const to = slope[i + 1] / d[i];
    return y[i] + (d[i] * (f * f + from * both)) / (1 + (from + to - 2) * both);
  };
}

/** The stretches that were recorded, as [first, last]. */
export function runs(seen: boolean[]) {
  const out: [number, number][] = [];
  seen.forEach((there, i) => {
    if (!there) return;
    const run = out[out.length - 1];
    if (run?.[1] === i - 1) run[1] = i;
    else out.push([i, i]);
  });
  return out;
}

/** Every stretch that was recorded has a line of its own, which stays level beyond both of its ends. */
export function lineOf(values: (number | null)[]) {
  const line: ((t: number) => number)[] = [];
  for (const [from, to] of runs(values.map((v) => v !== null))) {
    const run = curve(values.slice(from, to + 1) as number[]);
    for (let k = from; k <= to; k += 1) line[k] = (t) => run(t - from);
  }
  return (t: number) => line[Math.round(t)]?.(t) ?? 0;
}

/** The value at the very top of the picture: the ceiling, or whatever went over it. */
export const topOf = ({ limit = 0, a, b = [] }: Track) =>
  Math.max(limit, ...[...a, ...b].map((v) => v ?? 0), 1e-6);
/** The same when the second series stands on the first. */
export const stackTop = ({ limit = 0, a, b = [] }: Track) =>
  Math.max(limit, ...a.map((v, i) => (v ?? 0) + (b[i] ?? 0)), 1e-6);

const NICE = [1, 10, 100].flatMap((tens) => [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8].map((v) => v * tens));
/** What one dot stands for: a round number in the unit it is read in, so the scale moves in steps. */
export function dotOf(track: Track, rows: number): number {
  const top = stackTop(track);
  const { limit, grain: [least, times] = WHOLE } = track;
  if (limit) {
    // The limit runs between two dots, never through one.
    const below = Math.floor((limit / top) * rows);
    return below ? limit / below : top / rows;
  }
  for (const unit of [0, 1, 2, 3, 4].map((power) => times ** power)) {
    const hit = NICE.find((v) => Number.isInteger(v * unit) && v * unit * least * rows >= top);
    if (hit) return hit * unit * least;
  }
  return top / rows;
}
