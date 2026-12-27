import { createContext, Fragment, useContext, useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, ToggleButton } from 'react-aria-components';

import { dayChoices, Slot } from './choose';
import type { Choice } from './choose';
import { day } from './format';
import { count, L, list, NB, T, zh } from './lang';
import type { Pair } from './lang';
import { Act, Acts, breakable, cls, Does, Label, Line, Toggle, Word } from './parts';
import { getIn, same } from './path';
import { inside } from './sheet';
import type { Sheet } from './sheet';
import { Spot } from './spot';
import { Inset, Unfold } from './unfold';
import { keepPlace, startItem, view } from './view';

/* A form is a table of rows: [key, kind, name, default, note, options, when, blank]. */
export const UNITS = {
  pct: ['%', '%'],
  gb: ['GB', 'GB'],
  mb: ['MB', 'MB'],
  kb: ['KB', 'KB'],
  mbps: ['MB/s', 'MB/s'],
  day: ['天', 'days'],
  hour: ['小时', 'hours'],
  min: ['分钟', 'minutes'],
  sec: ['秒', 'seconds'],
  ms: ['毫秒', 'ms'],
  byte: ['字节', 'bytes'],
  times: ['次', 'times'],
  each: ['个', ''],
  set: ['台', ''],
  date: ['日', ''],
} satisfies Record<string, Pair>;
export type Unit = keyof typeof UNITS;
export type Kind =
  | 'go'
  | 'sw'
  | 'pick'
  | 'many'
  | 'day'
  | 'tpl'
  | 'long'
  | 'text'
  | 'secret'
  | 'num'
  | `num.${Unit}`;
export type Value = string | number | boolean;
export type Option = readonly [value: Value, name: Pair, unit?: Unit, picture?: ReactNode];
type Test = (value: never) => unknown;
type Cond = string | readonly [key: string, test: Test];
export type When = Cond | readonly Cond[] | null;
export type Row = readonly [
  key: string,
  kind: Kind,
  name: Pair,
  def?: unknown,
  note?: Pair | null,
  opt?: readonly Option[] | (() => readonly Option[]) | Pair | string | (() => void) | null,
  when?: When,
  blank?: Pair | null,
];
export type Rows = readonly (Row | false | null | undefined)[];
/** The option whose value the user types. */
export const OWN = '+';

export const unitOf = (unit: Unit, value: unknown) => {
  const pair = UNITS[unit] as Pair;
  if (String(value) === '') return '';
  return zh() || String(value) !== '1'
    ? T(pair)
    : T(pair).replace(/(day|hour|minute|second|byte|time)s$/, '$1');
};
export const listed = (all: readonly string[]): Option[] => all.map((v) => [v, [v, v]]);
export const usual = (def: string, all: readonly string[]): Option[] => [
  ['', [`默认（${def}）`, `Default (${def})`]],
  ...listed(all),
];

const isPair = (opt: unknown): opt is Pair =>
  Array.isArray(opt) && opt.length === 2 && opt.every((v) => typeof v === 'string');
const optionsOf = (row: Row): readonly Option[] => {
  const opt = typeof row[5] === 'function' ? (row[5] as () => readonly Option[])() : row[5];
  return Array.isArray(opt) && !isPair(opt) ? (opt as readonly Option[]) : [];
};
const given = (def: unknown) => (typeof def === 'function' ? (def as () => unknown)() : def);
/** What an empty value is called, unless the row has a better word for it. */
const EMPTY: Partial<Record<string, Pair>> = {
  num: ['默认', 'Default'],
  long: ['无', 'None'],
  many: ['未选择', 'None selected'],
};
const blankOf = (row: Row) =>
  T(
    row[7] ??
      (isPair(row[5]) ? row[5] : (EMPTY[row[1].split('.')[0]] ?? (['未设置', 'Not set'] as const))),
  );
export const real = (rows: Rows): Row[] => rows.filter((r): r is Row => Boolean(r));

