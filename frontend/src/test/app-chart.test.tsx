import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { metricOf } from '@/app/data/server';
import { Settings } from '@/app/pages/settings';
import { Chart } from '@/app/ui/chart';
import { Mini } from '@/app/ui/parts';
import { DRAWINGS, PENS, setDrawing } from '@/app/ui/pens';
import type { Track } from '@/app/ui/series';
import { SpotProvider } from '@/app/ui/spot';
import { Trace } from '@/app/ui/trace';
import { queryClient } from '@/queryClient';

import { FRESH } from './fresh-settings';

const MB = 1024 * 1024;
const LAST = Date.UTC(2026, 11, 26, 12);
/** Each value says which place it has, so what is read tells where it was read. */
const steps = (n: number) => Array.from({ length: n }, (_, i) => i);
const room = (width: number, height: number) => () => ({ left: 0, width, height }) as DOMRect;

/** Everything filled with a rounded top, as [left edge, height], and every dot, as [middle, height]. */
let blocks: [number, number][] = [];
let dots: [number, number][] = [];
class Path {
  blocks: [number, number][] = [];
  dots: [number, number][] = [];
  roundRect(x: number, _y: number, _w: number, tall: number) {
    this.blocks.push([Math.round(x), Math.round(tall)]);
  }
  moveTo() {}
  arc(x: number, y: number) {
    this.dots.push([Math.round(x), 224 - Math.round(y)]);
  }
}
const pencil = new Proxy(
  {
    fill: (path?: Path) => {
      blocks.push(...(path?.blocks ?? []));
      dots.push(...(path?.dots ?? []));
    },
  } as Record<string, unknown>,
  { get: (own, name: string) => own[name] ?? (() => undefined), set: () => true },
);
const paper = (draws = false) => {
  const el = document.createElement('canvas');
  el.getBoundingClientRect = room(1040, 224);
  el.getContext = (() => (draws ? pencil : null)) as unknown as typeof el.getContext;
  return el;
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  act(() => setDrawing('mirror'));
  localStorage.clear();
});

describe.each(DRAWINGS)('drawn as %s', (as) => {
  it('tells what was going on at the place that is pointed at', () => {
    const pen = new PENS[as](paper());
    pen.fit();
    pen.show({ id: 'x', step: 60, last: LAST, a: steps(60), b: steps(60).map((v) => v * 2) });
    for (const px of [260, 520, 780, 1039]) {
      pen.aim(pen.near(px));
      const read = pen.point(pen.read);
      expect(Math.abs((read?.a ?? NaN) - (px / 1040) * 59)).toBeLessThan(0.55);
      expect(read?.b).toBeCloseTo(2 * (read?.a ?? NaN));
      expect((LAST - (read?.at ?? NaN)) / 60_000).toBeCloseTo(59 - (read?.a ?? NaN));
      expect(Math.abs(pen.middle(pen.read) * 1040 - px)).toBeLessThan(10);
    }
  });

  it('has nothing to tell where nothing was recorded', () => {
    const pen = new PENS[as](paper());
    pen.fit();
    pen.show({ id: 'x', step: 60, last: LAST, a: steps(60).map((v) => (v < 30 ? null : v)) });
    pen.aim(pen.near(260));
    expect(pen.point(pen.read)).toBeNull();
  });
});

/** Every outline that is filled or drawn as a line, point by point. */
class Outline {
  drawn: [number, number][][] = [];
  moveTo(x: number, y: number) {
    this.drawn.push([[x, y]]);
  }
  lineTo(x: number, y: number) {
    this.drawn[this.drawn.length - 1].push([x, y]);
  }
  rect(x: number, y: number, wide: number, tall: number) {
    this.drawn.push([
      [x, y],
      [x + wide, y + tall],
    ]);
  }
  roundRect = this.rect;
  arc() {}
  closePath() {}
}
/** A sheet that hands over whatever is drawn on it, and how see-through that was. */
const sheet = (take: (path: Outline, alpha: number) => void) => {
  vi.stubGlobal('Path2D', Outline);
  const own = {
    globalAlpha: 1,
    fill: (path?: Outline) => path && take(path, own.globalAlpha as number),
    stroke: (path: Outline) => take(path, own.globalAlpha as number),
    createLinearGradient: () => ({ addColorStop() {} }),
  } as Record<string, unknown>;
  const el = paper();
  el.getContext = (() =>
    new Proxy(own, {
      get: (_, name: string) => own[name] ?? (() => undefined),
      set: (_, name: string, value) => {
        own[name] = value;
        return true;
      },
    })) as unknown as typeof el.getContext;
  return el;
};

