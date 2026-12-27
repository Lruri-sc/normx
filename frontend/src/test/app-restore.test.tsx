import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, it } from 'vitest';

import { keys } from '@/api/queryKeys';
import { RestorePage } from '@/app/pages/settings/restore';
import { NB } from '@/app/ui/lang';
import { queryClient } from '@/queryClient';

afterEach(() => queryClient.clear());

// The number and its unit used to be joined like a list: “528，KB”.
it('says how big the chosen backup is', () => {
  queryClient.setQueryData(keys.settings.defaults(), { serverName: '东京' });
  const router = createMemoryRouter([{ path: '*', element: <RestorePage /> }]);
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  const file = new File([new Uint8Array(528 * 1024)], 'x-ui.db');
  fireEvent.change(screen.getByLabelText('备份文件'), { target: { files: [file] } });
  expect(screen.getByText('大小').parentElement?.textContent).toBe(`大小528${NB}KB`);
});