/** Fills in what the server leaves out, and leaves it out again when it is put back. */
export function withDefaults<T>(sheet: Sheet<T>, rows: Rows): Sheet<T> {
  const defs = new Map(real(rows).map((r) => [r[0], r[3]]));
  return {
    ...sheet,
    get(key) {
      const value = sheet.get(key);
      return value === undefined || value === null ? given(defs.get(key)) : value;
    },
    put(key, value) {
      const def = given(defs.get(key));
      const absent = sheet.was(key) === undefined;
      sheet.put(key, absent && defs.has(key) && same(value, def) ? undefined : value);
    },
  };
}

const conds = (when: When | undefined): (readonly [string, Test])[] => {
  if (!when) return [];
  if (typeof when === 'string') return [[when, Boolean]];
  if (when.length === 2 && typeof when[0] === 'string' && typeof when[1] === 'function') {
    return [when as unknown as readonly [string, Test]];
  }
  return (when as readonly Cond[]).flatMap((c) => conds(c));
};
/** The switch or choice that keeps something out of sight, when one does. */
export const gateOf = (sheet: Sheet, when: When | undefined): string | undefined =>
  conds(when).find(([key, test]) => !test(sheet.get(key) as never))?.[0];
export const isShown = (sheet: Sheet, when: When | undefined) => gateOf(sheet, when) === undefined;

/** Has places of its own to break at, after each hyphen. */
const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;
const canGrow = typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content');
interface FieldProps {
  id: string;
  /** A secret in plain letters. */
  bare?: boolean;
  kind: 'text' | 'long' | 'secret' | 'num';
  value: string;
  hint: string;
  onChange: (value: string) => void;
  describedBy?: string;
  invalid?: boolean;
}
/** While it has the focus it shows exactly what was typed; the tidied value returns on leaving. */
export function Field({ id, kind, bare, value, hint, onChange, describedBy, invalid }: FieldProps) {
  const [typed, setTyped] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const shown = typed ?? value;
  useEffect(() => {
    const el = area.current;
    if (!el || canGrow || kind !== 'text') return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [shown, kind]);
  const common = {
    id,
    placeholder: hint,
    spellCheck: false,
    autoCapitalize: 'none',
    value: shown,
    'aria-describedby': describedBy,
    'aria-invalid': invalid || undefined,
    onFocus(e: { target: { select: () => void } }) {
      setTyped(value);
      // A stored secret is only dots: what is typed replaces it instead of adding to it.
      if (kind === 'secret') e.target.select();
    },
    onBlur: () => setTyped(null),
    onChange(e: { target: { value: string } }) {
      const next = kind === 'num' ? e.target.value.replace(/[^\d.-]/g, '') : e.target.value;
      setTyped(next);
      onChange(kind === 'text' ? next.replace(/\n/g, '') : next);
    },
  };
  if (kind === 'long') return <textarea className="in code" rows={4} {...common} />;
  // One line that wraps: a long address is read whole instead of being cut off.
  if (kind === 'text') {
    return (
      <textarea
        ref={area}
        className={cls('in line num', !/\s/.test(shown) && !UUID.test(shown) && 'solid')}
        rows={1}
        autoComplete="off"
        {...common}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
            e.preventDefault();
            e.currentTarget.blur();
          }
        }}
      />
    );
  }
  return (
    <input
      className="in num"
      type={kind === 'secret' && !bare ? 'password' : 'text'}
      inputMode={kind === 'num' ? 'decimal' : undefined}
      autoComplete={kind === 'secret' ? 'new-password' : 'off'}
      {...common}
    />
  );
}

/** Text with words in it that stand for something, offered while it is written. '' is a remark. */
function Blend({
  words,
  label,
  ...row
}: {
  words: readonly Option[];
  label: string;
  children: ReactNode;
}) {
  const [on, setOn] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const insert = (token: string) => {
    const box = ref.current?.querySelector('textarea');
    if (!box) return;
    box.focus();
    box.setRangeText(token, box.selectionStart, box.selectionEnd, 'end');
    box.dispatchEvent(new Event('input', { bubbles: true }));
  };
  return (
    <div
      ref={ref}
      onFocus={() => setOn(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOn(false);
      }}
    >
      {row.children}
      {on && (
        <Unfold>
          <div role="toolbar" tabIndex={-1} aria-label={label}>
            <p className="note">{L('插入变量：', 'Insert a variable:')}</p>
            {words.map(([token, name]) =>
              token === '' ? (
                <p key="how" className="note">
                  {T(name)}
                </p>
              ) : (
                <Button
                  key={String(token)}
                  className="chip"
                  preventFocusOnPress
                  onPress={() => insert(String(token))}
                >
                  {T(name)}
                </Button>
              ),
            )}
          </div>
        </Unfold>
      )}
    </div>
  );
}

