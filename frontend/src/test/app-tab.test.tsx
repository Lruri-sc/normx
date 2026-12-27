import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';

import { keys } from '@/api/queryKeys';
import type { HeroProps } from '@/app/ui/shell';
import { Hero } from '@/app/ui/shell';
import { queryClient } from '@/queryClient';

const tabOf = (path: string, hero: HeroProps, serverName = '东京') => {
  queryClient.setQueryData(keys.settings.defaults(), { serverName });
  const router = createMemoryRouter([{ path: '*', element: <Hero {...hero} /> }], {
    initialEntries: [path],
  });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return document.title;
};

// Tabs, bookmarks and the history all show it, and several panels are often open at once.
describe('what the browser calls a page', () => {
  afterEach(() => queryClient.clear());

  it('is the name of a section, not what its title happens to say right now', () => {
    expect(tabOf('/users', { title: '9 个用户' })).toBe('用户 · 东京');
  });

  it('is the title of anything below one, without its full stop', () => {
    expect(tabOf('/network/exits/tokyo', { title: 'tokyo', back: '‹' })).toBe('tokyo · 东京');
    expect(tabOf('/network/exits/new', { title: '从哪儿出去？', back: '‹' })).toBe(
      '从哪儿出去？ · 东京',
    );
    expect(tabOf('/users/edit', { title: '一起改 2 人。', back: '‹' })).toBe('一起改 2 人 · 东京');
  });

  it('says where it is while the server has no name', () => {
    expect(tabOf('/', { title: '一切正常。' }, '')).toBe('概览 · localhost');
  });
});
