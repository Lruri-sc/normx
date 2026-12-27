import type { GeoFile } from '@/generated/types';

import { act } from '../../api';
import { useCore, useCoreSheet } from '../../data/core';
import type { CoreDoc } from '../../data/core';
import { fetchingOf, fileIn, standardSources, updateGeo, useGeodataFiles } from '../../data/geo';
import type { Fetching, Source } from '../../data/geo';
import { exitName, netOf, protocolOf, useOutside } from '../../data/exits';
import { Form, OWN, Several } from '../../ui/form';
import type { Option, Rows } from '../../ui/form';
import { ago, amount, clock, grouped } from '../../ui/format';
import { join, L, NB, pre, sentence, T } from '../../ui/lang';
import type { Pair } from '../../ui/lang';
import { Act, Acts, Btn, Does, Lede, Note, Spec } from '../../ui/parts';
import type { Json } from '../../ui/path';
import { through } from '../../ui/sheet';
import type { Lenses, Sheet } from '../../ui/sheet';
import { Detail } from '../../ui/shell';
import { view } from '../../ui/view';

const NAMES: Record<string, Pair> = {
  'geosite.dat': ['域名', 'Domains'],
  'geoip.dat': ['IP', 'IP addresses'],
  'geosite_IR.dat': ['伊朗域名', 'Domains in Iran'],
  'geoip_IR.dat': ['伊朗 IP', 'IPs in Iran'],
  'geosite_RU.dat': ['俄罗斯域名', 'Domains in Russia'],
  'geoip_RU.dat': ['俄罗斯 IP', 'IPs in Russia'],
};
const ORDER = Object.keys(NAMES);
const rank = (name: string) => (ORDER.includes(name) ? ORDER.indexOf(name) : ORDER.length);
const nameOf = (file: string) => (NAMES[file] ? T(NAMES[file]) : file);
/** The two every rule set starts from. */
const USUAL = ORDER.slice(0, 2);

/** How often the data files are fetched anew. */
export const OFTEN: Option[] = [
  ['', ['关闭', 'Off']],
  ['0 4 * * *', ['每天 04:00', 'Daily at 04:00']],
  ['0 4 * * 1', ['每周一 04:00', 'Mondays at 04:00']],
  ['0 4 1 * *', ['每月 1 日 04:00', 'Monthly on the 1st at 04:00']],
  [OWN, ['自定义，如 0 4 * * 3', 'Custom, such as 0 4 * * 3']],
];
const SOURCE: Rows = [
  ['url', 'text', ['下载地址', 'Download URL'], '', null, ['https://', 'https://']],
  [
    'file',
    'text',
    ['保存为', 'Save as'],
    '',
    ['在规则中以 ext:文件名:分类 引用', 'Refer to it in rules as ext:file:category'],
    ['geosite_custom.dat', 'geosite_custom.dat'],
  ],
];

const put = (doc: CoreDoc, next: Fetching | undefined): CoreDoc => {
  const { geodata: _was, ...xray } = doc.xray as Json;
  return { ...doc, xray: (next ? { ...xray, geodata: next } : xray) as CoreDoc['xray'] };
};
const isStandard = (all: Source[]) =>
  all.every((s) => standardSources().some((o) => o.file === s.file && o.url === s.url));
/** Turning it on is all it takes: where to download from is filled in by itself. */
const lenses = (here: GeoFile[]): Lenses => ({
  'xray.geodata.cron': {
    get: (doc: CoreDoc) => fetchingOf(doc.xray).cron ?? '',
    set: (doc: CoreDoc, cron: unknown) => {
      const { cron: _was, ...now } = fetchingOf(doc.xray);
      if (cron) {
        const assets = now.assets?.length ? now.assets : standardFor(here.map((f) => f.name));
        return put(doc, { cron: String(cron), ...now, assets });
      }
      const nothing = !now.outbound && isStandard(now.assets ?? []);
      return put(doc, nothing ? undefined : now);
    },
  },
});
const standardFor = (names: string[]) =>
  standardSources()
    .filter((s) => USUAL.includes(s.file) || names.includes(s.file))
    .sort((a, b) => rank(a.file) - rank(b.file));
