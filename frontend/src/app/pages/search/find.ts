/** Something that can be found: a thing, a setting, a page, or a press. */
export interface Found {
  title: string;
  /** Where it is, or what kind of thing it is. */
  where: string;
  /** What it is set to, or how it is doing. */
  now?: string;
  to?: string;
  run?: () => void;
  /** Other words for it, in either language. */
  also?: string;
  /** Its name in the settings file, looked at once enough of it is typed. */
  id?: string;
  /** What it was called before. */
  was?: readonly string[];
  /** Listed only for that old name, so one line per place is enough. */
  old?: boolean;
}

const plain = (text: string) => text.replaceAll('\u00a0', ' ').trim().toLowerCase();
const keyOf = (f: Found) => plain([f.title, f.where, f.also, ...(f.was ?? [])].join(' '));

/** Chinese has no spaces to split at: the letters are there, in the same order. */
function inOrder(text: string, query: string): boolean {
  let at = -1;
  return [...query].every((letter) => {
    at = text.indexOf(letter, at + 1);
    return at >= 0;
  });
}

/** How well an old name fits: all of it, its beginning, a part of it. */
const FIRST = { now: [2.2, 3.1, 4], old: [2.4, 3.2, 3.5] } as const;
/** Lower comes first: the name itself, the section called that, then its other and old names. */
function rank(f: Found, key: string, query: string): number {
  const title = plain(f.title);
  if (title === query) return -1;
  if (title.startsWith(query)) return 0;
  if ([title, plain(f.where)].some((text) => text.endsWith(` · ${query}`))) return 1;
  if (title.includes(query)) return 2;
  if (!key.includes(query)) return 5;
  if (
    plain(f.also ?? '')
      .split(/\s+/)
      .includes(query)
  )
    return 2.3;
  if (!f.was) return 4;
  const was = f.was.map(plain);
  const near = was.includes(query) ? 0 : was.some((name) => name.startsWith(query)) ? 1 : 2;
  return FIRST[f.old ? 'old' : 'now'][near];
}

export function find(pool: readonly Found[], asked: string, most = 9): Found[] {
  const query = plain(asked);
  if (!query) return pool.slice(0, most);
  const words = query.split(/\s+/);
  const tight = words.join('');
  const keyed = pool.map((f, at) => ({ f, at, key: keyOf(f) }));
  const exact = keyed.filter(
    ({ f, key }) =>
      words.every((word) => key.includes(word)) ||
      key.replaceAll(' ', '').includes(tight) ||
      // Short words are in too many names of settings: `bt` is in `subTitle`.
      (query.length > 3 && f.id?.toLowerCase().includes(query)),
  );
  const loose = !exact.length && /[\u4e00-\u9fff]/.test(query);
  const hits = loose ? keyed.filter(({ key }) => inOrder(key, tight)) : exact;
  // An old name for something that is listed as it is today adds nothing.
  const today = new Set(
    hits.filter(({ f }) => !f.old && f.to?.includes('?at=')).map(({ f }) => f.to),
  );
  const seen = new Set<string>();
  return hits
    .filter(({ f }) => !f.old || !today.has(f.to))
    .map((hit) => ({ ...hit, rank: rank(hit.f, hit.key, query) }))
    .sort((a, b) => a.rank - b.rank || a.at - b.at)
    .filter(({ f }) => {
      const place = f.old ? `${f.to} ${f.title}` : `${f.to ?? f.title} ${f.title}`;
      if (seen.has(place)) return false;
      seen.add(place);
      return true;
    })
    .slice(0, most)
    .map(({ f }) => f);
}
