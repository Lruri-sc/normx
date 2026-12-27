import { useRef, useState } from 'react';

import { troubleIn } from '../data/json';
import { L } from './lang';
import { Act, Btn } from './parts';
import type { Json } from './path';
import { useSettled } from './settled';
import { Instead } from './shell';

interface Whole {
  label: string;
  value: unknown;
  /** What was typed, for as long as it is not taken in and shown the way the panel writes it. */
  typed?: string;
  onType: (text?: string) => void;
  take?: (value: Json) => void;
  className?: string;
}
/** A whole document as text, as tall as it is long. While it is broken there is nothing to apply. */
export function JsonBox({ label, value, typed, onType, take, className = 'code' }: Whole) {
  const box = useRef<HTMLTextAreaElement>(null);
  const [odd, setOdd] = useState(false);
  const shown = typed ?? (value === undefined ? '' : JSON.stringify(value, null, 2));
  const trouble = typed === undefined ? undefined : troubleIn(typed, true);
  const paused = useSettled(shown, 700) === shown;
  const type = (text: string) => {
    onType(text);
    if (troubleIn(text, true)) return;
    try {
      take?.(JSON.parse(text) as Json);
      setOdd(false);
    } catch {
      setOdd(true);
    }
  };
  const show = () => {
    const el = box.current;
    if (!el || !trouble) return;
    el.setSelectionRange(trouble.from, trouble.to);
    el.focus({ preventScroll: true });
    // A twin that ends with that line is exactly as tall as the way down to it.
    const twin = el.cloneNode() as HTMLTextAreaElement;
    twin.value = shown.slice(0, trouble.to);
    twin.rows = 1;
    twin.style.minHeight = '0';
    el.after(twin);
    const down = twin.scrollHeight;
    twin.remove();
    window.scrollBy({ top: el.getBoundingClientRect().top + down - window.innerHeight / 2 });
  };
  const drop = () => {
    setOdd(false);
    onType();
  };
  const said = trouble?.said ?? (odd ? L('面板无法解析此内容', 'The panel can’t parse this') : '');
  return (
    <>
      <textarea
        ref={box}
        className={className}
        aria-label={label}
        aria-invalid={(Boolean(said) && paused) || undefined}
        rows={shown.split('\n').length}
        spellCheck={false}
        autoCapitalize="none"
        autoComplete="off"
        readOnly={!take}
        value={shown}
        onChange={(e) => type(e.target.value)}
        onBlur={() => typed !== undefined && !said && onType()}
      />
      {said && (
        <Instead>
          {paused ? (
            <span className="bad" role="alert">
              {said}
            </span>
          ) : (
            <span>{L('内容不完整', 'Incomplete')}</span>
          )}
          <span className="ends">
            <Act onPress={drop}>{L('放弃', 'Discard')}</Act>
            {trouble && (
              <Btn main onPress={show}>
                {L('转到该行', 'Go to line')}
              </Btn>
            )}
          </span>
        </Instead>
      )}
    </>
  );
}