const isBlank = (now: unknown) =>
  now === '' || now === undefined || now === null || (Array.isArray(now) && !now.length);
/** The name of what was chosen, or what was typed instead of choosing. */
function chosen(row: Row, all: readonly Option[], now: unknown): string {
  if (row[1] === 'many') {
    const mine = Array.isArray(now) ? now : [];
    return list(all.filter((o) => mine.includes(o[0])).map((o) => T(o[1]))) || blankOf(row);
  }
  const hit = all.find((o) => o[0] === (now ?? ''));
  if (hit) return T(hit[1]);
  const own = all.find((o) => o[0] === OWN);
  if (own?.[2]) return `${String(now)}${NB}${unitOf(own[2], now)}`;
  return String(now ?? '') || L('请选择', 'Select');
}
/** What a row is set to, in a few words, for a list that only points at it. */
export function saidOf(sheet: Sheet, row: Row): string {
  const [kind, unit] = row[1].split('.') as [string, Unit | undefined];
  const def = given(row[3]);
  if (kind === 'go') return def ? T(def as Pair) : '';
  const now = sheet.get(row[0]) ?? def;
  if (kind === 'sw') return now ? L('已开启', 'On') : L('已关闭', 'Off');
  if (kind === 'secret') return now ? L('已设置', 'Set') : L('未设置', 'Not set');
  if (kind === 'pick' || kind === 'many') return chosen(row, optionsOf(row), now);
  if (kind === 'day') return Number(now) ? day(Number(now)) : blankOf(row);
  if (isBlank(now) || (def === '' && Number(now) === 0)) return blankOf(row);
  const text = String(now);
  if (kind === 'long') return text.split('\n')[0];
  return unit ? `${text}${unit === 'pct' ? '' : NB}${unitOf(unit, text)}` : text;
}

