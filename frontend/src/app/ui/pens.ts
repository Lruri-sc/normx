import { dotOf, lineOf, POINTS, runs, spanOf, stackTop, topOf } from './series';
import type { Reading, Track } from './series';
import { choice, store } from './store';

/** The ways a chart can be drawn. The first one is what everybody starts with. */
export const DRAWINGS = ['mirror', 'line', 'area', 'bars', 'rows', 'dots'] as const;
export type Drawing = (typeof DRAWINGS)[number];
const kept = choice('chartStyle', DRAWINGS);
export const drawing = store<{ now: Drawing }>({ now: kept.read() });
export function setDrawing(now: Drawing) {
  kept.write(now);
  drawing.set({ now });
}

export const calm = matchMedia('(prefers-reduced-motion: reduce)');
const clamp = (v: number, low = 0, high = 1) => Math.max(low, Math.min(high, v));

/** What the picture shows. Heights are shares of it. */
interface Look {
  /** How high the ceiling is, and how far it has faded in: 0 when there is none. */
  lid: number;
  rest: number;
  a: number[];
  b: number[];
}
const mix = (one: Look, two: Look, of: (x: number, y: number) => number): Look => ({
  lid: of(one.lid, two.lid),
  rest: of(one.rest, two.rest),
  a: one.a.map((v, i) => of(v, two.a[i] ?? 0)),
  b: one.b.map((v, i) => of(v, two.b[i] ?? 0)),
});

/** What there is to draw at one moment. */
export interface Shot extends Omit<Look, 'b'> {
  g: CanvasRenderingContext2D;
  w: number;
  h: number;
  ink: string;
  paper: string;
  /** How many marks there are, and the left edge of each. */
  n: number;
  x: (i: number) => number;
  /** Where nothing was recorded there is nothing to draw, not even a zero. */
  seen: boolean[];
  b: number[] | null;
  /** The mark that is being read, or -1. */
  read: number;
  /** How far in from the left a line still comes out of nothing, in px. */
  fade: number;
}

/** How many values came in since then. The clock can’t tell: a busy server answers late. */
function newer(was: Track, is: Track): number {
  const moved = (by: number) =>
    (['a', 'b'] as const).every((side) => {
      const [old, now] = [was[side] ?? [], is[side] ?? []];
      const from = now.length - old.length - by;
      return old.every((v, i) => from + i < 0 || now[from + i] === v);
    });
  for (let by = 0; by < POINTS; by += 1) if (moved(by)) return by;
  return 0;
}

/** Browsers smooth an edge in quarters of a pixel, and on a steep line that shows. Here a pixel is a quarter as big. */
const FINE = 2;
/** Gives a canvas the pixels it needs for the room it has. */
export function fit(canvas: HTMLCanvasElement) {
  const { width: w, height: h } = canvas.getBoundingClientRect();
  const fine = FINE * Math.min(3, devicePixelRatio || 1);
  canvas.width = Math.round(w * fine);
  canvas.height = Math.round(h * fine);
  return { w, h, fine };
}
/** Milliseconds until about a third of a jump is left. */
const EASE = 150;

/** Keeps the values, the clock and the easing. What it looks like is up to `draw`. */
export abstract class Pen {
  /** How many values behind a moving picture is. A curve waits for one more, to know where it turns. */
  static lag = 2;
  /** From one mark to the next, how wide a mark is, and how far in it is read. */
  protected pitch = 1;
  protected mark = 0;
  protected half = 0;
  /** One mark for each value and one that is leaving, and they move. Otherwise only the values do. */
  protected slides = false;
  /** The value at the very top of the picture. */
  protected most: (track: Track) => number = topOf;
  /** How many values wide the picture is. */
  protected span = POINTS;
  private track: Track | null = null;
  private top = 1;
  private up = lineOf([]);
  private down: ((t: number) => number) | null = null;
  private full = 1;
  private drawn: Look = { lid: 1, rest: 0, a: [], b: [] };
  /** How far off that was when it jumped. All of it goes at one pace: marks that catch up one by one make kinks. */
  private owed = this.drawn;
  private jumped = false;
  private leapt = -Infinity;
  private hold = 0;
  private since = 0;
  private painted = 0;
  private raf = 0;
  private w = 0;
  private h = 0;
  private fine = FINE;
  read = -1;

