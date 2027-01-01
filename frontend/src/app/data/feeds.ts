import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';

import { queryClient } from '@/queryClient';

import { get, post, why } from '../api';
import { L, NB } from '../ui/lang';
import { same } from '../ui/path';
import { useDraft } from '../ui/sheet';
import type { Saved, Sheet } from '../ui/sheet';
import { each } from './checks';
import { refreshCore } from './core';

/** Someone else's subscription: every server in it becomes an exit here. */
export interface Feed {
  id?: number;
  /** Only until the server has given it an id. */
  key?: string;
  remark: string;
  url: string;
  enabled: boolean;
  tagPrefix: string;
  userAgent: string;
  /** Seconds. */
  updateInterval: number;
  allowPrivate: boolean;
  allowInsecure: boolean;
  /** Placed ahead of the exits written here, so its first one takes whatever no rule has caught. */
  prepend: boolean;
  lastUpdated?: number;
  lastError?: string;
  outboundCount?: number;
}
const KEY = ['xray', 'feeds'];
let made = 0;
export const newFeed = (): Feed => {
  made += 1;
  return {
    key: `new${made}`,
    remark: '',
    url: '',
    enabled: true,
    tagPrefix: '',
    userAgent: '',
    updateInterval: 600,
    allowPrivate: false,
    allowInsecure: false,
    prepend: false,
  };
};

const feedsQuery = {
  queryKey: KEY,
  queryFn: async () => (await get<Feed[] | null>('/xray/outbound-subs')) ?? [],
};
export const useFeeds = () => useQuery(feedsQuery);
const refreshFeeds = () =>
  Promise.all([queryClient.invalidateQueries({ queryKey: KEY }), refreshCore()]);

/** What a panel says of an update that did bring servers, only not all of them. */
const PARTLY = /^(dropped \d+ outbound|only the first \d+ links)/;
export const hasFailed = ({ lastError = '', outboundCount }: Feed) =>
  Boolean(lastError) && !(outboundCount && PARTLY.test(lastError));
export const feedName = (f: Pick<Feed, 'remark' | 'url'>) =>
  f.remark.trim() ||
  f.url
    .trim()
    .replace(/^[a-z]+:\/\//i, '')
    .replace(/[/:?#].*$/, '');
/** Whose exit this is: tags carry the prefix of the subscription they came with. */
export const feedOf = (feeds: Feed[], tag: string) =>
  feeds
    .filter((f) => f.tagPrefix && tag.startsWith(f.tagPrefix))
    .sort((a, b) => b.tagPrefix.length - a.tagPrefix.length)
    .at(0);

const EDITABLE = [
  'remark',
  'url',
  'enabled',
  'tagPrefix',
  'userAgent',
  'updateInterval',
  'allowPrivate',
  'allowInsecure',
  'prepend',
] as const;
const bodyOf = (f: Feed) => Object.fromEntries(EDITABLE.map((k) => [k, f[k]]));
const fetchNow = (id: number) =>
  post(`/xray/outbound-subs/${id}/refresh`, undefined, { timeout: 6e4 });

export async function updateFeeds(ids: number[]) {
  try {
    for (const id of ids) await fetchNow(id);
  } finally {
    await refreshFeeds();
  }
}
/** What a subscription has inside, without keeping any of it. */
export const peekFeed = (f: Feed) =>
  post<{ tag?: string; protocol?: string }[] | null>(
    '/xray/outbound-subs/parse',
    {
      url: f.url.trim(),
      userAgent: f.userAgent,
      allowPrivate: f.allowPrivate,
      allowInsecure: f.allowInsecure,
    },
    { timeout: 6e4 },
  );

/** Added but not fetched yet when a later step failed: a second try must not add it again. */
const added = new Map<string, number>();
async function add(f: Feed): Promise<number> {
  const known = f.key && added.get(f.key);
  if (known) {
    await post(`/xray/outbound-subs/${known}`, bodyOf(f));
    return known;
  }
  const { id } = await post<{ id: number }>('/xray/outbound-subs', bodyOf(f));
  if (f.key) added.set(f.key, id);
  return id;
}
export async function addFeed(f: Feed) {
  try {
    await fetchNow(await add(f));
  } finally {
    await refreshFeeds();
  }
}

async function putInOrder(ids: number[]) {
  const now = ((await get<Feed[] | null>('/xray/outbound-subs')) ?? []).map((f) => f.id as number);
  for (let to = 0; to < ids.length; to += 1) {
    for (let at = now.indexOf(ids[to]); at > to; at -= 1) {
      await post(`/xray/outbound-subs/${ids[to]}/move`, { dir: 'up' });
      [now[at - 1], now[at]] = [now[at], now[at - 1]];
    }
  }
}
interface Doc {
  feeds: Feed[];
}
async function save({ feeds }: Doc, { feeds: base }: Doc): Promise<Saved> {
  const bad = each('feeds', feeds, ({ url, updateInterval: every, id }: Feed) => {
    const had = base.find((b) => b.id === id)?.updateInterval;
    return {
      url: !url.trim() && L('请填写地址', 'Address is required'),
      // Without one it is the usual ten minutes.
      updateInterval:
        every !== 0 && every < 60 && every !== had && L(`不能小于 1${NB}分钟`, 'At least 1 minute'),
    };
  });
  if (Object.keys(bad).length) return bad;
  try {
    for (const old of base.filter((b) => !feeds.some((f) => f.id === b.id))) {
      await post(`/xray/outbound-subs/${old.id}/del`);
    }
    const ids: number[] = [];
    const stale: number[] = [];
    for (const f of feeds) {
      const old = base.find((b) => b.id === f.id && f.id !== undefined);
      const id = old ? (f.id as number) : await add(f);
      if (old && !same(bodyOf(f), bodyOf(old))) await post(`/xray/outbound-subs/${id}`, bodyOf(f));
      ids.push(id);
      if (!old || old.url !== f.url || old.userAgent !== f.userAgent) stale.push(id);
    }
    await putInOrder(ids);
    // One that cannot be fetched right now is kept; its line says why.
    for (const id of stale) await fetchNow(id).catch(() => undefined);
  } catch (e) {
    return why(e);
  } finally {
    await refreshFeeds();
  }
  return true;
}
export function useFeedSheet(): Sheet<Doc> | null {
  const { data } = useFeeds();
  const base = useMemo(() => data && { feeds: data }, [data]);
  return useDraft('feeds', base, { name: L('出站订阅', 'Outbound subscriptions'), save });
}
