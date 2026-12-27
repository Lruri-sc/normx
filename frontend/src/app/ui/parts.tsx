import { Children, cloneElement, Fragment, isValidElement, useLayoutEffect, useRef } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { Button, Link, Switch } from 'react-aria-components';
import type { ButtonProps } from 'react-aria-components';
import { useLocation, useViewTransitionState } from 'react-router';

import { isTight } from './format';
import type { Figure } from './format';
import { toggle, view } from './view';
import { comma } from './lang';
import { lineOf, runs } from './series';

const cls = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

interface Pressable {
  children: ReactNode;
  onPress?: () => void;
  /** The name of the choices this opens. */
  opens?: string;
  /** The item of a list this edits in place, and whether that is showing. */
  item?: string;
  shows?: boolean;
  /** A page to go to. */
  to?: string;
  /** A real address outside the panel: a file, a site. */
  href?: string;
  download?: string;
  label?: string;
  off?: boolean;
  /** Its name becomes the title of the page it leads to. */
  grows?: boolean;
  type?: ButtonProps['type'];
}

/** An address that another app answers to, such as happ://. A new tab for it would stay empty. */
const isApp = (href: string) => /^(?!https?:)[a-z][\w+.-]*:/i.test(href);
/** Everything that can be pressed is one of these three looks: a word, a link, a button. */
function Press({
  children,
  onPress,
  opens,
  item,
  shows,
  to,
  href,
  download,
  label,
  off,
  grows,
  type,
  className,
}: Pressable & { className: string }) {
  const open = view.use((now) => (opens ? now.open === opens : false));
  if (to || href) {
    return (
      <Link
        className={className}
        href={to ?? href}
        aria-label={label}
        download={download}
        onPress={onPress}
        routerOptions={to && grows ? { viewTransition: true } : undefined}
        {...(href && !download && !isApp(href) ? { target: '_blank', rel: 'noreferrer' } : {})}
      >
        {children}
      </Link>
    );
  }
  return (
    <Button
      className={className}
      type={type ?? 'button'}
      aria-label={label}
      aria-expanded={opens ? open : shows}
      data-opens={opens}
      data-item={item}
      isDisabled={off}
      onPress={opens ? () => toggle(opens) : onPress}
    >
      {children}
    </Button>
  );
}

export const Word = ({ dim, ...props }: Pressable & { dim?: boolean }) => (
  <Press {...props} className={cls('word num', dim && 'off')} />
);
export const Act = ({ tone, ...props }: Pressable & { tone?: 'bad' | 'dim' }) => (
  <Press {...props} className={cls('link', tone)} />
);
export const Btn = ({ main, ...props }: Pressable & { main?: boolean }) => (
  <Press {...props} className={cls('btn', main ? 'primary' : 'quiet')} />
);

/** The bold width is reserved, so choosing a tab never moves its neighbours. */
export function Tab({
  label,
  extra,
  on,
  tone,
  onPress,
}: {
  label: string;
  extra?: ReactNode;
  on: boolean;
  tone?: string;
  onPress: () => void;
}) {
  return (
    <Button
      className={cls('tab', tone)}
      data-t={`${label}${extra === undefined ? '' : ` ${extra}`}`}
      aria-pressed={on}
      onPress={onPress}
    >
      <span>
        {label}
        {extra !== undefined && <span className="num"> {extra}</span>}
      </span>
    </Button>
  );
}

/** What must not be torn apart: an opening mark from what it opens, a closing quote from the “的”
 *  after it, and an address or a number at its dots. Safari would do all three. */
const TOGETHER = /([“‘（《「]\S|”[\u4e00-\u9fff]|[!-~]*[.,:;/!?@#%&*()'"[\]{}]\w[!-~]*)/;
export function unsplit(text: ReactNode): ReactNode {
  if (typeof text !== 'string' || !TOGETHER.test(text)) return text;
  return text.split(TOGETHER).map((part, i) =>
    i % 2 ? (
      <Fragment key={i}>
        {/[“‘（《「]/.test(part[0]) && <wbr />}
        <span className={/[!-~]/.test(part[0]) ? 'dotted' : 'nb'}>{part}</span>
      </Fragment>
    ) : (
      part
    ),
  );
}
/** A word and the characters touching it stay on one line. */
export function glue(children: ReactNode): ReactNode {
  const items: ReactNode[] = [];
  const walk = (node: ReactNode) => {
    Children.forEach(node, (child) => {
      if (isValidElement(child) && child.type === Fragment) {
        walk((child as ReactElement<{ children?: ReactNode }>).props.children);
      } else if (typeof child === 'string' || typeof child === 'number') {
        const last = items.length - 1;
        if (typeof items[last] === 'string') items[last] = `${items[last]}${child}`;
        else items.push(String(child));
      } else if (child !== null && child !== undefined && typeof child !== 'boolean') {
        items.push(child);
      }
    });
  };
  walk(children);
  const out: ReactNode[] = [];
  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];
    if (!isValidElement(item) || item.type !== Word) {
      out.push(item);
      continue;
    }
    let before = '';
    let after = '';
    const left = out[out.length - 1];
    if (typeof left === 'string') {
      before = /[\u4e00-\u9fff]{0,2}$/.exec(left)?.[0] ?? '';
      if (before) out[out.length - 1] = left.slice(0, left.length - before.length);
    }
    const right = items[i + 1];
    if (typeof right === 'string') {
      after = /^[\u4e00-\u9fff]{0,3}[，。、；：？,.;:?]/.exec(right)?.[0] ?? '';
      if (after) items[i + 1] = right.slice(after.length);
    }
    const word = cloneElement(item as ReactElement, { key: `w${i}` });
    // Between two of these Safari sees no place to break the line unless it is shown one.
    if (isValidElement(out.filter((node) => node !== '').pop())) out.push(<wbr key={`b${i}`} />);
    out.push(
      before || after ? (
        <span
          className="nb"
          key={`n${i}`}
          style={{ '--beside': before.length + after.length } as React.CSSProperties}
        >
          {before}
          {word}
          {after}
        </span>
      ) : (
        word
      ),
    );
  }
  return out.map((node, i) =>
    typeof node === 'string' ? <Fragment key={`t${i}`}>{unsplit(node)}</Fragment> : node,
  );
}

