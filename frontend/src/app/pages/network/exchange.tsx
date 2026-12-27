import { useRef, useState } from 'react';

import { FileManager } from '@/utils';

import { act, get } from '../../api';
import { usePress } from '../../data/core';
import type { CoreDoc } from '../../data/core';
import { allLinks, importEntry } from '../../data/entry/act';
import { addExits, exitsFrom, recognise } from '../../data/exchange';
import { isLoopback, outboundsIn } from '../../data/exits';
import { jsonTrouble } from '../../data/json';
import { usePeople, useSubscribing } from '../../data/people';
import { addRules, ownRules } from '../../data/rules';
import { Slot, useSpot } from '../../ui/choose';
import type { Choice } from '../../ui/choose';
import { isoDay } from '../../ui/format';
import { count, L, list, NB, zh } from '../../ui/lang';
import { Act, Acts, Note } from '../../ui/parts';
import { Unfold } from '../../ui/unfold';
import { tell, view } from '../../ui/view';

const save = (what: string, content: unknown) =>
  FileManager.downloadTextFile(
    typeof content === 'string' ? content : JSON.stringify(content, null, 2),
    `${what}-${isoDay(Date.now())}.${typeof content === 'string' ? 'txt' : 'json'}`,
  );
const howMany = {
  entries: (n: number) => L(`${n}${NB}个入站`, count(n, 'inbound')),
  rules: (n: number) => L(`${n}${NB}条规则`, count(n, 'rule')),
  exits: (n: number) => L(`${n}${NB}个出站`, count(n, 'outbound')),
};

export const Export = ({ doc }: { doc: CoreDoc }) => {
  const { data: people = [] } = usePeople();
  const { link } = useSubscribing();
  const written = (text: string) => L(`已导出 ${text}`, `Exported ${text}`);
  const entries = () =>
    act(
      'export',
      async () => {
        const all = (await get<unknown[] | null>('/inbounds/list')) ?? [];
        if (!all.length) throw new Error(L('暂无入站', 'No inbounds'));
        save('entrances', all);
        return all.length;
      },
      (n) => written(howMany.entries(n)),
    );
  const rules = () => {
    const all = ownRules(doc.xray).map((r) => r.rule);
    save('rules', { rules: all });
    tell(written(howMany.rules(all.length)));
  };
  const exits = () => {
    const all = outboundsIn(doc.xray).filter((o) => !isLoopback(String(o.tag ?? '')));
    save('exits', { outbounds: all });
    tell(written(howMany.exits(all.length)));
  };
  const links = (what: string, find: () => Promise<string[]>) =>
    act(
      'export',
      async () => {
        const all = [...new Set((await find()).filter(Boolean))];
        if (!all.length) throw new Error(L('没有可导出的链接', 'No links to export'));
        save(what, all.join('\n'));
        return all.length;
      },
      (n) => written(L(`${n}${NB}条链接`, count(n, 'link'))),
    );
  const choices: Choice[] = [
    { label: L('入站', 'Inbounds'), run: () => void entries() },
    { label: L('规则', 'Rules'), run: rules },
    { label: L('出站', 'Outbounds'), run: exits },
    { label: L('全部分享链接', 'All share links'), run: () => void links('links', allLinks) },
    {
      label: L('全部订阅链接', 'All subscription links'),
      run: () => void links('subscriptions', async () => people.map((p) => link(p.subId))),
    },
  ];
  return <Slot of="export" label={L('导出', 'Export')} choices={choices} />;
};

/** One box for everything: what it is shows as soon as it is in there. */
export function Import() {
  const open = view.use((now) => now.open === 'import');
  useSpot('import');
  return open ? <Paste /> : null;
}
function Paste() {
  const [text, setText] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const press = usePress();
  const found = recognise(text);
  const { entries, rules, exits, links } = found;
  const outs = exits.length + links.length;
  const all = [
    entries.length > 0 && howMany.entries(entries.length),
    rules.length > 0 && howMany.rules(rules.length),
    outs > 0 && howMany.exits(outs),
  ].filter((x): x is string => Boolean(x));
  const done = (ok: boolean) => {
    if (ok) view.set({ open: '' });
  };
  const bring = async () => {
    if (entries.length) {
      const { ok } = await act(
        'import',
        async () => {
          for (const e of entries) await importEntry(JSON.stringify({ enable: true, ...e }));
        },
        L(
          `已导入 ${howMany.entries(entries.length)}`,
          `Imported ${howMany.entries(entries.length)}`,
        ),
      );
      if (!ok) return;
    }
    if (!rules.length && !outs) return done(true);
    const read = links.length ? await act('import', () => exitsFrom(links)) : null;
    if (read && !read.ok) return;
    const more = [...exits, ...(read?.ok ? read.result : [])];
    done(
      await press(
        'import',
        (doc) => {
          if (more.length) addExits(doc, more, rules);
          else addRules(doc, rules);
        },
        L(`已导入 ${list(all)}`, `Imported ${list(all)}`),
      ),
    );
  };
  return (
    <Unfold>
      <textarea
        className="in code"
        rows={6}
        value={text}
        spellCheck={false}
        autoCapitalize="none"
        // eslint-disable-next-line jsx-a11y/no-autofocus
        autoFocus
        aria-label={L('导入内容', 'Content to import')}
        placeholder={L(
          '粘贴入站、规则或出站的 JSON，也支持完整配置。分享链接将导入为出站。',
          'Paste inbounds, rules or outbounds as JSON, or a full configuration. Share links are imported as outbounds.',
        )}
        onChange={(e) => setText(e.target.value)}
      />
      {text.trim() && (
        <Note bad={!all.length}>
          {all.length
            ? zh()
              ? `识别到 ${all.join('、')}`
              : `Found ${list(all)}`
            : (/^\s*[{[]/.test(text) && jsonTrouble(text)) ||
              L('无法识别该内容', 'Content not recognized')}
        </Note>
      )}
      <Acts>
        {all.length > 0 && <Act onPress={() => void bring()}>{L('全部导入', 'Import all')}</Act>}
        <Act onPress={() => file.current?.click()}>{L('选择文件', 'Choose file')}</Act>
      </Acts>
      <input
        ref={file}
        type="file"
        accept="application/json,.json,.txt,.conf"
        hidden
        onChange={(e) => {
          const [picked] = e.target.files ?? [];
          e.target.value = '';
          if (picked) void picked.text().then(setText);
        }}
      />
    </Unfold>
  );
}