  constructor(private canvas: HTMLCanvasElement) {}
  protected abstract draw(shot: Shot): void;
  /** For marks that depend on the room there is. */
  protected size(_w: number, _h: number) {}

  private get n() {
    if (this.slides) return this.span + 1;
    return Math.max(2, Math.floor((this.w - this.mark) / this.pitch + 1e-6) + 1);
  }
  private get gap() {
    return (this.w - this.mark) / ((this.slides ? this.span : this.n) - 1);
  }
  /** How many values the right edge is behind the newest one. */
  private get late() {
    if (!this.track?.live || calm.matches) return 0;
    if (this.read >= 0) return this.hold;
    const { lag } = this.constructor as typeof Pen;
    return lag - Math.min(1, (performance.now() - this.since) / (this.track.step * 1000));
  }
  /** How far the marks have moved, in marks. */
  private get gone() {
    return this.slides ? 1 - this.late : 0;
  }
  /** The first one that is in the picture, or most of it. */
  private get first() {
    return this.middle(0) < 0 ? 1 : 0;
  }
  /** The mark at this place, and the place of a mark as a share of the width. */
  near(px: number) {
    return Math.round(clamp((px - this.half) / this.gap + this.gone, this.first, this.n - 1));
  }
  middle(i: number) {
    return ((i - this.gone) * this.gap + this.half) / Math.max(1, this.w);
  }
  private get count() {
    return this.track?.a.length ?? 0;
  }
  /** Which value a mark stands for, counted from the oldest. */
  private at(i: number, late = this.late) {
    const oldest = this.count - this.span;
    return oldest + (this.slides ? i - 1 : (i / (this.n - 1)) * (this.span - 1) - late);
  }
  private known(t: number) {
    return t >= 0 && this.track?.a[Math.min(Math.round(t), this.count - 1)] != null;
  }
  private scale(track: Track) {
    this.span = spanOf(track);
    this.size(this.w, this.h);
    this.top = this.most(track);
    if (track.limit) this.full = track.limit / this.top;
  }

  fit() {
    ({ w: this.w, h: this.h, fine: this.fine } = fit(this.canvas));
    if (this.track) this.scale(this.track);
    // At another size nothing is where it was, so there is nothing to catch up with.
    this.jumped = false;
    this.leapt = -Infinity;
    this.paint();
    this.wake();
  }
  show(track: Track) {
    const before = this.track?.id === track.id ? this.track : null;
    if (!before) this.read = -1;
    if (this.read >= 0 && track.live) return;
    if (this.track?.last !== track.last) this.since = performance.now();
    this.track = track;
    this.up = lineOf(track.a);
    this.down = track.b ? lineOf(track.b) : null;
    this.scale(track);
    if (!before) {
      this.drawn = { lid: this.full, rest: 0, a: [], b: [] };
    } else if (this.slides) {
      // What stood at one place is now one to the left of it, and the new one waits at the edge.
      const by = newer(before, track);
      const { a, b } = this.drawn;
      this.drawn = { ...this.drawn, a: a.slice(by), b: b.slice(by) };
    }
    this.jumped = true;
    this.wake();
  }
  point(i: number): Reading | null {
    const { track } = this;
    const t = this.at(i);
    if (!track || !this.known(t)) return null;
    return {
      a: Math.max(0, this.up(t)),
      b: this.down ? Math.max(0, this.down(t)) : 0,
      at: track.last - (this.count - 1 - t) * track.step * 1000,
    };
  }
  /** While a value is being read the picture stands still, and then it has to catch up with the clock. */
  aim(i: number) {
    if (this.read < 0 && i >= 0) this.hold = this.late;
    if (this.read >= 0 && i < 0) this.jumped = true;
    this.read = i < 0 ? -1 : Math.min(this.n - 1, i);
    this.paint();
    this.wake();
  }
  /** From the keyboard: the newest one comes first, and from there it goes 2 px or one mark at a time. */
  step(by: number) {
    const far = by * Math.max(1, Math.round(2 / this.gap));
    this.aim(this.read < 0 ? this.n - 1 : Math.max(this.first, this.read + far));
  }
  /** Tells whether it is still catching up. */
  private paint(): boolean {
    const g = this.canvas.getContext('2d');
    if (!g || !this.w || !this.track) return false;
    const { track, down, n, gap, gone, late } = this;
    const at = Array.from({ length: n }, (_, i) => this.at(i, late));
    const seen = at.map((t) => this.known(t));
    const heights = (line: (t: number) => number) =>
      at.map((t, i) => (seen[i] ? clamp(line(t) / this.top) : 0));
    const goal: Look = {
      lid: this.full,
      rest: track.limit ? 1 : 0,
      a: heights(this.up),
      b: down ? heights(down) : [],
    };
    const now = performance.now();
    if (this.jumped) {
      this.owed = mix(goal, this.drawn, (to, was) => was - to);
      this.leapt = now;
      this.jumped = false;
    }
    const left = calm.matches ? 0 : Math.exp((this.leapt - now) / EASE);
    const moving = left > 0.003;
    this.drawn = moving ? mix(goal, this.owed, (to, off) => to + off * left) : goal;
    const css = getComputedStyle(this.canvas);
    g.setTransform(this.fine, 0, 0, this.fine, 0, 0);
    g.clearRect(0, 0, this.w, this.h);
    this.draw({
      ...this.drawn,
      g,
      w: this.w,
      h: this.h,
      ink: css.color,
      paper: css.getPropertyValue('--canvas'),
      n,
      x: (i) => (i - gone) * gap,
      seen,
      b: down && this.drawn.b,
      read: this.read,
      fade: parseFloat(css.getPropertyValue('--fade')) || 0,
    });
    g.globalAlpha = 1;
    return moving;
  }
  private frame = (now: number) => {
    this.raf = 0;
    if (now - this.painted < 30) {
      this.wake();
      return;
    }
    this.painted = now;
    const moving = this.paint();
    if (moving || (this.track?.live && this.read < 0 && !calm.matches)) this.wake();
  };
  wake() {
    if (!this.raf) this.raf = requestAnimationFrame(this.frame);
  }
  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
}