// After a restart it rose from the bottom, as if the server had been idle before.
it('leaves the small picture empty where nothing was recorded', () => {
  const { container } = render(<Mini values={[null, null, 5, 5, null, null, 5, 5]} />);
  const shapes = (container.querySelector('path')?.getAttribute('d') ?? '')
    .split('z')
    .map((shape) => [...shape.matchAll(/([\d.]+) ([\d.]+)/g)].map(([, x, y]) => [+x, +y]));
  const tops = shapes.filter((points) => points.length).map((points) => points.slice(1, -1));
  expect(tops.map((points) => [points[0][0], points[points.length - 1][0]])).toEqual([
    [7, 15],
    [26, 32],
  ]);
  expect(new Set(tops.flat().map(([, y]) => y))).toEqual(new Set([0]));
});

// Safari draws a long line in pieces that overlap, and each of those places was a dark dot in a faint line.
it('draws lines nothing can be seen through, whether one is being read or not', () => {
  const alphas: number[] = [];
  const pen = new PENS.line(sheet((_, alpha) => alphas.push(alpha)));
  pen.show({ id: 'x', step: 60, last: LAST, a: steps(60), b: steps(60) });
  pen.fit();
  pen.aim(pen.near(520));
  pen.stop();
  expect(new Set(alphas)).toEqual(new Set([1]));
});

/** A sheet that knows, for each thing drawn on it, how much of that is left at a place across the picture. */
const slate = () => {
  vi.stubGlobal('Path2D', Outline);
  type Strength = (x: number) => number;
  const things: Strength[] = [];
  const own: Record<string, unknown> = {
    globalAlpha: 1,
    createLinearGradient: (from: number, _: number, to: number) =>
      Object.assign((x: number) => Math.min(1, (x - from) / (to - from)), { addColorStop() {} }),
    stroke: ({ drawn }: Outline) =>
      things.push((x) => Number(drawn.some((at) => at[0][0] <= x && x < at[at.length - 1][0]))),
    fillRect: (from: number, _: number, wide: number) => {
      const { globalAlpha: alpha, fillStyle: ink } = own;
      if (own.globalCompositeOperation === 'destination-in')
        things.forEach((was, i) => (things[i] = (x) => was(x) * (ink as Strength)(x)));
      else things.push((x) => (from <= x && x < from + wide ? (alpha as number) : 0));
    },
  };
  const pencil = new Proxy(own, {
    get: (_, name: string) => own[name] ?? (() => undefined),
    set: (_, name: string, value) => {
      own[name] = value;
      return true;
    },
  });
  /** Of everything that can be seen near the right edge: how much of it is left at these places. */
  const left = (...places: number[]) =>
    things
      .filter((strong) => strong(900) > 0)
      .map((strong) => places.map((x) => +(strong(x) / strong(900)).toFixed(3)));
  return { pencil: pencil as unknown as CanvasRenderingContext2D, left };
};

// Yesterday was cut off at the edge, and next to what did fade the level line below it went on alone.
it.each([
  ['right now', true],
  ['a day', false],
])('lets a line come out of nothing on the left, and all that belongs to it: %s', (_, live) => {
  const { pencil: g, left } = slate();
  const el = paper();
  el.getContext = (() => g) as unknown as typeof el.getContext;
  el.style.setProperty('--fade', '300px');
  document.body.append(el);
  const pen = new PENS.line(el);
  pen.show({ id: 'x', step: 2, last: LAST, live, a: steps(60), b: steps(60) });
  pen.fit();
  pen.stop();
  el.remove();
  // Download, upload and the level line.
  expect(left(0, 150, 300, 1000)).toEqual([
    [0, 0.5, 1, 1],
    [0, 0.5, 1, 1],
    [0, 0.5, 1, 1],
  ]);
});