export const Lede = ({ children }: { children: ReactNode }) => (
  <p className="lede">{glue(children)}</p>
);
/** Short facts in a row: only the ones there are, with commas between them. */
export const commas = (facts: ReactNode[]): ReactNode =>
  facts.filter(Boolean).map((fact, at) => (
    <Fragment key={at}>
      {at > 0 && comma()}
      {fact}
    </Fragment>
  ));
export const Say = ({ children }: { children: ReactNode }) => (
  <p className="say">{glue(children)}</p>
);
export const Note = ({ children, bad }: { children: ReactNode; bad?: boolean }) => (
  <p className={cls('note', bad && 'bad')} role={bad ? 'alert' : undefined}>
    {children}
  </p>
);
export const Void = ({ children }: { children: ReactNode }) => <p className="void">{children}</p>;

/** Large figures: the unit is set smaller, and a leading 1 sits flush with the text below. */
export const Large = ({ of: [value, unit] }: { of: Figure }) => (
  <>
    {value.startsWith('1') && <i className="lead" />}
    {value}
    {unit && <small className={isTight(unit) ? 'pc' : undefined}>{unit}</small>}
  </>
);

export const Spec = ({
  title,
  children,
  className,
}: {
  title: ReactNode;
  children: ReactNode;
  className?: string;
}) => (
  <section className={cls('spec', className)}>
    <h2>{title}</h2>
    <div>{children}</div>
  </section>
);
export const Facts = ({ children }: { children: ReactNode }) => (
  <dl className="facts">{children}</dl>
);
export const Fact = ({
  name,
  children,
  wide,
  tone,
}: {
  name: ReactNode;
  children: ReactNode;
  wide?: boolean;
  tone?: string;
}) => (
  <div className={wide ? 'wide' : undefined}>
    <dt>{name}</dt>
    <dd className={cls('num', tone)}>{children}</dd>
  </div>
);
export const Acts = ({ children, foot }: { children: ReactNode; foot?: boolean }) => (
  <div className={cls('acts', foot && 'foot')}>{children}</div>
);

const Label = ({ name, note, bad }: { name: ReactNode; note?: ReactNode; bad?: string }) => (
  <span>
    {unsplit(name)}
    {note && <small>{unsplit(note)}</small>}
    {bad && (
      <small className="bad" role="alert">
        {unsplit(bad)}
      </small>
    )}
  </span>
);
export { Label };

/** One line: a name on the left, what it is on the right. */
export function Line({
  name,
  note,
  value,
  to,
  onPress,
  children,
}: {
  name: ReactNode;
  note?: ReactNode;
  value?: ReactNode;
  to?: string;
  onPress?: () => void;
  children?: ReactNode;
}) {
  const body = (
    <>
      <Label name={name} note={note} />
      <span className="val num">{unsplit(value ?? children)}</span>
    </>
  );
  if (to) {
    return (
      <Link className="row go" href={to} onPress={onPress}>
        {body}
      </Link>
    );
  }
  if (onPress) {
    return (
      <Button className="row go" onPress={onPress}>
        {body}
      </Button>
    );
  }
  return <div className="row">{body}</div>;
}
export const Does = ({
  name,
  note,
  children,
}: {
  name: ReactNode;
  note?: ReactNode;
  children?: ReactNode;
}) => (
  <div className="row">
    <Label name={name} note={note} />
    <span className="does">{children}</span>
  </div>
);

export interface Pick {
  name: ReactNode;
  note?: ReactNode;
  /** What it is right now, on the far side. */
  side?: ReactNode;
  to?: string;
  onPress?: () => void;
}
/** Several ways to go on, one below the other. */
export const Picks = ({ items }: { items: Pick[] }) => (
  <div className="picks">
    {items.map(({ name, note, side, to, onPress }, i) => {
      const body = (
        <>
          <span>
            <b>{name}</b>
            {note && <small>{note}</small>}
          </span>
          {side && <small>{side}</small>}
        </>
      );
      return to ? (
        <Link key={i} className="pick" href={to}>
          {body}
        </Link>
      ) : (
        <Button key={i} className="pick" onPress={onPress}>
          {body}
        </Button>
      );
    })}
  </div>
);