/** A whole shape between two edges, with nothing where nothing was recorded. */
function slab({ x, seen }: Shot, top: (i: number) => number, floor: (i: number) => number): Path2D {
  const path = new Path2D();
  for (const [from, to] of runs(seen)) {
    path.moveTo(x(from), floor(from));
    for (let i = from; i <= to; i += 1) path.lineTo(x(i), top(i));
    for (let i = to; i >= from; i -= 1) path.lineTo(x(i), floor(i));
    path.closePath();
  }
  return path;
}

/** The left edge of the upright line at the mark that is being read. */
const pin = ({ x, w, read }: Shot) => clamp(Math.round(x(read)) - 1, 0, w - 2);

/** 双向：中线以上是上传，以下是下载，各是实心的一块。细密的竖条会让眼睛累，不要画回去 */
class MirrorPen extends Pen {
  protected draw(shot: Shot) {
    const { g, h, ink, seen, a, b, read, lid, rest } = shot;
    const base = Math.round(h * (b ? 0.5 : 1));
    const ceiling = rest > 0.02;
    const line = ceiling ? base - 1 - Math.round(lid * (base - 1)) : 0;
    const high = (i: number) => base - 1 - Math.max(1, a[i] * (base - 1));
    const low = (i: number) => base + 1 + (b ? b[i] * (h - base - 1) : 0);
    // Whatever goes over the ceiling is parted from the rest, so the line can be seen.
    const cut = line && line + 2;
    const parts: [top: (i: number) => number, floor: number][] = [
      [(i) => Math.max(high(i), cut), base - 1],
    ];
    if (line) parts.push([(i) => Math.min(high(i), line), line]);
    const dim = read < 0 ? 1 : 0.45;
    g.fillStyle = ink;
    if (ceiling) {
      const free = (i: number) => Math.max(line, high(i) - 2);
      g.globalAlpha = 0.07 * rest;
      g.fill(slab(shot, () => line, free));
    }
    g.globalAlpha = 0.62 * dim;
    for (const [top, floor] of parts) g.fill(slab(shot, top, () => floor));
    g.globalAlpha = 0.28 * dim;
    if (b) g.fill(slab(shot, () => base + 1, low));
    if (read < 0 || !seen[read]) return;
    const left = pin(shot);
    g.globalAlpha = 1;
    for (const [top, floor] of parts) g.fillRect(left, top(read), 2, floor - top(read));
    if (b) g.fillRect(left, base + 1, 2, Math.max(1, low(read) - base - 1));
  }
}