/** Whose it is says more than the whole address, which is one press away. */
const shortly = (url: string) =>
  url.replace(/^https:\/\//i, '').replace(/\/(releases|raw|blob)\/.*$/, '');

const when = (at: number) =>
  new Date().getTime() - at < 864e5
    ? L(`更新于今天${NB}${clock(at)}`, `updated today at ${clock(at)}`)
    : L(`更新于${pre(ago(at))}${ago(at)}`, `updated ${ago(at)}`);

function Files({ files, busy }: { files: GeoFile[]; busy: string }) {
  const more = view.use((now) => now.open === 'more');
  const standard = standardSources().map((s) => s.file);
  const others = standard
    .filter((name) => !files.some((f) => f.name === name))
    .sort((a, b) => rank(a) - rank(b));
  const update = (name: string, done: string) => act(`geo/${name}`, () => updateGeo([name]), done);
  return (
    <Spec title={L('本地文件', 'Local files')}>
      {files.map((f) => (
        <Does
          key={f.name}
          name={nameOf(f.name)}
          note={
            f.error ? (
              <span className="bad">
                {L(`${f.name} 无法读取：${f.error}`, `${f.name} can’t be read: ${f.error}`)}
              </span>
            ) : (
              join(
                f.name,
                L(`${grouped(f.categories)}${NB}个分类`, `${grouped(f.categories)} categories`),
                amount(f.size),
                when(f.modifiedAt),
              )
            )
          }
        >
          {standard.includes(f.name) && (
            <Act
              off={Boolean(busy)}
              onPress={() => void update(f.name, L(`已更新 ${f.name}`, `Updated ${f.name}`))}
            >
              {busy === `geo/${f.name}` ? L('更新中…', 'Updating…') : L('更新', 'Update')}
            </Act>
          )}
        </Does>
      ))}
      {others.length > 0 && (
        <Act opens="more">
          {more
            ? L('收起', 'Hide')
            : L(`更多可用文件（${others.length}）`, `More files (${others.length})`)}
        </Act>
      )}
      {more &&
        others.map((name) => (
          <Does key={name} name={nameOf(name)} note={name}>
            <Act
              off={Boolean(busy)}
              onPress={() => void update(name, L(`已下载 ${name}`, `Downloaded ${name}`))}
            >
              {busy === `geo/${name}` ? L('下载中…', 'Downloading…') : L('下载', 'Download')}
            </Act>
          </Does>
        ))}
    </Spec>
  );
}

/** The lists rules recognize sites and countries by: what is here, and what keeps it fresh. */
export function SourcesPage() {
  const core = useCoreSheet();
  const outside = useOutside();
  const { data: saved, isError } = useCore();
  const { data = [], isError: lost } = useGeodataFiles(true);
  const busy = view.use((now) => (now.busy.startsWith('geo') ? now.busy : ''));
  if (!core || !saved) {
    return isError ? (
      <Detail
        up="/network"
        title={L('加载失败', 'Loading failed')}
        body={<Lede>{L('请稍后重试', 'Try again in a moment')}</Lede>}
      />
    ) : (
      <main aria-busy="true" />
    );
  }
  const files = [...data].sort((a, b) => rank(a.name) - rank(b.name));
  const own = through(core, lenses(files)) as unknown as Sheet;
  const { cron = '', assets = [] } = fetchingOf(core.now.xray);
  const { cron: runs = '' } = fetchingOf(saved.xraySetting);
  const word = OFTEN.find(([value]) => value === runs)?.[1];
  const newest = Math.max(0, ...files.map((f) => f.modifiedAt));
  const standard = standardSources().map((s) => s.file);
  const updatable = files.filter((f) => standard.includes(f.name)).map((f) => f.name);
  const net = netOf(core.now.xray, outside);
  const ways = net.exits
    .filter(
      (x) => x.tag && !['group', 'back'].includes(x.from) && protocolOf(x.raw) !== 'blackhole',
    )
    .map((x): Option => [x.tag, [exitName(x), exitName(x)]]);
  const wanted = standardFor(files.map((f) => f.name));
  const strayed = wanted.some((s) => !assets.some((a) => a.file === s.file && a.url === s.url));
  const restore = () =>
    core.put('xray.geodata.assets', [
      ...wanted,
      ...assets.filter((a) => a.file && !standard.includes(a.file)),
    ]);
  return (
    <Detail
      up="/network"
      title={L('Geo 数据', 'Geo data')}
      body={
        <Lede>
          {sentence(
            join(
              newest > 0 && when(newest),
              runs
                ? L(
                    `自动更新：${word ? word[0] : runs}`,
                    `automatic updates: ${word ? word[1].toLowerCase() : runs}`,
                  )
                : L('未开启自动更新', 'automatic updates are off'),
            ),
          )}
        </Lede>
      }
      acts={
        <>
          <Btn
            main
            off={Boolean(busy) || !updatable.length}
            onPress={() =>
              void act('geo', () => updateGeo(updatable), L('已更新到最新版本', 'Up to date'))
            }
          >
            {busy === 'geo' ? L('更新中…', 'Updating…') : L('立即更新', 'Update now')}
          </Btn>
          <span className="dim">
            {L(
              '更新后将重启 Xray，连接会短暂中断',
              'Xray restarts afterwards. Connections drop briefly.',
            )}
          </span>
        </>
      }
    >
      {lost ? (
        <Note bad>{L('文件读取失败', 'Couldn’t read the files')}</Note>
      ) : (
        <Files files={files} busy={busy} />
      )}
      <Spec title={L('自动更新', 'Automatic updates')}>
        <Form
          sheet={own}
          rows={[
            [
              'xray.geodata.cron',
              'pick',
              ['更新频率', 'Frequency'],
              '',
              cron
                ? ['由 Xray 自动更新，无需重启', 'Xray updates the files itself, without a restart']
                : null,
              OFTEN,
            ],
            [
              'xray.geodata.outbound',
              'pick',
              ['下载使用的出站', 'Download through'],
              '',
              null,
              [['', ['按路由规则', 'By routing rules']], ...ways],
              ['xray.geodata.cron', (v: unknown) => Boolean(v)],
            ],
          ]}
        />
      </Spec>
      {(Boolean(cron) || assets.length > 0) && (
        <Spec title={L('下载来源', 'Download sources')}>
          <Several<Source>
            sheet={core as unknown as Sheet}
            at="xray.geodata.assets"
            rows={() => SOURCE}
            name={(s) => (s.file ? nameOf(s.file) : '')}
            note={(s) => shortly(s.url)}
            make={() => ({ url: '', file: '' })}
            add={L('添加文件', 'Add file')}
            dress={(item) => ({
              ...item,
              // The name usually is in the address, so it only has to be written when it isn’t.
              put(key, value) {
                const name = key === 'url' ? fileIn(String(value)) : '';
                if (name && !item.get('file')) item.putAll(key, { url: value, file: name });
                else item.put(key, value);
              },
            })}
            empty={
              <Note>
                {L(
                  '未设置下载地址，将仅重新加载本地文件',
                  'Without a download URL, only the local files are reloaded',
                )}
              </Note>
            }
          />
          {strayed && (
            <Acts>
              <Act onPress={restore}>{L('恢复默认来源', 'Restore default sources')}</Act>
            </Acts>
          )}
        </Spec>
      )}
    </Detail>
  );
}