export function RowOf({ sheet, row }: { sheet: Sheet; row: Row }) {
  const id = useId();
  const spot = useContext(Spot);
  const ref = useRef<HTMLDivElement & HTMLLabelElement>(null);
  const [key, full, name, , note, opt] = row;
  const [kind, unit] = full.split('.') as [string, Unit | undefined];
  const at = spot === key;
  const [bare, setBare] = useState(false);
  useEffect(() => {
    if (!at) return;
    ref.current?.scrollIntoView({ block: 'center' });
    const first = (which: string) => ref.current?.querySelector<HTMLElement>(which);
    (first('[aria-pressed="true"]') ?? first('input, textarea, button'))?.focus({
      preventScroll: true,
    });
  }, [at]);

  if (kind === 'go') {
    const value = given(row[3]) as Pair | undefined;
    const shown = value ? T(value) : '';
    return typeof opt === 'function' ? (
      <Line name={T(name)} note={note && T(note)} value={shown} onPress={opt as () => void} />
    ) : (
      <Line name={T(name)} note={note && T(note)} value={shown} to={String(opt)} />
    );
  }
  const now = sheet.get(key);
  const bad = sheet.problem(key);
  const mark = { ref, 'data-spot': at || undefined };
  const label = <Label name={T(name)} note={note && T(note)} bad={bad} />;
  const open = `${sheet.id}/${key}`;

  if (kind === 'sw') {
    return (
      <div className="row" {...mark}>
        {label}
        <Toggle label={T(name)} on={Boolean(now)} onChange={(on) => sheet.put(key, on)} />
      </div>
    );
  }
  if (kind === 'pick' || kind === 'many') {
    const all = optionsOf(row);
    const mine = (Array.isArray(now) ? now : []) as Value[];
    const own = all.find((o) => o[0] === OWN);
    const hit = all.find((o) => o[0] === (now ?? ''));
    // What has to be seen to be chosen is all in sight.
    if (all.some((o) => o[3])) {
      return (
        <div className="row tall" {...mark}>
          {label}
          <div className="gallery" role="group" aria-label={T(name)}>
            {all.map((o) => (
              <ToggleButton
                key={String(o[0])}
                isSelected={o === hit}
                onChange={() => sheet.put(key, o[0])}
              >
                <span>{o[3]}</span>
                <span>{T(o[1])}</span>
              </ToggleButton>
            ))}
          </div>
        </div>
      );
    }
    const choices = (): Choice[] => [
      ...(all.length > 12 ? [{ filter: L('搜索', 'Search') }] : []),
      ...all
        .filter((o) => o[0] !== OWN)
        .map((o) =>
          kind === 'many'
            ? {
                label: T(o[1]),
                on: mine.includes(o[0]),
                keep: true,
                run: () =>
                  sheet.put(
                    key,
                    all
                      .map((x) => x[0])
                      .filter((v) => (v === o[0] ? !mine.includes(v) : mine.includes(v))),
                  ),
              }
            : { label: T(o[1]), on: o === hit, run: () => sheet.put(key, o[0]) },
        ),
      ...(own
        ? [
            {
              input: own[2] ? ('number' as const) : ('text' as const),
              hint: T(own[1]),
              unit: own[2] && T(UNITS[own[2]]),
              value: hit ? '' : String(now ?? ''),
              run: (v: string) => sheet.put(key, own[2] ? Number(v) : v),
            },
          ]
        : []),
    ];
    return (
      <>
        <div className="row" {...mark}>
          {label}
          <Word opens={open} dim={isBlank(now)}>
            {chosen(row, all, now)}
          </Word>
        </div>
        <Slot of={open} label={T(name)} choices={choices} />
      </>
    );
  }
  if (kind === 'day') {
    const never = (isPair(opt) ? opt : ['永久', 'Never']) as Pair;
    const time = Number(now) || 0;
    return (
      <>
        <div className="row" {...mark}>
          {label}
          <Word opens={open} dim={!time}>
            {time ? day(time) : T(never)}
          </Word>
        </div>
        <Slot
          of={open}
          label={T(name)}
          choices={() => dayChoices(time, never, (v) => sheet.put(key, v))}
        />
      </>
    );
  }
  const hint = blankOf(row);
  if (kind === 'tpl') {
    return (
      <Blend words={optionsOf(row)} label={T(name)}>
        <label className="row fill deep tpl" htmlFor={id} {...mark}>
          {label}
          <Field
            id={id}
            kind="text"
            value={String(now ?? '')}
            hint={hint}
            invalid={Boolean(bad)}
            onChange={(v) => sheet.put(key, v)}
          />
        </label>
      </Blend>
    );
  }
  if (kind === 'long') {
    return (
      <label className="row tall" htmlFor={id} {...mark}>
        {label}
        <Field
          id={id}
          kind="long"
          value={String(now ?? '')}
          hint={hint}
          invalid={Boolean(bad)}
          onChange={(v) => sheet.put(key, v)}
        />
      </label>
    );
  }
  // A number that is blank by default treats 0 the same way: neither means anything.
  const empty = kind === 'num' && row[3] === '';
  const shown =
    now === undefined || now === null || (empty && Number(now) === 0) ? '' : String(now);
  const change = (v: string) => {
    if (kind !== 'num') sheet.put(key, v);
    else if (v === '' || v === '-')
      sheet.put(key, typeof sheet.was(key) === 'number' ? 0 : undefined);
    else if (Number.isFinite(Number(v))) sheet.put(key, Number(v));
  };
  // Only what has just been typed can be shown: a stored secret never comes back.
  const fresh = kind === 'secret' && Boolean(shown) && !shown.includes('•');
  const field = (
    <Field
      id={id}
      kind={kind as FieldProps['kind']}
      bare={fresh && bare}
      value={shown}
      hint={hint}
      invalid={Boolean(bad)}
      onChange={change}
    />
  );
  return (
    <label className={cls('row fill', shown.length > 26 && 'deep')} htmlFor={id} {...mark}>
      {label}
      {unit ? (
        <span className="qty">
          {field}
          <span className={cls('u', unit === 'pct' && 'pc')}>{unitOf(unit, shown)}</span>
        </span>
      ) : fresh ? (
        <span className="qty">
          {field}
          <Button className="u look" onPress={() => setBare(!bare)}>
            {bare ? L('隐藏', 'Hide') : L('显示', 'Show')}
          </Button>
        </span>
      ) : (
        field
      )}
    </label>
  );
}

