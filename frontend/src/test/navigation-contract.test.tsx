import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { matchRoutes } from 'react-router';
import type { RouteObject } from 'react-router';
import { describe, expect, it } from 'vitest';

import { MOVED, routes } from '@/app/routes';
import { CATEGORIES } from '@/app/pages/prefs/around';
import { SECTIONS } from '@/app/ui/shell';

import { listFiles } from './list-files';

const pages = routes[0].children as RouteObject[];
/** The page an address opens, followed through a move, or nothing when there is none. */
function pageAt(address: string): string | undefined {
  const path = address.split('?')[0];
  const hit = matchRoutes([{ path: '/', children: pages }], path)?.at(-1);
  const { cat } = hit?.params ?? {};
  return cat && !CATEGORIES.some(({ id }) => id === cat)
    ? undefined
    : (hit?.route.path ?? (hit && '/'));
}

describe('addresses', () => {
  it('leads from every section of the bar to a page', () => {
    expect(Object.keys(SECTIONS).filter((path) => !pageAt(path))).toEqual([]);
  });

  it('leads from every address that moved to a page that stayed', () => {
    const lost = Object.values(MOVED).filter((to) => !pageAt(to) || to in MOVED);
    expect(lost).toEqual([]);
  });

  // A link nobody pressed while testing is found here: its page was renamed, or never was.
  it('has a page behind every address written in the pages', () => {
    const root = resolve(process.cwd(), 'src/app');
    const files = listFiles(root, { extensions: ['.ts', '.tsx', '.json'] });
    const address =
      /['"`](\/(?:users|network|settings|servers|log|metrics|search|api-docs)(?:[/?][^'"`\s]*)?)['"`]/g;
    const seen = files.flatMap((file) =>
      Array.from(readFileSync(file, 'utf8').matchAll(address), (m) => ({ file, to: m[1] })),
    );
    expect(seen.length).toBeGreaterThan(60);
    const dead = seen.filter(({ to }) => {
      const known = to.replace(/^\/settings\/\$\{[^}]*\}/, '/settings/sub');
      return !pageAt(known.replace(/\$\{[^}]*\}/g, '1'));
    });
    expect(dead.map(({ file, to }) => `${file.slice(root.length)}: ${to}`)).toEqual([]);
  });
});