// Hundreds of thin upright stripes shimmered and tired the eyes, so there may only be whole shapes.
describe.each([DRAWINGS[0], 'rows'] as const)('whole shapes, drawn as %s', (as) => {
  /** What is filled, piece by piece, as [highest, lowest] point. */
  let pieces: [number, number][] = [];
  const show = (track: Partial<Track>) => {
    const pen = new PENS[as](
      sheet(({ drawn }) => {
        const ends = drawn.map((points): [number, number] => {
          const ys = points.map(([, y]) => y);
          return [Math.min(...ys), Math.max(...ys)];
        });
        pieces.push(...ends.filter(([high, low]) => low - high > 0.5));
      }),
    );
    pen.show({ id: 'x', step: 60, last: LAST, a: steps(60), ...track });
    pieces = [];
    pen.fit();
    pen.stop();
  };

  it('is one shape above the middle and one below it', () => {
    show({});
    expect(pieces).toEqual([[0, 223]]);
    show({ b: steps(60).map((v) => v / 2) });
    expect(pieces).toEqual([
      [0, 111],
      [113, 168.5],
    ]);
  });

  it('breaks only where nothing was recorded', () => {
    show({ a: steps(60).map((v) => (v > 20 && v < 30 ? null : 59)) });
    expect(pieces).toEqual([
      [0, 223],
      [0, 223],
    ]);
  });

  // Half of it is far over the ceiling and half of it by less than a pixel, which was painted twice.
  it('parts what is over the ceiling from what is below it', () => {
    show({ a: steps(60).map((i) => (i < 30 ? 59 : 29.8)), limit: 29.5 });
    expect(pieces).toEqual([
      [113, 223],
      [0, 111],
    ]);
  });
});

describe.each(['mirror', 'line', 'area', 'rows'] as const)('a moving curve, drawn as %s', (as) => {
  /** Quiet, but for a peak now and then: that is where every fault shows. */
  const traffic = (i: number) => (i % 7 === 3 ? 90 : 4 + ((i * 37) % 11));
  const live = (from: number): Track => ({
    id: 'net/live',
    step: 2,
    last: LAST + from * 2000,
    live: true,
    a: steps(60).map((i) => traffic(i + from)),
  });
  let shapes: [number, number][][] = [];
  const start = (track: Track) => {
    const pen = new PENS[as](sheet(({ drawn }) => shapes.push(...drawn)));
    pen.show(track);
    pen.fit();
    return pen;
  };
  /** The highest it is at each place across the picture, as it stands right now. */
  const look = (pen: ReturnType<typeof start>) => {
    shapes = [];
    pen.aim(-1);
    const top = new Map<number, number>();
    for (const [x, y] of shapes.flat()) {
      top.set(Math.round(x), Math.min(y, top.get(Math.round(x)) ?? Infinity));
    }
    return top;
  };
  const farthest = (one: Map<number, number>, two: Map<number, number>) =>
    Math.max(...[...one].map(([x, y]) => Math.abs(y - (two.get(x) ?? Infinity))));
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance', 'requestAnimationFrame', 'cancelAnimationFrame'] });
  });

  // Where it was steep each mark came a little late, and where it was not it was on time: hence the kinks.
  it('is as smooth after a while as when it has just been opened', () => {
    const pen = start(live(0));
    vi.advanceTimersByTime(1300);
    const running = look(pen);
    pen.fit();
    expect(running.size).toBeGreaterThan(500);
    expect(farthest(running, look(pen))).toBeLessThan(0.05);
  });

  // Every value that came in bent what had been drawn long before. Only the last stretch may still settle.
  it.each(steps(7))('only moves on when the next value comes in: %i', (from) => {
    const pen = start(live(from));
    vi.advanceTimersByTime(2000);
    pen.fit();
    const before = look(pen);
    const end = Math.max(...before.keys());
    for (const x of before.keys()) if (x > end - 1040 / 55) before.delete(x);
    expect(before.size).toBeGreaterThan(1000);
    pen.show(live(from + 1));
    pen.fit();
    expect(farthest(before, look(pen))).toBeLessThan(0.05);
  });

  // There are sixty values and not one more, and up to 30 px at the edge stayed empty.
  it('starts right at the edge at any moment', () => {
    const pen = start(live(0));
    for (const wait of [0, 700, 1290]) {
      vi.advanceTimersByTime(wait);
      pen.aim(pen.near(0));
      expect(pen.point(pen.read)).not.toBeNull();
      pen.aim(-1);
    }
  });
});