/** `all` lists every row of the page, so a condition may point at a row drawn elsewhere. */
export function Form({ sheet, rows, all }: { sheet: Sheet; rows: Rows; all?: Rows }) {
  const full = withDefaults(sheet, all ?? rows);
  return (
    <>
      {real(rows)
        .filter((r) => isShown(full, r[6]))
        .map((r) => (
          <RowOf key={r[0]} sheet={full} row={r} />
        ))}
    </>
  );
}

/** What is not a row but just as rarely needed: how many things that is, and whether it is in use. */
export interface Rare {
  count: number;
  on?: boolean;
  body: ReactNode;
}
/** Rarely used rows stay folded; one that was changed stays in sight. */
export function Folds({
  sheet,
  rows,
  all,
  quiet = [],
  rare = [],
  below,
}: {
  sheet: Sheet;
  rows: Rows;
  all?: Rows;
  /** Filled in by the panel itself, so a value there is no sign that anyone chose it. */
  quiet?: readonly string[];
  rare?: readonly Rare[];
  /** Something other than rows is already in sight above. */
  below?: boolean;
}) {
  const spot = useContext(Spot);
  const mine = real(rows);
  const [open, setOpen] = useState(() => mine.some((r) => r[0] === spot));
  const full = withDefaults(sheet, all ?? rows);
  const seen = new Set<string>();
  for (const [key, kind, , def, , , when] of mine) {
    // A number that may stay empty is stored as 0 just as often as not at all.
    const none = (value: unknown) =>
      isBlank(value) || (kind.startsWith('num') && given(def) === '' && Number(value) === 0);
    const touched =
      !quiet.includes(key) &&
      !same(full.get(key), given(def)) &&
      !(none(full.get(key)) && none(given(def)));
    const follows = conds(when).some(([k]) => seen.has(k)) && isShown(full, when);
    if (touched || follows || full.problem(key)) seen.add(key);
  }
  const usable = mine.filter((r) => isShown(full, r[6]));
  const apart = rare.reduce((sum, { count, on }) => sum + (on ? 0 : count), 0);
  const hidden = usable.filter((r) => !seen.has(r[0])).length + apart;
  const shown = open ? usable : usable.filter((r) => seen.has(r[0]));
  // “Other” only makes sense below something that is in sight.
  const led =
    below ||
    shown.length > 0 ||
    rare.some(({ on }) => on) ||
    real(all ?? []).some((r) => !mine.includes(r) && isShown(full, r[6]));
  return (
    <>
      {shown.map((r) => (
        <RowOf key={r[0]} sheet={full} row={r} />
      ))}
      {rare.map(({ on, body }, i) => (open || on) && <Fragment key={i}>{body}</Fragment>)}
      {(hidden > 0 || open) && (
        <Acts>
          <Act onPress={() => setOpen(!open)}>
            {open
              ? L('收起', 'Show fewer')
              : led
                ? L(`其他 ${hidden}${NB}项`, `${hidden} more`)
                : L(`展开 ${hidden}${NB}项`, `Show ${count(hidden, 'setting')}`)}
          </Act>
        </Acts>
      )}
    </>
  );
}

export interface SeveralProps<I> {
  sheet: Sheet;
  /** Where the list is. */
  at: string;
  rows: (item: I, i: number) => Rows;
  rest?: (item: I, i: number) => Rows;
  name: (item: I, i: number) => string;
  note?: (item: I, i: number) => ReactNode;
  extra?: (item: I, i: number) => ReactNode;
  below?: (item: I, i: number) => ReactNode;
  make: () => I;
  add: string;
  also?: ReactNode;
  order?: boolean;
  stay?: (item: I, i: number) => boolean;
  /** Turns the item's sheet into the form's own words. */
  dress?: (sheet: Sheet, i: number) => Sheet;
  empty?: ReactNode;
}
/** A list inside an item of another list closes back to that item, not to nothing. */
const Outer = createContext('');
const flat = (id: string) => id.replaceAll('/', '.');
const holds = (id: string, open: string) => open === id || flat(open).startsWith(`${flat(id)}.`);

