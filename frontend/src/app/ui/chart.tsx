import { useEffect, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';

import type { Metric, Range } from '../data/server';
import { RANGES } from '../data/server';
import { plain } from './format';
import type { Figure } from './format';
import { L, NB, pre, T } from './lang';
import { cls, Large, Tab } from './parts';
import { DOT_ROWS, drawing } from './pens';
import type { Drawing } from './pens';
import { dotOf } from './series';
import type { Track } from './series';
import { Wrap } from './shell';
import { bringUp } from './unfold';
import { useWave } from './wave';

function useSummary(track: Track | null, side: 'a' | 'b') {
  return useMemo(() => {
    const seen = (track?.[side] ?? []).filter((v): v is number => v !== null);
    if (!seen.length) return null;
    return { max: Math.max(...seen), mean: seen.reduce((x, y) => x + y, 0) / seen.length };
  }, [track, side]);
}

/** What stands in for a line that has not arrived yet. */
const blank = (step: number): Track => ({ id: 'none', step, last: Date.now(), a: [] });

/** Lined up with the text; the others run from one side of the window to the other. */
const INSIDE: readonly Drawing[] = ['bars', 'dots'];

export interface ChartProps {
  metric: Metric;
  track: Track | null;
  /** What it is right now, shown while nothing is being pointed at. */
  now: (number | null | undefined)[];
  range: Range;
  ranges?: Range[];
  onRange: (range: Range) => void;
  more?: ReactNode;
}
export function Chart({ metric, track, now, range, ranges, onRange, more }: ChartProps) {
  const as = drawing.use((d) => d.now);
  const { step, name: span } = RANGES[range];
  const names = metric.pair ?? [metric.name];
  const picture = useMemo<Track>(() => {
    const { b = [], ...line } = track ?? blank(step);
    return { ...line, b: metric.pair && b, grain: metric.grain?.() };
  }, [track, step, metric]);
  const labels = (as === 'rows' ? names : [metric.name]).map(
    (name) =>
      `${T(name)}${L('，', ', ')}${T(span)}${L('，使用左右方向键逐个查看数值', '. Use the arrow keys to read values.')}`,
  );
  const { reading, pictures, axis } = useWave(as, picture, labels);
  const head = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const subject = `${T(metric.name)} ${range}`;
  const drawn = useRef(subject);
  // It may have been asked for from far below, where nothing seems to happen otherwise.
  useEffect(() => {
    if (drawn.current !== subject && head.current) bringUp(head.current, foot.current ?? undefined);
    drawn.current = subject;
  }, [subject]);
  const sums = [useSummary(track, 'a'), useSummary(track, 'b')];
  const values = reading ? [reading.a, reading.b] : now;
  const stats = names.map((name, i) => {
    const value = values[i];
    // Until it is there its room is kept, or everything below would jump twice.
    const { max, mean } = sums[i] ?? { max: value ?? 0, mean: value ?? 0 };
    const text = (n: number) => plain(metric.show(n));
    return (
      <div className="stat" key={T(name)}>
        <span className="k">
          {metric.pair && as !== 'rows' && (
            <i className={cls('key', i > 0 && 'low')} data-as={as} />
          )}
          {T(name)}
        </span>
        <b className="v num">
          {value === null || value === undefined ? '—' : <Large of={metric.show(value)} />}
        </b>
        <span className="d num">
          <span className={cls(!sums[i] && 'unseen')}>
            <span className="nb">
              {L(`最高${pre(text(max))}${text(max)}，`, `Peak ${text(max)},`)}
            </span>
            {L('', ' ')}
            <span className="nb">
              {L(`平均${pre(text(mean))}${text(mean)}`, `average ${text(mean)}`)}
            </span>
          </span>
          {i === names.length - 1 && more}
        </span>
      </div>
    );
  });
  const tabs = (
    <div className="tabs">
      {(ranges ?? (Object.keys(RANGES) as Range[])).map((r) => (
        <Tab
          key={r}
          label={T(RANGES[r].name).replace(' ', NB)}
          on={r === range}
          onPress={() => onRange(r)}
        />
      ))}
    </div>
  );
  if (as === 'rows') {
    return (
      <Wrap>
        <div className={cls('lanes', !metric.pair && 'only')} ref={head}>
          {stats.map((stat, i) => (
            <div className="lane" key={stat.key}>
              {stat}
              {pictures[i]}
            </div>
          ))}
          <div className="lane last">
            {tabs}
            {axis}
          </div>
        </div>
      </Wrap>
    );
  }
  const top = (
    <div className="head" ref={head}>
      <div>{stats}</div>
      {as === 'dots' && track && !track.limit && (
        <PerDot amount={metric.show(dotOf(picture, DOT_ROWS))} />
      )}
      {tabs}
    </div>
  );
  const wave = (
    <div className="wave" data-as={as} ref={foot}>
      {pictures}
      {axis}
    </div>
  );
  return INSIDE.includes(as) ? (
    <Wrap>
      {top}
      {wave}
    </Wrap>
  ) : (
    <>
      <Wrap>{top}</Wrap>
      {wave}
    </>
  );
}
function PerDot({ amount: [value, unit] }: { amount: Figure }) {
  const one = plain([value.replace(/\.0+$|(\.\d*?)0+$/, '$1'), unit]);
  return <span className="scale num">{L(`每点${pre(one)}${one}`, `${one} per dot`)}</span>;
}

/** A figure that puts its own curve above when pressed. */
export function Tile({
  name,
  value,
  on,
  onPress,
  picture,
  children,
}: {
  name: string;
  value: Figure;
  on: boolean;
  onPress: () => void;
  picture?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <button type="button" className="stat tile" aria-pressed={on} onClick={onPress}>
      <span className="k">{name}</span>
      <b className="v num">
        <Large of={value} />
      </b>
      <span className="g">{picture}</span>
      {children !== undefined && <span className="d num">{children}</span>}
    </button>
  );
}
