import { useContext, useEffect, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { Button, ToggleButton } from 'react-aria-components';

import { day, isoDay } from './format';
import { L, list, NB, T, zh } from './lang';
import type { Pair } from './lang';
import { cls, Word } from './parts';
import { Spot } from './spot';
import { Unfold } from './unfold';
import { view } from './view';

export interface Pickable {
  label: ReactNode;
  on?: boolean;
  tone?: 'bad';
  /** Stays open, for choosing several. */
  keep?: boolean;
  /** What the filter looks at when the label is not plain text. */
  find?: string;
  run: () => void;
}
export interface Typed {
  input: 'text' | 'number' | 'date';
  hint: string;
  value?: string;
  unit?: string;
  min?: string;
  /** Returns what is wrong with it, or nothing. */
  run: (value: string) => string | undefined | void;
}
export type Choice = Pickable | Typed | { note: ReactNode } | { filter: string };

const back = (name: string) => {
  const words = document.querySelectorAll<HTMLElement>(`[data-opens="${CSS.escape(name)}"]`);
  words[words.length - 1]?.focus({ preventScroll: true });
};
export function close(name: string) {
  if (view.get().open !== name) return;
  view.set({ open: '', oops: '' });
  requestAnimationFrame(() => back(name));
}

/** Wide enough to read what goes in it; Chinese characters take twice the room. */
const roomFor = (hint: string) => ({
  width: `${Math.max(
    7,
    [...hint].reduce((sum, c) => sum + (c > '\u2e80' ? 1 : 0.58), 0.5),
  )}em`,
});

function openCalendar(e: MouseEvent<HTMLInputElement>) {
  try {
    e.currentTarget.showPicker();
  } catch {
    // An older browser: the day can still be typed.
  }
}
/** An empty date looks different in every browser: today’s in Safari, nothing at all on an iPhone. */
function Own({ choice, name }: { choice: Typed; name: string }) {
  const [text, setText] = useState(choice.value ?? '');
  const dated = choice.input === 'date';
  const send = (e: FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if (!value) return;
    const wrong = choice.run(value);
    if (wrong) view.set({ oops: wrong });
    else close(name);
  };
  return (
    <form className="chip type" onSubmit={send}>
      {dated && !text && <span aria-hidden="true">{choice.hint}</span>}
      <input
        type={choice.input === 'number' ? 'text' : choice.input}
        inputMode={choice.input === 'number' ? 'decimal' : undefined}
        aria-label={choice.hint}
        placeholder={choice.hint}
        style={roomFor(choice.hint)}
        min={choice.min}
        value={text}
        required
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        onChange={(e) =>
          setText(
            choice.input === 'number' ? e.target.value.replace(/[^\d.]/g, '') : e.target.value,
          )
        }
        onClick={dated && !text ? openCalendar : undefined}
      />
      {choice.unit && <span>{choice.unit}</span>}
      <Button type="submit">{L('确定', 'OK')}</Button>
    </form>
  );
}

/** Arrow keys walk the choices; inside a box that has text they still move the caret. */
function walk(e: KeyboardEvent<HTMLElement>) {
  const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
  if (!by || (e.target instanceof HTMLInputElement && e.target.value)) return;
  const stops = [...e.currentTarget.querySelectorAll<HTMLElement>('button, input')].filter(
    (el) => el.offsetParent,
  );
  const next = stops[stops.indexOf(e.target as HTMLElement) + by];
  if (!next) return;
  e.preventDefault();
  next.focus();
}

/** The visit whose `?at=` has been answered. Whoever closes the choices does not want them back. */
let answered: string | undefined;
export function useSpot(of: string) {
  const at = useContext(Spot) === of;
  useEffect(() => {
    const visit = (window.history.state as { key?: string } | null)?.key ?? '';
    if (!at || answered === visit) return;
    answered = visit;
    view.set({ open: of });
    back(of);
    document.activeElement?.scrollIntoView({ block: 'center' });
  }, [at, of]);
}

/** Opens in place: the choices appear right below the word and cover nothing. */
export function Slot({
  of,
  choices,
  label,
}: {
  of: string;
  choices: Choice[] | (() => Choice[]);
  label?: string;
}) {
  const open = view.use((now) => now.open === of);
  useSpot(of);
  return open ? <Choices name={of} choices={choices} label={label} /> : null;
}
function Choices({
  name,
  choices,
  label,
}: {
  name: string;
  choices: Choice[] | (() => Choice[]);
  label?: string;
}) {
  const oops = view.use((now) => now.oops);
  const [hunt, setHunt] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const items = typeof choices === 'function' ? choices() : choices;
  const words = hunt.trim().toLowerCase();
  const shown = (item: Pickable) =>
    !words ||
    (item.find ?? (typeof item.label === 'string' ? item.label : '')).toLowerCase().includes(words);

  // From the keyboard the choices are the next thing wanted; a finger or mouse is already there.
  useEffect(() => {
    const root = ref.current;
    if (!root || !document.activeElement?.matches('[data-opens][data-focus-visible]')) return;
    root
      .querySelector<HTMLElement>('[aria-pressed="true"], button, input')
      ?.focus({ preventScroll: true });
  }, []);

  return (
    <Unfold>
      <div
        ref={ref}
        role="toolbar"
        tabIndex={-1}
        aria-label={label ?? L('选项', 'Options')}
        onKeyDown={walk}
      >
        {items.map((item, i) => {
          if ('note' in item) {
            return (
              <p className="note" key={i}>
                {item.note}
              </p>
            );
          }
          if ('filter' in item) {
            return (
              <label className="chip type" key={i}>
                <input
                  type="search"
                  aria-label={item.filter}
                  placeholder={item.filter}
                  style={roomFor(item.filter)}
                  value={hunt}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  onChange={(e) => setHunt(e.target.value)}
                />
              </label>
            );
          }
          if ('input' in item) return <Own key={i} choice={item} name={name} />;
          if (!shown(item)) return null;
          const press = () => {
            item.run();
            if (!item.keep) close(name);
          };
          return item.on === undefined ? (
            <Button key={i} className={cls('chip', item.tone)} onPress={press}>
              {item.label}
            </Button>
          ) : (
            <ToggleButton
              key={i}
              className={cls('chip', item.tone)}
              isSelected={item.on}
              onChange={press}
            >
              {item.label}
            </ToggleButton>
          );
        })}
      </div>
      {oops && (
        <p className="note bad" role="alert">
          {oops}
        </p>
      )}
    </Unfold>
  );
}

/** A choice that shapes the whole page stays in sight, all of it. */
export function Chips({
  label,
  now,
  options,
  pick,
}: {
  label: string;
  now?: string;
  options: readonly (readonly [value: string, name: Pair])[];
  pick: (value: string) => void;
}) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {options.map(([value, name]) => (
        <ToggleButton
          key={value}
          className="chip"
          isSelected={value === now}
          onChange={() => pick(value)}
        >
          {T(name)}
        </ToggleButton>
      ))}
    </div>
  );
}

