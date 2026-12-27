import { useRef, useState } from 'react';

import { L } from './lang';
import { cls } from './parts';

const LONG = 6;
/** Six digits in six places, yet one field: a pasted code or one the phone offers fits as it is. */
export function Code({
  onFull,
  busy,
  bad,
}: {
  onFull: (code: string, again: () => void) => void;
  busy?: boolean;
  bad?: boolean;
}) {
  const [code, setCode] = useState('');
  const [on, setOn] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  const again = () => {
    setCode('');
    box.current?.focus();
  };
  const at = Math.min(code.length, LONG - 1);
  return (
    <label className={cls('code6', bad && 'off')}>
      <input
        ref={box}
        className="sr"
        name="code"
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        aria-label={L('验证器中的 6 位验证码', '6-digit code from your authenticator app')}
        aria-invalid={bad || undefined}
        value={code}
        readOnly={busy}
        // eslint-disable-next-line jsx-a11y/no-autofocus
        autoFocus
        onFocus={() => setOn(true)}
        onBlur={() => setOn(false)}
        onChange={(e) => {
          const next = e.target.value.replace(/\D/g, '').slice(0, LONG);
          setCode(next);
          if (next.length === LONG && next !== code) onFull(next, again);
        }}
      />
      {Array.from({ length: LONG }, (_, i) => (
        <span key={i} aria-hidden className={cls('num', on && !busy && i === at && 'on')}>
          {code[i] ?? ''}
        </span>
      ))}
    </label>
  );
}
