import { useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentProps, RefObject } from 'react';

import { clock, DAY, midnight, weekday } from './format';
import { L, NB } from './lang';
import { cls } from './parts';
import { calm, PENS } from './pens';
import type { Drawing, Pen } from './pens';
import { spanOf } from './series';
import type { Reading, Track } from './series';

/** A canvas and the pen that keeps it up to date. */
function Canvas({
  as,
  track,
  penRef,
  ...more
}: {
  as: Drawing;
  track: Track;
  penRef: RefObject<Pen | null>;
} & ComponentProps<'canvas'>) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current;
    if (!el) return undefined;
    const made = new PENS[as](el);
    penRef.current = made;
    const size = new ResizeObserver(() => made.fit());
    size.observe(el);
    // The colour comes from the page, so a change of light or dark has to be drawn again.
    const mode = new MutationObserver(() => made.wake());
    mode.observe(document.documentElement, { attributeFilter: ['data-mode'] });
    return () => {
      size.disconnect();
      mode.disconnect();
      made.stop();
      penRef.current = null;
    };
  }, [as, penRef]);
  useEffect(() => {
    penRef.current?.show(track);
  }, [as, penRef, track]);
  return <canvas ref={canvas} {...more} />;
}

/** In rows each of the two has a picture and a scale of its own. */
function split(as: Drawing, track: Track): Track[] {
  const { a, b, ...same } = track;
  if (as !== 'rows' || !b) return [track];
  return [
    { ...same, id: `${same.id}/a`, a },
    { ...same, id: `${same.id}/b`, a: b },
  ];
}

/** Marks sit where their time really is. */
function marks(as: Drawing, track: Track): [number, string][] {
  const { step, last, live } = track;
  const span = (spanOf(track) - 1) * step * 1000;
  if (live) {
    const late = calm.matches ? 0 : PENS[as].lag * step;
    const gap = step <= 2 ? 30 : 60;
    const out: [number, string][] = [];
    for (let back = gap; back * 1000 < span * 0.97; back += gap) {
      const text =
        back % 60
          ? L(`${back}${NB}秒前`, `${back}${NB}s ago`)
          : L(`${back / 60}${NB}分钟前`, `${back / 60}${NB}min ago`);
      out.push([1 - ((back - late) * 1000) / span, text]);
    }
    return out;
  }
  const hours = span / 36e5;
  const gap = hours <= 1.5 ? 15 * 6e4 : hours <= 8 ? 36e5 : hours <= 36 ? 6 * 36e5 : DAY;
  const out: [number, string][] = [];
  for (let t = midnight(last - span).getTime(); t < last; t += gap) {
    const x = 1 - (last - t) / span;
    if (x > 0.03 && x < 0.97) out.push([x, gap === DAY ? weekday(t) : clock(t)]);
  }
  return out;
}

const percent = (x: number) => `${(x * 100).toFixed(2)}%`;
interface Spot extends Reading {
  /** Where it is, as a share of the width. */
  x: number;
}
/** The pictures of one track, the times below them, and what is being read there. */
export function useWave(as: Drawing, track: Track, labels: readonly string[]) {
  const [on, setOn] = useState(false);
  /** Stays after the pointer has left, so that its time can fade out where it was. */
  const [spot, setSpot] = useState<Spot | null>(null);
  const one = useRef<Pen>(null);
  const two = useRef<Pen>(null);
  const parts = useMemo(() => split(as, track), [as, track]);
  /** Both are read at the same moment, whichever of them is pointed at. */
  const read = (from: RefObject<Pen | null>, move: (pen: Pen) => void) => {
    const pen = from.current;
    if (!pen) return;
    move(pen);
    const other = (from === one ? two : one).current;
    other?.aim(pen.read);
    const at = pen.read < 0 ? null : one.current?.point(pen.read);
    const second = other && pen.read >= 0 ? two.current?.point(pen.read)?.a : undefined;
    setOn(Boolean(at));
    if (at) setSpot({ ...at, b: second ?? at.b, x: pen.middle(pen.read) });
  };
  const pictures = parts.map((part, i) => {
    const pen = i ? two : one;
    const point = (e: React.PointerEvent) => {
      const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
      read(pen, (made) => made.aim(made.near(px)));
    };
    const leave = () => read(pen, (made) => made.aim(-1));
    return (
      <Canvas
        key={`${as}${i}`}
        as={as}
        track={part}
        penRef={pen}
        tabIndex={0}
        role="img"
        aria-label={labels[i]}
        onPointerMove={point}
        onPointerDown={point}
        onPointerLeave={leave}
        onPointerCancel={leave}
        onBlur={leave}
        onKeyDown={(e) => {
          const by = { ArrowLeft: -1, ArrowRight: 1, PageUp: -10, PageDown: 10 }[e.key];
          if (e.key === 'Escape' && (pen.current?.read ?? -1) >= 0) {
            e.stopPropagation();
            leave();
          }
          if (!by) return;
          e.preventDefault();
          read(pen, (made) => made.step(by));
        }}
      />
    );
  });
  const axis = (
    <div className={cls('axis num', on && 'reading')} aria-hidden="true">
      {marks(as, track).map(([x, text]) => (
        <span key={text + x.toFixed(3)} style={{ left: percent(x) }}>
          {text}
        </span>
      ))}
      <b
        style={
          spot
            ? { left: `clamp(48px, ${percent(spot.x)}, 100% + var(--spare, 0px) - 48px)` }
            : undefined
        }
      >
        {spot &&
          (track.step >= 1000
            ? `${weekday(spot.at)} ${clock(spot.at)}`
            : clock(spot.at, track.step < 60))}
      </b>
    </div>
  );
  const reading: Reading | null = on ? spot : null;
  return { reading, pictures, axis };
}

/** Made up, and always the same: it shows a way of drawing, not this server. */
const SAMPLE = {
  id: 'sample',
  step: 60,
  last: 0,
  a: [3, 5, 8, 11, 10, 7, 5, 4, 6, 9, 13, 15, 12, 8, 6, 5, 7, 10, 12, 9, 6, 7, 10, 12],
  b: [6, 7, 9, 14, 19, 21, 17, 11, 8, 9, 12, 18, 25, 28, 22, 14, 10, 9, 13, 20, 24, 19, 15, 18],
} satisfies Track;
export function Sample({ as }: { as: Drawing }) {
  const one = useRef<Pen>(null);
  const two = useRef<Pen>(null);
  return split(as, SAMPLE).map((part, i) => (
    <Canvas key={part.id} as={as} track={part} penRef={i ? two : one} aria-hidden="true" />
  ));
}
