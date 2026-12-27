import { useQuery } from '@tanstack/react-query';

import { keys } from '@/api/queryKeys';
import type { GeodataTokenIssue, GeoFile } from '@/generated/types';
import { queryClient } from '@/queryClient';

import { get, post } from '../api';
import { L } from '../ui/lang';
import { same } from '../ui/path';
import { useSettled } from '../ui/settled';
import type { Problems } from '../ui/sheet';
import type { Template } from './core';

export { useGeodataCategories, useGeodataEntries, useGeodataFiles } from '@/api/queries/useGeodata';
export { canonicalToken, tokenFor } from '@/lib/xray/geoTokens';

/** Shown before anything is looked for, as long as the file really has them. */
export const POPULAR = {
  site: 'google youtube openai anthropic github telegram twitter facebook instagram tiktok netflix disney spotify apple microsoft steam bilibili cn geolocation-!cn category-ads-all category-games category-ai-!cn'.split(
    ' ',
  ),
  ip: 'private cn us jp sg hk tw kr de gb telegram google cloudflare netflix'.split(' '),
};

const TROUBLE: Record<string, (all: string) => string> = {
  fileMissing: (all) => L(`文件不存在：${all}`, `File not found: ${all}`),
  categoryMissing: (all) => L(`数据中不存在 ${all}`, `${all} isn’t in the data`),
  attributeMissing: (all) =>
    L(`${all} 不包含该属性，无法匹配`, `${all} has no such attribute and matches nothing`),
  syntax: (all) => L(`Xray 无法识别 ${all}`, `Xray doesn’t recognize ${all}`),
  wrongKind: (all) => L(`${all} 不能用于此字段`, `${all} can’t be used in this field`),
};
/** The core refuses to start over a list that is not in its files, so that is said right here. */
export function useGeoTrouble(tokens: string[], kind: 'domain' | 'ip'): string {
  const asked = useSettled(tokens.filter((t) => /^(geosite|geoip|ext)/i.test(t)).join(','), 500);
  const { data = [] } = useQuery({
    queryKey: ['xray', 'geodata', 'check', kind, asked],
    queryFn: async () =>
      (await post<GeodataTokenIssue[] | null>('/xray/geodata/validate', {
        tokens: asked,
        kind,
      })) ?? [],
    enabled: Boolean(asked),
    staleTime: 6e4,
    retry: false,
  });
  if (!asked) return '';
  const reasons = [...new Set(data.map((d) => d.reason))];
  return reasons
    .map((reason) => {
      const all = data.filter((d) => d.reason === reason).map((d) => d.token);
      return (TROUBLE[reason] ?? TROUBLE.categoryMissing)(all.join(', '));
    })
    .join(L('；', '; '));
}

/** One file Xray keeps up to date, and where it gets it. */
export interface Source {
  url: string;
  file: string;
}
/** What the core config says about keeping them up to date. */
export interface Fetching {
  cron?: string;
  outbound?: string;
  assets?: Source[];
}
export const fetchingOf = (xray: Template) =>
  ((xray as { geodata?: Fetching }).geodata ?? {}) as Fetching;
/** The files the panel can download by itself. */
export const standardSources = () =>
  queryClient.getQueryData<{ geodataSources?: Source[] }>(keys.xray.config())?.geodataSources ?? [];

const FILE = /^[\w.-]+\.dat$/i;
export const isGeoFile = (name: string) => FILE.test(name);
export function fileIn(url: string): string {
  const name = /([^/?#]+?)(\.gz)?(?:[?#].*)?$/i.exec(url.trim())?.[1] ?? '';
  return isGeoFile(name) ? name : '';
}
/** Xray won’t start over a file it is to keep up to date and can’t find. */
export async function absentFiles(next: Template, base: Template): Promise<Problems> {
  const { cron, assets = [] } = fetchingOf(next);
  if (!cron || !assets.length || same(fetchingOf(next), fetchingOf(base))) return {};
  const here = (await get<GeoFile[] | null>('/xray/geodata/files')) ?? [];
  const known = [...here.map((f) => f.name), ...standardSources().map((s) => s.file)];
  return Object.fromEntries(
    assets.flatMap(({ file }, i) =>
      !file || known.includes(file)
        ? []
        : [
            [
              `xray.geodata.assets.${i}.file`,
              L(
                '服务器上没有该文件，请先将文件放入面板的 bin 目录',
                'The file isn’t on the server. Put it in the panel’s bin folder first.',
              ),
            ],
          ],
    ),
  );
}

/** One after another: files from one release are saved together, and each restarts the core. */
export async function updateGeo(names: string[]) {
  try {
    for (const name of names) {
      // oxlint-disable-next-line no-await-in-loop
      await post(`/server/updateGeofile/${encodeURIComponent(name)}`, undefined, { timeout: 6e5 });
    }
  } finally {
    await queryClient.invalidateQueries({ queryKey: keys.xray.geodata.root() });
  }
}
