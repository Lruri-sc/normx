import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Button, Link } from 'react-aria-components';
import { useLocation, useNavigate } from 'react-router';

import { count, L, NB, nb } from '../ui/lang';
import { cls, Void } from '../ui/parts';
import { nameUp, Wrap } from '../ui/shell';
import { store } from '../ui/store';
import { find } from './search/find';
import type { Found } from './search/find';
import { usePool } from './search/pool';

nameUp('/search', ['搜索', 'Search']);

/** Kept, so that coming back from something found shows the others again. */
const asked = store({ text: '' });

export function Search() {
  const navigate = useNavigate();
  const { key: visit } = useLocation();
  const box = useRef<HTMLInputElement>(null);
  const text = asked.use((now) => now.text);
  const [hot, setHot] = useState(0);
  const pool = usePool(Boolean(text.trim()));
  const hits = find(pool, text);
  const at = Math.min(hot, Math.max(hits.length - 1, 0));
  // What was asked last time is still there, ready to be typed over.
  useEffect(() => box.current?.select(), []);
  const open = (f: Found) => {
    if (f.to) void navigate(f.to, { state: { from: '/search' } });
    else f.run?.();
  };
  const type = (next: string) => {
    asked.set({ text: next });
    setHot(0);
  };
  const keys = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setHot(Math.max(0, Math.min(hits.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1))));
    } else if (e.key === 'Enter' && hits[at]) {
      e.preventDefault();
      open(hits[at]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (text) type('');
      // Opened by its address, so there is no page of the panel to go back to.
      else void (visit === 'default' ? navigate('/') : navigate(-1));
    }
  };
  return (
    <main>
      <Wrap>
        <section className="hero">
          <div>
            <h1 className="sr">{L('搜索', 'Search')}</h1>
            <input
              ref={box}
              className="bigname"
              data-first
              // eslint-disable-next-line jsx-a11y/no-autofocus
              autoFocus
              value={text}
              placeholder={L('搜索', 'Search')}
              aria-label={L('搜索', 'Search')}
              aria-describedby="found"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="go"
              onKeyDown={keys}
              onChange={(e) => type(e.target.value)}
            />
          </div>
        </section>
        <p className="sr" id="found" role="status">
          {text.trim() && L(`${hits.length}${NB}个结果`, count(hits.length, 'result'))}
        </p>
        <div className="picks">
          {hits.map((f, i) => {
            const inner = (
              <>
                <span className="nm">
                  <b>{f.title}</b>
                  {f.where && <small>{f.where}</small>}
                </span>
                <span className="val num">{f.now}</span>
              </>
            );
            const common = {
              className: cls('pick hit'),
              'aria-current': i === at || undefined,
              onHoverStart: () => setHot(i),
            };
            const key = `${f.to ?? ''} ${f.title} ${f.where}`;
            return f.to ? (
              <Link key={key} {...common} href={f.to}>
                {inner}
              </Link>
            ) : (
              <Button key={key} {...common} onPress={f.run}>
                {inner}
              </Button>
            );
          })}
        </div>
        {!hits.length && (
          <Void>{nb(L(`未找到“${text.trim()}”`, `No results for “${text.trim()}”`))}</Void>
        )}
      </Wrap>
    </main>
  );
}
