import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-aria-components';
import { Navigate, useLocation, useNavigationType, useViewTransitionState } from 'react-router';

import { useDefaults } from '../data/nodes';
import { L, NB, sentence, T } from './lang';
import type { Pair } from './lang';
import { Act, Acts, Btn, cls, ICON, Title } from './parts';
import { apply, discard, hasChanges, useDrafts } from './sheet';
import { store } from './store';
import { Toast } from './toast';
import { marked, tell, view } from './view';

export const SECTIONS: Record<string, Pair> = {
  '/': ['概览', 'Overview'],
  '/users': ['用户', 'Users'],
  '/network': ['网络', 'Network'],
  '/settings': ['设置', 'Settings'],
};
/** Pages that can be “back to”: the four sections, and what the pages themselves add. */
const NAMES = new Map<string, Pair>(Object.entries(SECTIONS));
export const nameUp = (path: string, name: Pair) => NAMES.set(path, name);
/** A page without a name of its own to go back to is called after the section it is in. */
const nameOf = (path: string): Pair => {
  let at = path;
  while (at && !NAMES.has(at)) at = at.slice(0, at.lastIndexOf('/'));
  return NAMES.get(at || '/') as Pair;
};

export interface Came {
  from?: string;
}

/** Shares the page's left and right edge. */
export const Wrap = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cls('wrap', className)}>{children}</div>
);

export interface HeroProps {
  title: ReactNode;
  tone?: string;
  body?: ReactNode;
  acts?: ReactNode;
  side?: ReactNode;
  className?: string;
  /** Read out but not drawn: the page already says what it is. */
  quiet?: boolean;
  back?: ReactNode;
  /** What the browser calls the page, where the title is something to fill in. */
  tab?: string;
}
export function Hero({ title, tone, body, acts, side, className, quiet, back, tab }: HeroProps) {
  const words = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();
  const { serverName } = useDefaults();
  // The title of a section says how things stand, so the section goes by its name.
  const name = tab ?? (!back && NAMES.has(pathname) && T(nameOf(pathname)));
  useEffect(() => {
    const own = name || words.current?.querySelector('h1')?.textContent || '';
    const where = String(serverName || window.location.hostname);
    document.title = [own.replace(/[。.]$/, ''), where].filter(Boolean).join(' · ');
  });
  return (
    <section className={cls('hero', className)}>
      <div ref={words}>
        {back}
        <Title quiet={quiet} tone={tone}>
          {title}
        </Title>
        {body}
        {acts && <Acts>{acts}</Acts>}
      </div>
      {side}
    </section>
  );
}

function Back({ to, name }: { to: string; name?: Pair }) {
  const { state } = useLocation();
  const from = (state as Came | null)?.from;
  // Where it was opened from, if that is a page one can return to; its own parent otherwise.
  const came = from && NAMES.has(from.split('?')[0]);
  const up = came ? from : to;
  return (
    <Link
      className="back"
      href={up}
      routerOptions={{ viewTransition: true, state: { back: true } }}
    >
      ‹{NB}
      {T((!came && name) || nameOf(up.split('?')[0]))}
    </Link>
  );
}

/** Every page below a section: the way back, one title, then the specifics. */
export function Detail({
  up,
  upName,
  chart,
  children,
  ...hero
}: Omit<HeroProps, 'back'> & {
  up: string;
  upName?: Pair;
  chart?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <main>
      <Wrap>
        <Hero {...hero} back={<Back to={up} name={upName} />} />
      </Wrap>
      {chart}
      <Wrap className="specs">{children}</Wrap>
    </main>
  );
}

/** The name in a list that grows into the next page's title. */
export function Grows({ to, children }: { to: string; children: ReactNode }) {
  const moving = useViewTransitionState(to);
  return <b style={moving ? { viewTransitionName: 'title' } : undefined}>{children}</b>;
}

export function NavBar() {
  const { pathname } = useLocation();
  const at = pathname === '/' ? '/' : `/${pathname.split('/')[1]}`;
  const here = at === '/servers' ? '/settings' : at;
  return (
    <header className="bar">
      <div>
        <nav aria-label={L('主导航', 'Main')}>
          {Object.entries(SECTIONS).map(([path, name]) => (
            <Link
              key={path}
              href={path}
              data-t={T(name)}
              aria-current={here === path ? 'page' : undefined}
            >
              <span>{T(name)}</span>
            </Link>
          ))}
          <Link
            className="icon"
            href="/search"
            aria-label={L('搜索', 'Search')}
            aria-current={at === '/search' ? 'page' : undefined}
          >
            {ICON.search}
          </Link>
        </nav>
      </div>
    </header>
  );
}

const floor = store<{
  el: HTMLElement | null;
  taken: number;
  failed: string;
  instead?: ReactNode;
}>({
  el: null,
  taken: 0,
  failed: '',
});
/** A page may take the bottom bar, for what was ticked in a list. */
export function Dock({ children }: { children: ReactNode }) {
  const el = floor.use((now) => now.el);
  useEffect(() => {
    floor.set((now) => ({ taken: now.taken + 1 }));
    return () => floor.set((now) => ({ taken: now.taken - 1 }));
  }, []);
  return el ? createPortal(<div className="dock">{children}</div>, el) : null;
}