/** 分行：每个数字后面跟着自己的一条，画法和双向的上半边一样 */
class RowPen extends MirrorPen {
  protected draw(shot: Shot) {
    super.draw(shot);
    const { g, h, seen, a, read } = shot;
    if (read < 0 || !seen[read]) return;
    // In a row this low a short one is easily lost, so a faint one stands above it.
    g.globalAlpha = 0.24;
    g.fillRect(pin(shot), 0, 2, Math.max(0, h - 3 - Math.max(1, a[read] * (h - 1))));
  }
}

/** Room for the dot at the end of a line. */
export const LINE_END = 4;
/** 折线：两条线从同一条底线往上画，圆点是最新画到的地方。底线跟着线一起淡出；`whole`：它一直通到最左边 */
export function lines(
  { g, w, h, ink, paper, n, x, seen, a, b, read, fade, lid, rest }: Shot,
  whole = false,
) {
  const low = h - 6;
  const y = (v: number) => low - v * (h - 12);
  // Safari draws a long line in pieces that overlap. If it could be seen through, each joint would be a dot.
  const solid = (tone: number) => `color-mix(in srgb, ${ink} ${tone * 100}%, ${paper})`;
  g.lineWidth = 2;
  g.lineJoin = 'round';
  g.lineCap = 'round';
  const line = (v: number[], tone: number) => {
    const [past, later] = [new Path2D(), new Path2D()];
    for (const [from, to] of runs(seen)) {
      const cut = read < 0 ? to : clamp(read, from, to);
      past.moveTo(x(from), y(v[from]));
      for (let i = from; i <= cut; i += 1) past.lineTo(x(i), y(v[i]));
      later.moveTo(x(cut), y(v[cut]));
      for (let i = cut + 1; i <= to; i += 1) later.lineTo(x(i), y(v[i]));
    }
    g.strokeStyle = solid(tone);
    g.stroke(past);
    g.strokeStyle = solid(0.35 * tone);
    g.stroke(later);
  };
  const head = read < 0 ? n - 1 : read;
  const dot = (v: number[], tone: number) => {
    if (!seen[head]) return;
    for (const [radius, color, alpha] of [
      [6, paper, 1],
      [4, ink, tone],
    ] as const) {
      g.fillStyle = color;
      g.globalAlpha = alpha;
      g.beginPath();
      g.arc(x(head), y(v[head]), radius, 0, 7);
      g.fill();
    }
  };
  const level = () => {
    g.fillStyle = ink;
    g.globalAlpha = 0.14;
    g.fillRect(0, low + 1, w, 1);
    g.globalAlpha = 0.14 * rest;
    g.fillRect(0, Math.round(y(lid)) - 1, w, 1);
  };
  if (b) line(b, 0.48);
  line(a, 1);
  if (!whole) level();
  // What is about to leave on the left fades out.
  if (fade) {
    const out = g.createLinearGradient(0, 0, fade, 0);
    out.addColorStop(0, 'transparent');
    out.addColorStop(1, '#000');
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'destination-in';
    g.fillStyle = out;
    g.fillRect(0, 0, w, h);
    g.globalCompositeOperation = 'source-over';
  }
  if (whole) level();
  if (b) dot(b, 0.48);
  dot(a, 1);
}
class LinePen extends Pen {
  protected mark = LINE_END;
  protected draw(shot: Shot) {
    lines(shot);
  }
}

/** 面积：下载接在上传上面，最高处就是总量 */
class AreaPen extends Pen {
  protected most = stackTop;
  protected draw(shot: Shot) {
    const { g, w, h, ink, x, seen, a, b, read, lid, rest } = shot;
    const unit = h - 4;
    const first = (i: number) => h - Math.max(1, a[i] * unit);
    const second = (i: number) => first(i) - 2 - (b ? b[i] * unit : 0);
    const dim = read < 0 ? 1 : 0.45;
    g.fillStyle = ink;
    g.globalAlpha = 0.14 * rest;
    g.fillRect(0, Math.round(h - lid * unit) - 1, w, 1);
    g.globalAlpha = 0.86 * dim;
    g.fill(slab(shot, first, () => h));
    g.globalAlpha = 0.22 * dim;
    if (b) g.fill(slab(shot, second, (i) => first(i) - 2));
    if (read < 0 || !seen[read]) return;
    g.globalAlpha = 1;
    g.fillRect(clamp(Math.round(x(read)), 0, w - 1), 0, 1, h);
  }
}