describe('columns that move along with the clock', () => {
  let pen: InstanceType<typeof PENS.bars>;
  const live = (from: number, last: number): Track => ({
    id: 'net/live',
    step: 2,
    last,
    live: true,
    a: steps(60).map((i) => ((i + from) * 37) % 100),
  });
  const seen = () => {
    blocks = [];
    pen.aim(-1);
    return new Map(blocks);
  };
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance', 'requestAnimationFrame', 'cancelAnimationFrame'] });
    vi.stubGlobal('Path2D', Path);
    pen = new PENS.bars(paper(true));
    pen.show(live(0, LAST));
  });

  // An answer that took a second longer is one more column, not two.
  it('do not jump when the server is late', () => {
    vi.advanceTimersByTime(3200);
    pen.fit();
    const before = seen();
    pen.show(live(1, LAST + 3200));
    const after = seen();
    const both = [...after.keys()].filter((x) => before.has(x));
    expect(both.length).toBeGreaterThan(50);
    expect(both.map((x) => after.get(x))).toEqual(both.map((x) => before.get(x)));
  });

  // It was gone at once, however tall it was, and left a gap at the edge.
  it('slide out at one edge the way they come in at the other', () => {
    vi.advanceTimersByTime(1000);
    pen.fit();
    const places = [...seen().keys()];
    // 56 of them across 1040 px are 18.67 apart, and they are halfway from one place to the next.
    expect([Math.min(...places), Math.max(...places)]).toEqual([-9, 1036]);
    // The fourth one of all, 11 out of 99, and the fifth.
    expect(seen().get(-9)).toBe(25);
    pen.aim(pen.near(1));
    expect(pen.point(pen.read)?.a).toBe(48);
  });
});

// The empty dots are what the server can take. What is more than that stands out above them.
it.each([
  ['at the very top', 10, 32],
  ['halfway, once there was twice as much', 28, 16],
])('leaves dots empty up to the limit: %s', (_, most, rows) => {
  vi.stubGlobal('Path2D', Path);
  const pen = new PENS.dots(paper(true));
  const a = steps(60).map((i) => (i === 59 ? most : 0));
  pen.show({ id: 'load', step: 60, last: LAST, limit: 14, a });
  dots = [];
  pen.fit();
  pen.stop();
  expect(dots.filter(([x]) => x === 2)).toEqual(steps(rows).map((row) => [2, 2 + row * 7]));
});

// Another version may have had other ways of drawing; without a pen the page would not open at all.
it.each([
  ['dots', 'dots'],
  ['3d-pie', 'mirror'],
])('starts with what this browser remembers, if there is such a thing: %s', async (kept, now) => {
  localStorage.setItem('chartStyle', kept);
  vi.resetModules();
  const { drawing: again } = await import('@/app/ui/pens');
  expect(again.get().now).toBe(now);
});

