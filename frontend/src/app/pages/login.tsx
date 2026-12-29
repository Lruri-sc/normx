import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { CSSProperties, FormEvent, KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';

import { why } from '../api';
import { needsCode, signIn, TRIES, WAIT } from '../data/signin';
import { Caret } from '../ui/caret';
import { follow } from '../ui/follow';
import { L, NB, useLang } from '../ui/lang';
import { Btn, Heading, Lede } from '../ui/parts';
import { Trace } from '../ui/trace';

const DIGITS = 6;
/** What is written, line by line. The last one is there only once it is asked for. */
const LINES = [
  { name: 'username', type: 'text', fill: 'username' },
  { name: 'password', type: 'password', fill: 'current-password' },
  { name: 'code', type: 'text', fill: 'one-time-code' },
] as const;
const [NAME, PASSWORD, CODE] = [0, 1, 2];

/** The front page before it is connected: once somebody is in, its line goes on as the chart. */
export function Login({ onIn }: { onIn: () => Promise<void> }) {
  useLang();
  /** The line in hand. It stays where it is, and the others move past it like paper. */
  const [at, setAt] = useState(NAME);
  const [coded, setCoded] = useState(false);
  const [bad, setBad] = useState<() => string>();
  const [busy, setBusy] = useState(false);
  /** A filler may send a second time before the page has even been drawn as busy. */
  const sending = useRef(false);
  const tries = useRef(0);
  const twostep = useRef<Promise<boolean>>(undefined);
  const form = useRef<HTMLFormElement>(null);
  // Asked at once, so that the answer is there by the time the password is typed.
  useEffect(() => {
    twostep.current = needsCode();
    twostep.current.catch(() => undefined);
  }, []);
  useEffect(() => {
    document.title = `${L('登录', 'Sign in')} · ${window.location.hostname}`;
  });
  useEffect(() => {
    // A click beside the text does not take the caret away, and brings it back where it was.
    const hold = (e: MouseEvent) => {
      const at = e.target as Element;
      // A menu that a filler lays over the page is no part of it.
      const ours = at.contains(form.current) || at.closest('.login');
      if (!ours || at.closest('input, button')) return;
      e.preventDefault();
      const line = form.current?.querySelector<HTMLInputElement>('[data-at="0"] > input');
      line?.focus({ preventScroll: true });
    };
    // Some fillers let go of the line they wrote last, and then Return belongs to nobody.
    const enter = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Enter' && document.activeElement === document.body) {
        form.current?.requestSubmit();
      }
    };
    document.addEventListener('mousedown', hold);
    document.addEventListener('keydown', enter);
    return () => {
      document.removeEventListener('mousedown', hold);
      document.removeEventListener('keydown', enter);
    };
  }, []);

  const say = (text?: () => string) => setBad(() => text);
  // Read from the page itself: a browser that fills both in may not say that it did.
  const field = (line: number) =>
    form.current?.elements.namedItem(LINES[line].name) as HTMLInputElement | null;
  const given = (line: number) => field(line)?.value ?? '';
  const wipe = (line: number) => {
    const old = field(line);
    if (old) old.value = '';
  };
  const take = (line: number) => {
    // By the time the password is changed, the code is an old one.
    if (line !== CODE) wipe(CODE);
    setAt(line);
  };
  const go = (line: number, column = Infinity) => {
    const next = field(line);
    if (!next) return;
    take(line);
    next.focus({ preventScroll: true });
    const to = Math.min(column, next.value.length);
    next.setSelectionRange(to, to);
  };

  /** One thing at a time. The line it ends on is in hand only once it can be written in again. */
  const during = async (run: () => Promise<number>) => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    say();
    let line: number | undefined;
    try {
      line = await run();
    } catch (error) {
      say(() => why(error));
    }
    sending.current = false;
    flushSync(() => {
      setBusy(false);
      if (line === CODE) setCoded(true);
    });
    if (line === undefined) return;
    // Seen below first, or a new line would be there at once instead of moving up.
    form.current?.getBoundingClientRect();
    go(line);
  };
  const enter = async (line: number, no: () => string) => {
    if (await signIn(given(NAME), given(PASSWORD), given(CODE))) {
      await onIn();
      // Once the panel is there this page is gone, so a yes is never answered.
      return new Promise<never>(() => undefined);
    }
    tries.current += 1;
    say(
      tries.current < TRIES
        ? no
        : () =>
            L(
              `连续 ${TRIES}${NB}次登录失败，请在 ${WAIT}${NB}分钟后重试`,
              `${TRIES} failed attempts in a row. Try again in ${WAIT} minutes.`,
            ),
    );
    wipe(line);
    return line;
  };
  const last = coded ? CODE : PASSWORD;
  const send = () =>
    during(async () => {
      if (coded) {
        return enter(CODE, () =>
          L('验证失败，验证码已过期或密码错误', 'Expired code or incorrect password'),
        );
      }
      if (await (twostep.current ?? needsCode()).catch(needsCode)) return CODE;
      return enter(PASSWORD, () => L('用户名或密码错误', 'Incorrect username or password'));
    });
  const gap = () => LINES.slice(0, last + 1).findIndex((_, line) => !given(line));
  /** What is still missing comes first. */
  const done = () => {
    const line = gap();
    if (line < 0) void send();
    else go(line);
  };
  // A filler leaves the focus wherever it likes; what counts is where there is something to write.
  const moved = useEffectEvent((filled: boolean) => {
    const here = LINES.findIndex((_, line) => field(line) === document.activeElement);
    if (here < 0 || here === at) return;
    const missing = gap();
    if (!filled) take(here);
    else if (!busy) go(missing < 0 ? last : missing);
  });
  useEffect(() => (form.current ? follow(form.current, moved) : undefined), []);
  /** Return ends the line in hand, and the last one ends the page. */
  const next = () => {
    if (!given(at) || (at === CODE && given(CODE).length < DIGITS)) return;
    if (at < last) go(at + 1);
    else done();
  };
  const keys = (e: KeyboardEvent<HTMLInputElement>) => {
    if (busy || e.nativeEvent.isComposing) return;
    const { value, selectionEnd } = e.currentTarget;
    const { key, repeat } = e;
    // A key held down stops at the start of the line instead of eating the one above.
    const back = key === 'ArrowUp' || (key === 'Backspace' && !value && !repeat);
    const on = key === 'ArrowDown' && value;
    if (key === 'Enter') next();
    else if (back && at > NAME)
      go(at - 1, key === 'Backspace' ? undefined : (selectionEnd ?? undefined));
    else if (on && at < last) go(at + 1, selectionEnd ?? undefined);
    else return;
    e.preventDefault();
  };
  const wrote = (e: FormEvent<HTMLInputElement>, line: number) => {
    const el = e.currentTarget;
    // A browser fills in the password while somebody is still at the name.
    if (line === PASSWORD && at === NAME && el.value) go(PASSWORD);
    if (line !== CODE) return;
    const code = el.value.replace(/\D/g, '').slice(0, DIGITS);
    if (code !== el.value) el.value = code;
    if (code.length === DIGITS) void send();
  };

  const hints = [
    L('用户名', 'Username'),
    L('密码', 'Password'),
    L(`${DIGITS}${NB}位验证码`, `${DIGITS}-digit code`),
  ];
  return (
    <main className="login">
      <div className="wrap">
        <section className="hero">
          <div>
            <Heading>{L('登录', 'Sign in')}</Heading>
            {bad ? (
              <p className="lede bad" role="alert">
                {bad()}
              </p>
            ) : (
              <Lede>
                {at === CODE
                  ? L('验证码在验证器中查看', 'The code is in your authenticator app')
                  : window.location.hostname}
              </Lede>
            )}
          </div>
        </section>
        <form
          ref={form}
          name="login"
          // Should a filler ever submit it past the page, the password stays out of the address.
          method="post"
          noValidate
          style={{ '--below': last - at } as CSSProperties}
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy) done();
          }}
        >
          {LINES.slice(0, last + 1).map(({ name, type, fill }, line) => (
            <div
              key={name}
              className="ln"
              data-at={line - at}
              style={{ '--at': line - at } as CSSProperties}
            >
              <input
                name={name}
                type={type}
                aria-label={hints[line]}
                placeholder={hints[line]}
                autoComplete={fill}
                inputMode={line === CODE ? 'numeric' : undefined}
                enterKeyHint={line === NAME ? 'next' : 'go'}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                required
                readOnly={busy}
                // eslint-disable-next-line jsx-a11y/no-autofocus
                autoFocus={line === NAME}
                onKeyDown={keys}
                onInput={(e) => wrote(e, line)}
                onAnimationStart={() => {
                  // Filled in before anybody came. Later on it may be no more than a look at a choice.
                  if (line === PASSWORD && !navigator.userActivation?.hasBeenActive) go(line);
                }}
              />
              <Caret />
            </div>
          ))}
          <Btn main type="submit" off={busy}>
            {busy ? L('登录中…', 'Signing in…') : L('登录', 'Sign in')}
          </Btn>
        </form>
      </div>
      <div className="wave" data-as="line">
        <Trace of={form} />
      </div>
    </main>
  );
}