/** 柱状：每次记录一根，下载接在上传上面 */
class BarPen extends Pen {
  static lag = 1;
  protected slides = true;
  protected most = stackTop;
  protected size(w: number) {
    this.mark = Math.max(2, Math.round((w / this.span) * 0.7));
    this.half = this.mark / 2;
  }
  protected draw({ g, w, h, ink, n, x, seen, a, b, read, lid, rest }: Shot) {
    const wide = this.mark;
    const unit = h - 2;
    const block = (i: number, floor: number, tall: number, tone: number, topmost: boolean) => {
      const round = topmost ? Math.min(3, wide / 3, tall) : 0;
      const path = new Path2D();
      path.roundRect(x(i), floor - tall, wide, tall, [round, round, 0, 0]);
      g.globalAlpha = tone;
      g.fill(path);
    };
    g.fillStyle = ink;
    g.globalAlpha = 0.14 * rest;
    g.fillRect(0, Math.round(h - lid * unit) - 1, w, 1);
    for (let i = 0; i < n; i += 1) {
      if (!seen[i]) continue;
      const dim = read < 0 || read === i ? 1 : 0.4;
      const first = Math.max(1, a[i] * unit);
      const second = b ? b[i] * unit - 1 : 0;
      if (read === i) block(i, h, h, 0.06, true);
      block(i, h, first, 0.86 * dim, second < 1);
      if (second >= 1) block(i, h - first - 1, second, 0.24 * dim, true);
    }
  }
}

const CELL = 7;
const DOT = 4;
const FAR = 0.36;
/** How many dots fit above each other in the height a chart has on a computer. */
export const DOT_ROWS = 32;
/** 点阵：一个点是固定的一份 */
class DotPen extends Pen {
  protected pitch = CELL;
  protected mark = DOT;
  protected half = DOT / 2;
  private rows = DOT_ROWS;
  private grid?: { key: string; path: Path2D };
  protected most = (track: Track) => dotOf(track, this.rows) * this.rows;
  protected size(_w: number, h: number) {
    this.rows = Math.max(1, Math.round(h / CELL));
  }
  protected draw({ g, w, h, ink, n, x, seen, a, b, read, lid, rest }: Shot) {
    const { rows } = this;
    /** As many as there is room for, or as many as the server can take. */
    const empty = rest > 0 ? Math.round(lid * rows) : rows;
    const dot = (path: Path2D, i: number, row: number) => {
      const y = h - DOT / 2 - row * CELL;
      path.moveTo(x(i) + DOT, y);
      path.arc(x(i) + DOT / 2, y, DOT / 2, 0, 7);
    };
    const key = `${w} ${h} ${empty}`;
    if (this.grid?.key !== key) {
      const path = new Path2D();
      for (let i = 0; i < n; i += 1) for (let row = 0; row < empty; row += 1) dot(path, i, row);
      this.grid = { key, path };
    }
    g.fillStyle = ink;
    g.globalAlpha = 0.09;
    g.fill(this.grid.path);
    /** The first series fills up from the bottom, the second goes on from there. */
    const tone = (i: number, row: number) => {
      const first = a[i] * rows;
      const lit = clamp(first - row);
      return lit + (clamp(first + (b ? b[i] * rows : 0) - row) - lit) * FAR;
    };
    const dim = read < 0 ? 1 : 0.4;
    const [near, far] = [new Path2D(), new Path2D()];
    const alone = (i: number, row: number, alpha: number) => {
      const path = new Path2D();
      dot(path, i, row);
      g.globalAlpha = alpha;
      g.fill(path);
    };
    for (let i = 0; i < n; i += 1) {
      if (!seen[i]) continue;
      for (let row = 0; row < rows; row += 1) {
        const dark = tone(i, row);
        if (dark < 0.02 && (i !== read || row >= empty)) break;
        if (i === read) alone(i, row, clamp(dark * 1.6, 0.2));
        else if (dark > 0.98) dot(near, i, row);
        else if (Math.abs(dark - FAR) < 0.01) dot(far, i, row);
        else alone(i, row, dark * dim);
      }
    }
    g.globalAlpha = dim;
    g.fill(near);
    g.globalAlpha = FAR * dim;
    g.fill(far);
  }
}

export const PENS: Record<Drawing, { new (canvas: HTMLCanvasElement): Pen; lag: number }> = {
  mirror: MirrorPen,
  line: LinePen,
  area: AreaPen,
  bars: BarPen,
  rows: RowPen,
  dots: DotPen,
};