/** Takes the place of what the bar says, so the bar itself stays where it is. */
export function Instead({ children }: { children: ReactNode }) {
  useEffect(() => {
    floor.set({ instead: children });
    return () => floor.set({ instead: undefined });
  }, [children]);
  return null;
}

async function applyAll() {
  if (view.get().busy) return;
  view.set({ busy: 'apply' });
  floor.set({ failed: '' });
  try {
    const { saved, failed, problems, first, said } = await apply();
    if (failed.length) {
      floor.set({
        failed: `${failed[0].name}${L('保存失败：', ' couldn’t be saved: ')}${sentence(failed[0].why)}`,
      });
    } else if (problems) {
      floor.set({ failed: marked(problems, () => floor.set({ failed: first ?? '' })) });
    } else if (saved.length) tell(said ?? L('已应用', 'Applied'));
  } finally {
    view.set({ busy: '' });
  }
}

function Changes() {
  const { count, risky } = useDrafts();
  const busy = view.use((now) => now.busy === 'apply');
  const failed = floor.use((now) => now.failed);
  const taken = floor.use((now) => now.taken > 0);
  useEffect(() => floor.set({ failed: '' }), [count]);
  const instead = floor.use((now) => now.instead);
  if (taken || !(count || instead)) return null;
  if (instead) return <div className="dock">{instead}</div>;
  return (
    <div className="dock">
      <span className={cls('num', failed && 'bad')} role={failed ? 'alert' : undefined}>
        {failed || L(`${count}${NB}项更改`, `${count} ${count === 1 ? 'change' : 'changes'}`)}
        {!failed && risky && (
          <span className="roomy">
            {L(`，应用后面板将重启（约 5${NB}秒）`, '. The panel will restart (about 5 seconds)')}
          </span>
        )}
      </span>
      <span className="ends">
        <Act onPress={() => discard()}>{L('放弃', 'Discard')}</Act>
        <Btn main onPress={applyAll}>
          {busy ? L('应用中…', 'Applying…') : L('应用', 'Apply')}
        </Btn>
      </span>
    </div>
  );
}

/** Only these two things ever sit above the page: what was just done, and what is unsaved. */
export function Floats() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current as HTMLDivElement;
    floor.set({ el });
    // The bar grows with what it has to say, and the end of the page has to stay in reach.
    const watch = new ResizeObserver(() =>
      document.documentElement.style.setProperty('--dock', `${el.offsetHeight}px`),
    );
    watch.observe(el);
    return () => {
      watch.disconnect();
      floor.set({ el: null });
    };
  }, []);
  useEffect(() => {
    const ask = (e: BeforeUnloadEvent) => {
      if (hasChanges()) e.preventDefault();
    };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, []);
  return (
    <div className="floats">
      <Toast />
      <div ref={ref}>
        <Changes />
      </div>
    </div>
  );
}

const spots = new Map<string, number>();
/** The same thing under a new name: the address follows, and nothing on the page moves. */
export function Renamed({ to }: { to: string }) {
  const { state } = useLocation();
  return <Navigate to={to} replace state={{ ...(state as object | null), stay: true }} />;
}

/** The heading on show: some pages have one for wide windows and another for narrow ones. */
export const headline = () =>
  [...document.querySelectorAll<HTMLElement>('main h1')].find((h) => h.offsetParent);

/** New pages start at the top; going back returns to the same place and the same link. */
export function useTravel() {
  const { pathname, state, search } = useLocation();
  const type = useNavigationType();
  const came = useRef('');
  const [first] = useState(pathname);
  useLayoutEffect(() => {
    const before = came.current;
    came.current = pathname;
    const said = state as { back?: boolean; stay?: boolean } | null;
    const back = type === 'POP' || Boolean(said?.back);
    const stay = type === 'REPLACE' && Boolean(said?.stay);
    if (!stay) view.set({ open: '', item: '', oops: '' });
    if (before && before !== pathname && !stay && !new URLSearchParams(search).has('at')) {
      window.scrollTo(0, back ? (spots.get(pathname) ?? 0) : 0);
      const opener =
        back &&
        [...document.querySelectorAll<HTMLAnchorElement>('main a[href]')].find(
          (a) => new URL(a.href).pathname.endsWith(before) && before !== '/',
        );
      const target = opener || document.querySelector<HTMLElement>('[data-first]') || headline();
      // Choosing between tabs keeps the focus on them, as long as they are still there.
      const tab = document.activeElement;
      if (!(tab instanceof HTMLElement && tab.matches('.tab') && tab.offsetParent)) {
        target?.focus({ preventScroll: true });
      }
    }
    const note = () => spots.set(pathname, window.scrollY);
    window.addEventListener('scroll', note, { passive: true });
    return () => window.removeEventListener('scroll', note);
    // `state` and `type` belong to the same move as `pathname`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, first]);
}