export const Toggle = ({
  label,
  on,
  onChange,
  off,
}: {
  label: string;
  on: boolean;
  onChange: (on: boolean) => void;
  off?: boolean;
}) => (
  <Switch className="sw" aria-label={label} isSelected={on} isDisabled={off} onChange={onChange}>
    <i />
  </Switch>
);

const pen =
  typeof document === 'undefined'
    ? null
    : document.createElement('canvas').getContext('2d', { willReadFrequently: true });
const bearings = new Map<string, number>();
/** How far the ink of a glyph is from where it starts. Safari's own measure of it is always 0. */
function bearingOf(glyph: string, font: string) {
  const known = bearings.get(font + glyph);
  if (known !== undefined || !pen) return known ?? 0;
  const [wide, tall, fine] = [24, 80, 4];
  pen.canvas.width = wide * fine;
  pen.canvas.height = tall * fine;
  pen.scale(fine, fine);
  pen.font = font;
  pen.fillText(glyph, 0, 60);
  const { data } = pen.getImageData(0, 0, wide * fine, tall * fine);
  let left = wide * fine;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] > 127) left = Math.min(left, ((i - 3) / 4) % (wide * fine));
  }
  const bearing = left === wide * fine ? 0 : left / fine;
  bearings.set(font + glyph, bearing);
  return bearing;
}
/** Every glyph carries its own side bearing; without it the title lines up with the text below. */
export function Heading({
  children,
  className,
  grows,
}: {
  children: ReactNode;
  className?: string;
  grows?: boolean;
}) {
  const ref = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    const h = ref.current;
    const first = h?.textContent?.trim()[0];
    if (!h || !first || !pen || h.querySelector('input')) return;
    const { fontWeight, fontSize, fontFamily } = getComputedStyle(h);
    const bearing = bearingOf(first, `${fontWeight} ${fontSize} ${fontFamily}`);
    h.style.marginInlineStart = `${Math.min(0, 1 - bearing).toFixed(1)}px`;
  });
  return (
    <h1
      ref={ref}
      tabIndex={-1}
      className={className}
      style={grows ? { viewTransitionName: 'title' } : undefined}
    >
      {children}
    </h1>
  );
}
export function Title({
  children,
  quiet,
  tone,
}: {
  children: ReactNode;
  quiet?: boolean;
  tone?: string;
}) {
  const { pathname } = useLocation();
  const grows = useViewTransitionState(pathname) && pathname.split('/').length > 2;
  return (
    <Heading className={cls(quiet && 'sr', tone) || undefined} grows={grows}>
      {children}
    </Heading>
  );
}

export const ICON = {
  search: (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="9" cy="9" r="5.5" />
      <path d="m13.2 13.2 3.8 3.8" />
    </svg>
  ),
  plus: (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M10 4v12M4 10h12" />
    </svg>
  ),
  check: (
    <svg viewBox="0 0 14 14" aria-hidden="true">
      <path d="m2.5 7.5 3 3 6-7" />
    </svg>
  ),
};

/** How much of something is used, in the same solid grey as the chart. */
export const Meter = ({ share, tone }: { share: number; tone?: string }) => (
  <i className={cls('meter', tone)}>
    {share > 0 && <i style={{ width: `${Math.min(100, share).toFixed(1)}%` }} />}
  </i>
);
/** The last two minutes at the size of a word: 4 px for each value. */
export function Mini({ values }: { values: (number | null)[] }) {
  const wide = values.length * 4;
  const max = Math.max(...values.map((v) => v ?? 0), 0.001);
  const line = lineOf(values);
  const at = Array.from({ length: wide + 1 }, (_, x) => (x / wide) * (values.length - 1));
  const shapes = runs(at.map((t) => (values[Math.round(t)] ?? null) !== null)).map(([from, to]) => {
    const top = at
      .slice(from, to + 1)
      .map((t, i) => `${from + i} ${(16 - Math.max(1, (line(t) / max) * 16)).toFixed(2)}`);
    return `M${from} 16L${top.join(' ')} ${to} 16z`;
  });
  return (
    <svg className="mini" width={wide} height="16" aria-hidden="true">
      <path d={shapes.join('')} />
    </svg>
  );
}
export function Bars({ rows, show }: { rows: [ReactNode, number][]; show: (n: number) => string }) {
  const max = Math.max(...rows.map((r) => r[1]), 0.001);
  return (
    <ul className="bars">
      {rows.map(([label, v], i) => (
        <li key={i}>
          <span>{label}</span>
          <Meter share={(v / max) * 100} tone="bare" />
          <span className="num">{show(v)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Long addresses may break after a slash or a colon, never inside a word. */
export const breakable = (text: string) =>
  text.split(/(?<=[:/])(?=[^:/])/).flatMap((part, i) => (i ? [<wbr key={i} />, part] : [part]));

export { cls };