describe('the picture on the page', () => {
  const ok = (obj: unknown) => HttpResponse.json({ success: true, msg: '', obj });
  const server = setupServer(
    http.get('*/csrf-token', () => ok('t')),
    http.post('*/setting/all', () => ok(FRESH)),
    http.all('*/panel/api/*', () => ok(null)),
  );
  beforeAll(() => server.listen({ onUnhandledFrame: 'bypass' }));
  afterAll(() => server.close());
  beforeEach(() => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockImplementation(
      room(680, 88),
    );
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private run: () => void) {}
        observe() {
          this.run();
        }
        unobserve() {}
        disconnect() {}
      },
    );
  });
  afterEach(() => queryClient.clear());

  const HOUR: Track = {
    id: 'net/hour',
    step: 60,
    last: LAST,
    a: steps(60).map((v) => v * MB),
    b: steps(60).map((v) => v * 2 * MB),
  };
  const chart = (track: Track | null = HOUR) =>
    render(
      <Chart
        metric={metricOf('net')}
        track={track}
        now={[7 * MB, 9 * MB]}
        range="hour"
        onRange={() => {}}
      />,
    );
  const figure = (name: string) =>
    screen.getByText(name).closest('.stat')?.querySelector('.v')?.textContent;

  it('is drawn the way that was picked in the settings', async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider
          router={createMemoryRouter(
            [
              {
                path: '/settings/:cat?',
                element: (
                  <SpotProvider>
                    <Settings />
                  </SpotProvider>
                ),
              },
            ],
            { initialEntries: ['/settings/look'] },
          )}
        />
      </QueryClientProvider>,
    );
    const ways = within(await screen.findByRole('group', { name: '波形图' }));
    const pressed = () =>
      ways.getAllByRole('button', { pressed: true }).map((one) => one.textContent);
    expect(pressed()).toEqual(['双向']);
    act(() => ways.getByRole('button', { name: '点阵' }).click());
    expect(pressed()).toEqual(['点阵']);
    cleanup();
    chart();
    // 177 MB at the most, on 32 rows.
    expect(screen.getByText('每点 6 MB/s')).toBeTruthy();
  });

  // Without a picture of its own the second number moved to where its picture should have been.
  it('has both rows before anything has arrived', () => {
    act(() => setDrawing('rows'));
    chart(null);
    const beside = screen.getAllByRole('img').map((one) => one.previousElementSibling);
    expect(beside.map((one) => one?.querySelector('.k')?.textContent)).toEqual(['上传', '下载']);
  });

  // The picture is a little behind the clock, and the times below it were not.
  it.each(DRAWINGS)('says how long ago it was where it really was: %s', (as) => {
    vi.useFakeTimers({ toFake: ['performance'] });
    act(() => setDrawing(as));
    const { container } = chart({
      id: 'net/live',
      step: 2,
      last: LAST,
      live: true,
      a: steps(60),
    });
    vi.advanceTimersByTime(1000);
    const mark = screen.getByText('1 分钟前');
    const pen = new PENS[as](paper());
    pen.fit();
    pen.show({ id: 'net/live', step: 2, last: LAST, live: true, a: steps(60) });
    vi.advanceTimersByTime(1000);
    const place = (parseFloat(mark.style.left) / 100) * 1040;
    const ago = (LAST + 1000 - (pen.point(pen.near(place))?.at ?? NaN)) / 1000;
    expect(Math.abs(ago - 60)).toBeLessThan(as === 'bars' ? 1.1 : 0.6);
    expect(container.querySelectorAll('.axis span')).toHaveLength(3);
  });

  // On the way in nothing may change below the line: there the level one is the ground, from edge to edge.
  it('keeps the ground whole on the sign-in page, where only the line fades', () => {
    const { pencil: g, left } = slate();
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(g as never);
    vi.mocked(HTMLCanvasElement.prototype.getBoundingClientRect).mockImplementation(
      room(1000, 224),
    );
    render(<Trace of={{ current: document.createElement('form') }} />);
    expect(left(0, 150, 300, 990)).toEqual([
      [0, 0.5, 1, 1],
      [0, 0.5, 1, 1],
      [1, 1, 1, 1],
    ]);
  });

  // One number from this moment beside one from another would be worse than none.
  it('reads both rows at the same moment, for as long as they are being read', () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    act(() => setDrawing('rows'));
    const same = steps(60).map((v) => v * MB);
    chart({ id: 'net/live', step: 2, last: LAST, live: true, a: same, b: same });
    const figures = () => [figure('上传'), figure('下载')];
    expect(figures()).toEqual(['7.0MB/s', '9.0MB/s']);
    const down = screen.getByRole('img', { name: /^下载/ });
    fireEvent.keyDown(down, { key: 'ArrowLeft' });
    vi.advanceTimersByTime(1000);
    fireEvent.keyDown(down, { key: 'PageUp' });
    // Twenty of 680 px before the edge, and that is two values behind: 2 + 660 / 680 * 55.
    expect(figures()).toEqual(['55.4MB/s', '55.4MB/s']);
    fireEvent.keyDown(down, { key: 'Escape' });
    expect(figures()).toEqual(['7.0MB/s', '9.0MB/s']);
  });
});
