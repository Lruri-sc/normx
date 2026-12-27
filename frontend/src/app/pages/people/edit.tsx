import { useNavigate } from 'react-router';

import { act } from '../../api';
import { beyond, only, whole } from '../../data/checks';
import {
  adTagTrouble,
  changeAll,
  doorName,
  linkTroubles,
  newLink,
  useChosen,
  useDoors,
} from '../../data/people';
import type { OutsideLink } from '../../data/people';
import { GB } from '../../ui/format';
import { Form } from '../../ui/form';
import type { Option, Rows } from '../../ui/form';
import { L, list, NB, same2, stop } from '../../ui/lang';
import type { Pair } from '../../ui/lang';
import { Btn, Lede, Spec } from '../../ui/parts';
import { useBlank } from '../../ui/sheet';
import type { Problems } from '../../ui/sheet';
import { Detail } from '../../ui/shell';
import { marked, tell } from '../../ui/view';
import { stopPicking } from './seen';
import { FLOWS } from './secrets';

interface Doc {
  days?: number;
  gb?: number;
  zero: boolean;
  join: number[];
  leave: number[];
  limitHwid?: number;
  flow: string;
  adTag: string;
  links: string;
}
/** For many at once, an empty flow leaves everyone’s as it is, so taking it away needs a word. */
const DROPPABLE = FLOWS.map(([value, name]): Option => [value || 'none', name]);
const NOTHING: Doc = { zero: false, join: [], leave: [], flow: '', adTag: '', links: '' };
const SAME: Pair = ['不修改', 'No change'];
const MANY = 8;

/** Empty lines are only there for the eye; the number of a line still counts them. */
async function readLinks(text: string): Promise<{ links: OutsideLink[]; wrong: string }> {
  const lines = text.split('\n').map(newLink);
  const bad = await linkTroubles(lines, 'at');
  const [first] = Object.keys(bad)
    .map((key) => Number(key.split('.')[1]))
    .sort((a, b) => a - b);
  return {
    links: lines.filter((l) => l.value.trim()),
    wrong:
      first === undefined
        ? ''
        : `${L(`第 ${first + 1}${NB}行：`, `Line ${first + 1}: `)}${bad[`at.${first}.value`]}`,
  };
}

/** One form for several people: whatever stays empty stays as it is for each of them. */
export function EditPeople() {
  const navigate = useNavigate();
  const people = useChosen();
  const { doors } = useDoors();
  const { sheet, setProblems } = useBlank<Doc>(NOTHING);
  const n = people.length;
  const names = people.slice(0, MANY).map((p) => p.email);
  const who =
    n > MANY
      ? L(`${names.join('、')} 等 ${n}${NB}个用户`, `${names.join(', ')} and ${n - MANY} more`)
      : list(names);
  const ways: Option[] = doors.map((d) => [d.id, same2(doorName(d))]);
  const doc = sheet.now;
  const blank =
    !doc.days &&
    !doc.gb &&
    !doc.zero &&
    !doc.join.length &&
    !doc.leave.length &&
    doc.limitHwid === undefined &&
    !doc.flow &&
    !doc.adTag.trim() &&
    !doc.links.trim();

  const save = async () => {
    const adTag = doc.adTag.trim();
    const { links, wrong } = await readLinks(doc.links);
    const tag = adTag === 'none' ? '' : adTagTrouble(adTag);
    const bad: Problems = {
      ...only({ adTag: tag, links: wrong }),
      ...beyond(doc, { limitHwid: whole(0) }),
    };
    setProblems(bad);
    const missing = Object.keys(bad).length;
    if (missing) {
      tell(marked(missing));
      return;
    }
    const done = await act('edit', () =>
      changeAll(people, {
        addDays: Math.round(doc.days ?? 0),
        addBytes: Math.round((doc.gb ?? 0) * GB),
        flow: doc.flow,
        limitHwid: doc.limitHwid,
        adTag,
        zero: doc.zero,
        join: doc.join,
        leave: doc.leave,
        links,
      }),
    );
    if (!done.ok) return;
    const left = done.result;
    if (left.length) {
      tell(
        `${L('其余用户已更新，以下用户更新失败：', 'The rest were updated. These failed: ')}${left.join(L('；', '; '))}${stop()}`,
        L('关闭', 'Dismiss'),
        () => {},
      );
    } else tell(L(`已更新 ${n}${NB}个用户`, `Updated ${n} ${n === 1 ? 'user' : 'users'}`));
    stopPicking();
    void navigate('/users', { state: { back: true } });
  };

  const groups: [string, Rows][] = [
    [
      L('到期时间与流量', 'Expiry and data'),
      [
        [
          'days',
          'num.day',
          ['延长有效期', 'Extend expiry by'],
          undefined,
          [
            '负数表示缩短，永久有效的用户不受影响',
            'A negative number shortens it. Users with no expiry aren’t affected.',
          ],
          SAME,
        ],
        [
          'gb',
          'num.gb',
          ['增加流量上限', 'Raise data limit by'],
          undefined,
          [
            '负数表示减少，不限流量的用户不受影响',
            'A negative number lowers it. Users with unlimited data aren’t affected.',
          ],
          SAME,
        ],
        ['zero', 'sw', ['重置流量', 'Reset traffic'], false],
      ],
    ],
    [
      L('入站', 'Inbounds'),
      [
        ['join', 'many', ['添加', 'Add'], [], null, ways, null, SAME],
        ['leave', 'many', ['移除', 'Remove'], [], null, ways, null, SAME],
      ],
    ],
    [
      L('限制', 'Limits'),
      [
        [
          'limitHwid',
          'num.set',
          ['设备数量上限', 'Device limit'],
          undefined,
          ['0 表示不限', '0 means no limit'],
          SAME,
        ],
        ['flow', 'pick', ['Flow', 'Flow'], '', null, [['', SAME], ...DROPPABLE]],
        [
          'adTag',
          'text',
          ['推广标签（Ad Tag）', 'Ad tag'],
          '',
          ['仅对 MTProto 有效，填写 none 可清除', 'MTProto only. Enter none to clear it.'],
          SAME,
        ],
      ],
    ],
    [
      L('外部链接', 'External links'),
      [
        [
          'links',
          'long',
          ['链接或订阅', 'Links or subscriptions'],
          '',
          ['每行一条，重复的将跳过', 'One per line. Duplicates are skipped.'],
          ['https://', 'https://'],
        ],
      ],
    ],
  ];
  return (
    <Detail
      up="/users"
      title={L('批量编辑', 'Bulk edit')}
      body={
        <Lede>{L(`${who}，留空的项不会修改`, `${who}. Fields left empty stay unchanged.`)}</Lede>
      }
      acts={
        <Btn main off={!n || blank} onPress={() => void save()}>
          {L(`应用到 ${n}${NB}个用户`, `Apply to ${n} ${n === 1 ? 'user' : 'users'}`)}
        </Btn>
      }
    >
      {groups.map(([title, rows]) => (
        <Spec key={title} title={title}>
          <Form sheet={sheet} rows={rows} />
        </Spec>
      ))}
    </Detail>
  );
}