/** Several of the same thing, one line each; editing opens right below the line. */
export function Several<I>({
  sheet,
  at,
  rows,
  rest,
  name,
  note,
  extra,
  below,
  make,
  add,
  also,
  order,
  stay,
  dress,
  empty,
}: SeveralProps<I>) {
  const items = (sheet.get(at) as I[] | undefined) ?? [];
  const outer = useContext(Outer);
  const now = view.use((v) => v.item);
  const setItems = (next: I[]) => sheet.put(at, next);
  const close = () => view.set({ item: outer, open: '' });
  const list = `${sheet.id}/${at}`;
  const idOf = (i: number) => `${list}.${i}`;
  const parts = items.map((item, i) => {
    const raw = inside(sheet, `${at}.${i}`);
    // The server has nothing yet of one just added: what it was made with stands in for that.
    const own: Sheet =
      raw.was('') === undefined ? { ...raw, was: (key) => getIn(make(), key) } : raw;
    const form = dress ? dress(own, i) : own;
    const first = rows(item, i);
    const more = rest?.(item, i) ?? [];
    const wrong = real([...first, ...more]).some((r) => form.problem(r[0]));
    return { form, first, more, wrong, open: holds(idOf(i), now) };
  });
  // What needs fixing opens by itself, once: whoever closes it again means to.
  const bad = parts.findIndex((p) => p.wrong);
  const none = !parts.some((p) => p.open);
  const led = useRef(-1);
  useEffect(() => {
    if (bad < 0) led.current = -1;
    else if (none && led.current !== bad) {
      led.current = bad;
      view.set({ item: idOf(bad), open: '' });
    }
  });
  return (
    <>
      {!items.length && empty}
      {items.map((item, i) => {
        const id = idOf(i);
        const label = name(item, i);
        const { form, first, more, open } = parts[i];
        const wrong = !open && parts[i].wrong;
        return (
          <div key={i}>
            <Does
              name={
                label ? (
                  breakable(label)
                ) : (
                  <span className="dim">{L('未填写完整', 'Incomplete')}</span>
                )
              }
              note={
                wrong ? (
                  <span className="bad">{L('包含无效的设置', 'Contains invalid settings')}</span>
                ) : (
                  note?.(item, i)
                )
              }
            >
              {extra?.(item, i)}
              {order && i > 0 && (
                <Act
                  onPress={() => {
                    const next = [...items];
                    [next[i - 1], next[i]] = [next[i], next[i - 1]];
                    setItems(next);
                    close();
                  }}
                >
                  {L('上移', 'Move up')}
                </Act>
              )}
              <Act
                item={id}
                shows={open}
                onPress={() => (open ? close() : view.set({ item: id, open: '' }))}
              >
                {open ? L('收起', 'Close') : L('修改', 'Edit')}
              </Act>
              {!stay?.(item, i) && (
                <Act
                  onPress={() => {
                    close();
                    setItems(items.filter((_, j) => j !== i));
                    keepPlace(list);
                  }}
                >
                  {L('移除', 'Remove')}
                </Act>
              )}
            </Does>
            {open && (
              <Outer value={id}>
                <Inset data-inside={id}>
                  <Form sheet={form} rows={first} all={[...first, ...more]} />
                  {more.length > 0 && <Folds sheet={form} rows={more} all={[...first, ...more]} />}
                  {below?.(item, i)}
                </Inset>
              </Outer>
            )}
          </div>
        );
      })}
      <Acts>
        <Act
          item={list}
          onPress={() => {
            setItems([...items, make()]);
            view.set({ item: idOf(items.length), open: '' });
            startItem(idOf(items.length));
          }}
        >
          {add}
        </Act>
        {also}
      </Acts>
    </>
  );
}
