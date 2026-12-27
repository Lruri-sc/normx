import { useState } from 'react';
import { ToggleButton } from 'react-aria-components';

import type { GeoFile } from '@/generated/types';

import {
  canonicalToken,
  POPULAR,
  tokenFor,
  useGeodataCategories,
  useGeodataEntries,
  useGeodataFiles,
} from '../../data/geo';
import { matcherName } from '../../data/rules';
import { grouped } from '../../ui/format';
import { L, NB } from '../../ui/lang';
import { Act, Acts, Note } from '../../ui/parts';
import { useSettled } from '../../ui/settled';
import { Inset } from '../../ui/unfold';
import { view } from '../../ui/view';

const MANY = 40;
const PAGE = 100;
/** The two that are always there come first, sites ahead of IPs. */
const RANK = ['geoip.dat', 'geosite.dat'];

/** What a list holds, a hundred at a time. */
function Inside({
  file,
  code,
  tags,
  picked,
  flip,
}: {
  file: GeoFile;
  code: string;
  tags: string[];
  picked: (token: string) => boolean;
  flip: (token: string) => void;
}) {
  const [text, setText] = useState('');
  const [size, setSize] = useState(PAGE);
  const find = useSettled(text, 500);
  const { data, isError } = useGeodataEntries(file.name, code, find, 0, size, true);
  const base = tokenFor(file.name, code, file.kind);
  const items = data?.items ?? [];
  return (
    <Inset>
      {tags.length > 0 && (
        <>
          <Note>{L('仅包含以下属性：', 'Only entries with these attributes:')}</Note>
          <div className="chips">
            {tags.map((tag) => (
              <ToggleButton
                key={tag}
                className="chip"
                isSelected={picked(`${base}@${tag}`)}
                onChange={() => flip(`${base}@${tag}`)}
              >
                @{tag}
              </ToggleButton>
            ))}
          </div>
        </>
      )}
      <label className="chip type">
        <input
          type="search"
          value={text}
          placeholder={L('搜索', 'Search')}
          aria-label={L('搜索', 'Search')}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      {isError && (
        <Note bad>{L('加载失败，请稍后重试', 'Loading failed. Try again in a moment.')}</Note>
      )}
      {data && !items.length && <Note>{L('无匹配项', 'No matches')}</Note>}
      {items.length > 0 && (
        <pre className="code list">
          {items
            .map((e) =>
              ['', 'domain', 'cidr'].includes(e.kind) ? e.value : `${e.kind}:${e.value}`,
            )
            .join('\n')}
        </pre>
      )}
      {data && data.total > items.length && (
        <Acts>
          <Act onPress={() => setSize(size + PAGE)}>
            {L(
              `显示更多（共 ${grouped(data.total)}${NB}条）`,
              `Show more (${grouped(data.total)} in total)`,
            )}
          </Act>
        </Acts>
      )}
    </Inset>
  );
}

/** The lists a rule can name, picked by pressing them, right where the rule is written. */
export function Geo({
  site,
  ip,
  put,
}: {
  site?: string[];
  ip?: string[];
  put: (kind: 'site' | 'ip', tokens: string[]) => void;
}) {
  const open = view.use((now) => now.open === 'geo');
  const [name, setName] = useState('geosite.dat');
  const [text, setText] = useState('');
  const [last, setLast] = useState('');
  const [deep, setDeep] = useState(false);
  const files = useGeodataFiles(open);
  const usable = (files.data ?? [])
    .filter((f) => (f.kind === 'ip' ? ip : site) !== undefined && !f.error)
    .sort((a, b) => RANK.indexOf(b.name) - RANK.indexOf(a.name));
  const file = usable.find((f) => f.name === name) ?? usable[0];
  const cats = useGeodataCategories(file?.name, '', open);
  if (!open) return null;
  if (files.isError || (files.data && !usable.length)) {
    return (
      <Note bad>
        {L(
          '服务器上没有 Geo 数据，请在“网络 › Geo 数据”中下载',
          'There is no geo data on the server. Download it under Network › Geo data.',
        )}
      </Note>
    );
  }
  if (!file) return null;
  const all = cats.isPlaceholderData ? [] : (cats.data?.items ?? []);
  const chosen = ((file.kind === 'ip' ? ip : site) ?? []).map((t) => t.trim());
  const token = (code: string) => tokenFor(file.name, code, file.kind);
  const holds = (t: string) => chosen.some((c) => canonicalToken(c) === canonicalToken(t));
  const flip = (t: string) =>
    put(
      file.kind === 'ip' ? 'ip' : 'site',
      holds(t) ? chosen.filter((c) => canonicalToken(c) !== canonicalToken(t)) : [...chosen, t],
    );
  const words = text.trim().toLowerCase();
  const popular = POPULAR[file.kind === 'ip' ? 'ip' : 'site'];
  const found = words
    ? all.filter(
        (c) => c.code.includes(words) || matcherName(token(c.code)).toLowerCase().includes(words),
      )
    : [
        ...all.filter((c) => holds(token(c.code)) && !popular.includes(c.code)),
        ...popular.flatMap((code) => all.filter((c) => c.code === code)),
      ];
  const shown = found.length ? found : words ? [] : all;
  const more = (words ? found.length : all.length) - Math.min(shown.length, MANY);
  const at = all.find((c) => c.code === last);
  return (
    <div className="fresh geo">
      {usable.length > 1 && (
        <div className="chips" role="group" aria-label={L('数据类型', 'Data')}>
          {usable.map((f) => (
            <ToggleButton
              key={f.name}
              className="chip"
              isSelected={f === file}
              onChange={() => {
                setName(f.name);
                setLast('');
                setDeep(false);
              }}
            >
              {f.name === 'geosite.dat'
                ? L('域名', 'Domains')
                : f.name === 'geoip.dat'
                  ? 'IP'
                  : f.name}
            </ToggleButton>
          ))}
        </div>
      )}
      <div className="chips" role="group" aria-label={L('分类', 'Categories')}>
        <label className="chip type">
          <input
            type="search"
            value={text}
            placeholder={L('搜索分类', 'Search categories')}
            aria-label={L('搜索分类', 'Search categories')}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        {shown.slice(0, MANY).map((c) => {
          const said = matcherName(token(c.code));
          return (
            <ToggleButton
              key={c.code}
              className="chip"
              isSelected={holds(token(c.code))}
              onChange={() => {
                flip(token(c.code));
                setLast(c.code);
              }}
            >
              {c.code.includes(said.toLowerCase()) ? c.code : `${said} · ${c.code}`}
            </ToggleButton>
          );
        })}
      </div>
      {words && !shown.length && !cats.isPending && (
        <Note>{L('无匹配的分类', 'No matching categories')}</Note>
      )}
      {more > 0 && (
        <Note>
          {L(
            `另有 ${grouped(more)}${NB}个分类，请输入关键字搜索`,
            `${grouped(more)} more. Type to search.`,
          )}
        </Note>
      )}
      {at && (
        <Acts>
          <Act onPress={() => setDeep(!deep)}>
            {deep
              ? L('收起', 'Hide')
              : L(
                  `查看 ${at.code} 的 ${grouped(at.entries)}${NB}条`,
                  `View the ${grouped(at.entries)} entries in ${at.code}`,
                )}
          </Act>
        </Acts>
      )}
      {at && deep && (
        <Inside
          key={`${file.name}:${at.code}`}
          file={file}
          code={at.code}
          tags={at.attributes ?? []}
          picked={holds}
          flip={flip}
        />
      )}
    </div>
  );
}
