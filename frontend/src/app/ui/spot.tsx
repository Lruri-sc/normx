import { createContext } from 'react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router';

export const Spot = createContext('');
/** `?at=key` points at one row or one set of choices, for links that come from the search page. */
export function SpotProvider({ children }: { children: ReactNode }) {
  const [params] = useSearchParams();
  return <Spot.Provider value={params.get('at') ?? ''}>{children}</Spot.Provider>;
}
