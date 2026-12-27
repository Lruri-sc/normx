import { useState } from 'react';
import { useNavigate } from 'react-router';

import { act } from '../../api';
import {
  addPeople,
  nameTrouble,
  personPath,
  troubles,
  useDoors,
  usePeople,
  useSubscribing,
} from '../../data/people';
import type { Door, Person, PersonDoc } from '../../data/people';
import { Form } from '../../ui/form';
import type { Row } from '../../ui/form';
import { L, NB } from '../../ui/lang';
import type { Pair } from '../../ui/lang';
import { marked } from '../../ui/view';
import { Btn, Spec } from '../../ui/parts';
import { useBlank } from '../../ui/sheet';
import { Detail } from '../../ui/shell';
import { PROFILE } from '../person';
import { DEVICES, useAddressRow } from './gear';
import { OutsideLinks } from './links';
import { Renewal } from './renewal';
import { FLOWS, takesFlow } from './secrets';
import { Terms, useTerms } from './terms';

const AUTO: Pair = ['自动生成', 'Auto-generated'];
const KEYS: Row[] = [
  ['client.uuid', 'text', ['UUID', 'UUID'], '', null, AUTO],
  ['client.subId', 'text', ['订阅 ID', 'Subscription ID'], '', null, AUTO],
];
const FLOW: Row = ['client.flow', 'pick', ['Flow', 'Flow'], '', null, FLOWS];

const namesIn = (text: string) => [
  ...new Set(
    text
      .split(/[,，、;；\n]+/)
      .map((n) => n.trim())
      .filter(Boolean),
  ),
];
const fresh = (doors: Door[]): PersonDoc => {
  const open = doors.filter((d) => d.enable !== false);
  return {
    client: { email: '', flow: takesFlow(open) ? 'xtls-rprx-vision' : '' },
    via: open.map((d) => d.id),
    links: [],
    addresses: {},
  };
};

function Blank({ doors, people }: { doors: Door[]; people: Person[] }) {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const { sheet, setProblems } = useBlank<PersonDoc>(() => fresh(doors));
  const terms = useTerms(sheet);
  const address = useAddressRow();
  const { on } = useSubscribing();
  const names = namesIn(text);
  const mine = doors.filter((d) => sheet.now.via.includes(d.id));
  const known = new Set(people.map((p) => p.email.toLowerCase()));
  const taken = names.find((n) => known.has(n.toLowerCase()));
  const wrong = taken
    ? L(`“${taken}”已存在`, `“${taken}” already exists`)
    : names.map(nameTrouble).find(Boolean);
  const one = names.length < 2;
  const ready = names.length > 0 && !wrong && mine.length > 0;
  // The panel takes such an ID for one person only.
  const { uuid, subId, ...shared } = sheet.now.client;
  const create = async () => {
    if (!ready) return;
    const made = await act('add', async () => {
      const client = one ? { ...shared, uuid, subId } : shared;
      const bad = await troubles(sheet.now);
      if (Object.keys(bad).length) {
        setProblems(bad);
        throw new Error(marked(Object.keys(bad).length));
      }
      return addPeople(names, { ...sheet.now, client });
    });
    if (!made.ok) return;
    const from = '/users';
    if (made.result.length === 1) {
      void navigate(personPath(made.result[0]), { state: { from, born: true } });
    } else {
      void navigate(`/users/added?ids=${made.result.map((p) => p.id).join(',')}`, {
        state: { from },
      });
    }
  };
  return (
    <Detail
      up="/users"
      tab={L('添加用户', 'Add user')}
      title={
        <>
          <label className="sr" htmlFor="names">
            {L('名称', 'Name')}
          </label>
          <input
            className="bigname"
            id="names"
            data-first
            autoFocus
            value={text}
            placeholder={L('名称', 'Name')}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-invalid={Boolean(wrong) || undefined}
            aria-describedby="names-hint"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) void create();
            }}
          />
        </>
      }
      body={<Terms terms={terms} />}
      acts={
        <>
          <Btn main off={!ready} onPress={() => void create()}>
            {one
              ? L('添加', 'Add')
              : L(`添加 ${names.length}${NB}个用户`, `Add ${names.length} users`)}
          </Btn>
          <span
            id="names-hint"
            className={wrong ? 'warn' : 'dim'}
            role={wrong ? 'alert' : undefined}
          >
            {wrong || L('多个名称用逗号分隔', 'Separate multiple names with commas')}
          </span>
        </>
      }
    >
      <Spec title={L('设备', 'Devices')}>
        <Form sheet={sheet} rows={[on && DEVICES, address]} />
      </Spec>
      <Spec title={L('续期与流量重置', 'Renewal and traffic reset')}>
        <Renewal sheet={sheet} />
      </Spec>
      <Spec title={L('基本信息', 'Details')}>
        <Form sheet={sheet} rows={[...PROFILE, ...(one ? KEYS : []), takesFlow(mine) && FLOW]} />
      </Spec>
      <Spec title={L('外部链接', 'External links')}>
        <OutsideLinks sheet={sheet} />
      </Spec>
    </Detail>
  );
}

export function AddPeople() {
  const { doors, isPending } = useDoors();
  const people = usePeople();
  if (isPending || people.isPending) return <main aria-busy="true" />;
  return <Blank doors={doors} people={people.data ?? []} />;
}
