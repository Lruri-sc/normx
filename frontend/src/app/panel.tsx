import { useState } from 'react';
import { RouterProvider } from 'react-router/dom';

import { QueryProvider } from '@/api/QueryProvider';

import { makeRouter } from './routes';

export { lookAhead, quiet } from './data/server';
export { headline } from './ui/shell';

export function Panel() {
  const [router] = useState(makeRouter);
  return (
    <QueryProvider>
      <RouterProvider router={router} />
    </QueryProvider>
  );
}