const plus = (months: number, days = 0) => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() + months, d.getDate() + days).getTime();
};
const SPANS: [Pair, number][] = [
  [[`1${NB}个月`, '1 month'], 1],
  [[`3${NB}个月`, '3 months'], 3],
  [[`6${NB}个月`, '6 months'], 6],
  [[`1${NB}年`, '1 year'], 12],
];
/** Picking a day: the usual lengths first, then any date. 0 means no date. */
export function dayChoices(
  at: number,
  never: Pair,
  pick: (at: number) => void,
  { past = false } = {},
): Choice[] {
  const same = (a: number) => at > 0 && isoDay(a) === isoDay(at);
  return [
    { label: T(never), on: !at, run: () => pick(0) },
    ...(past ? [] : SPANS).map(([name, months]) => ({
      label: `${T(name)}${zh() ? '，到 ' : ', to '}${day(plus(months))}`,
      on: same(plus(months)),
      run: () => pick(plus(months)),
    })),
    {
      input: 'date',
      hint: L('选择日期', 'Pick a date'),
      value: at > 0 ? isoDay(at) : '',
      min: past ? undefined : isoDay(plus(0, 1)),
      run(value) {
        const [y, m, d] = value.split('-').map(Number);
        const time = new Date(y, m - 1, d).getTime();
        if (!Number.isFinite(time)) return L('日期无效', 'Invalid date');
        if (!past && time <= Date.now()) {
          return L('该日期已过，请选择更晚的日期', 'This date has passed. Pick a later one.');
        }
        pick(time);
        return undefined;
      },
    },
  ];
}

export type Term<V> = readonly [value: V, name: Pair];
/** A word in a sentence that can be swapped for another: the word itself, and what it opens. */
export function term<V>(
  name: string,
  label: string,
  now: V,
  options: readonly Term<V>[],
  pick: (value: V) => void,
) {
  const hit = options.find((o) => o[0] === now) ?? options[0];
  return {
    word: <Word opens={name}>{T(hit[1])}</Word>,
    slot: (
      <Slot
        of={name}
        label={label}
        choices={options.map((o) => ({ label: T(o[1]), on: o === hit, run: () => pick(o[0]) }))}
      />
    ),
  };
}
/** The same for several at once; none and all both read as `every`. */
export function terms<V>(
  name: string,
  label: string,
  now: readonly V[],
  options: readonly Term<V>[],
  every: Pair,
  pick: (value: V[]) => void,
) {
  const mine = options.filter((o) => now.includes(o[0]));
  const all = !mine.length || mine.length === options.length;
  return {
    word: <Word opens={name}>{all ? T(every) : list(mine.map((o) => T(o[1])))}</Word>,
    slot: (
      <Slot
        of={name}
        label={label}
        choices={options.map((o) => ({
          label: T(o[1]),
          on: now.includes(o[0]),
          keep: true,
          run: () =>
            pick(
              options
                .map((x) => x[0])
                .filter((v) => (v === o[0] ? !now.includes(v) : now.includes(v))),
            ),
        }))}
      />
    ),
  };
}
