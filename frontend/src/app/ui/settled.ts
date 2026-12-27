import { useEffect, useState } from 'react';

/** The value once it has stopped changing, so the server is asked once and not per keystroke. */
export function useSettled<T extends string | number>(value: T, ms = 250): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), ms);
    return () => window.clearTimeout(timer);
  }, [value, ms]);
  return settled;
}
