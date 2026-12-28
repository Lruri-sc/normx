import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { Button } from 'react-aria-components';
import { useLocation, useNavigate, useParams } from 'react-router';

import { act } from '../api';
import { isDown, nodeName, useNodes } from '../data/nodes';
import {
  duplicate,
  isNew,
  personPath,
  removePeople,
  setEnabled,
  usedOf,
  useDoors,
  useLinks,
  usePeople,
  usePerson,
  usePersonSheet,
  useStates,
  useSubscribing,
  zeroUsage,
} from '../data/people';
import type { Person, PersonDoc, Seen } from '../data/people';
import { Slot } from '../ui/choose';
import { Direct } from '../ui/code-row';
import { copyLink, handOver } from '../ui/copy';
import { ago, amount, speed } from '../ui/format';
import { Form } from '../ui/form';
import type { Rows } from '../ui/form';
import { L, list, NB, post, pre } from '../ui/lang';
import { Act, Acts, breakable, Btn, Lede, Note, Spec } from '../ui/parts';
import { Qr, qrPng } from '../ui/qr';
import { forget, still } from '../ui/sheet';
import type { Sheet } from '../ui/sheet';
import { Detail } from '../ui/shell';
import { Addresses, Devices, Tunnels } from './people/gear';
import { Links } from './people/links';
import { Renewal } from './people/renewal';
import { Secrets } from './people/secrets';
import { Terms, useTerms } from './people/terms';
import { History, Usage } from './people/usage';
import { giveData, giveTime, MORE_DAYS, MORE_GB } from './users';

export const PROFILE: Rows = [
  ['client.comment', 'text', ['备注', 'Note'], '', null, ['无', 'None']],
  [
    'client.tgId',
    'num',
    ['Telegram ID', 'Telegram ID'],
    '',
    ['填写后，机器人可直接通知该用户', 'Lets the bot notify this user directly'],
    ['未设置', 'Not set'],
  ],
];

function useDoing(p: Person, state: Seen): string {
  const { nodes } = useNodes();
  const { doors } = useDoors();
  if (state.k === 'off') return L('已停用', 'Disabled');
  if (state.why === 'quota' && state.k === 'cut') {
    return L('流量已用尽', 'No data left');
  }
  if (state.why === 'until' && state.k === 'cut') {
    return L('已到期', 'Expired');
  }
  if (state.why === 'down') {
    const on = new Set(doors.filter((d) => p.inboundIds.includes(d.id)).map((d) => d.nodeId));
    const names = list(nodes.filter((n) => isDown(n) && on.has(n.id)).map(nodeName));
    return L(`不可用，${names}${post(names)}离线`, `Unavailable, ${names} is offline`);
  }
  if (state.online) return L(`在线，${speed(state.rate)}`, `Online, ${speed(state.rate)}`);
  const last = p.traffic?.lastOnline;
  if (isNew(p)) return L('从未连接', 'Never connected');
  if (!last) return L('离线', 'Offline');
  return L(`${ago(last)}在线`, `Last online ${ago(last).toLowerCase()}`);
}

/** One picture that sets up everything: the subscription, or the only link there is without one. */
function Code({ value, name }: { value: string; name: string }) {
  const address = /^https?:\/\/(.+)/.exec(value)?.[1];
  const cut = address ? address.lastIndexOf('/') + 1 : 0;
  return (
    <aside className="code-side">
      <Qr value={value} />
      <Button className="url" onPress={() => void copyLink(value)}>
        {address ? (
          <>
            {breakable(address.slice(0, cut))}
            <wbr />
            <span className="tail">{address.slice(cut)}</span>
          </>
        ) : (
          <Direct link={value} />
        )}
      </Button>
      <Act onPress={() => handOver(qrPng(value), `${name}.png`)}>
        {L('保存二维码', 'Save QR code')}
      </Act>
    </aside>
  );
}

function Foot({ p, doc, look }: { p: Person; doc: PersonDoc; look: string }) {
  const navigate = useNavigate();
  const { data: all = [] } = usePeople();
  const name = p.email;
  const on = p.enable !== false;
  const twin = async () => {
    const made = await act('person', () => duplicate(p, doc, all));
    if (made.ok && made.result) {
      void navigate(personPath(made.result), { state: { from: '/users', born: true } });
    }
  };
  const remove = async () => {
    const { ok } = await act(
      'person',
      () => removePeople([p]),
      L(`已删除${pre(name)}${name}`, `Deleted ${name}`),
    );
    if (!ok) return;
    forget(`person:${p.id}`);
    void navigate('/users', { replace: true });
  };
  return (
    <>
      <Acts foot>
        {look && <Act href={look}>{L('查看订阅页面', 'View subscription page')}</Act>}
        <Act onPress={() => void twin()}>{L('复制用户', 'Duplicate')}</Act>
        {usedOf(p) > 0 && <Act opens="zero">{L('重置流量', 'Reset traffic')}</Act>}
        <Act
          onPress={() =>
            void act(
              'person',
              () => setEnabled([p], !on),
              on
                ? L(`已停用${pre(name)}${name}`, `Disabled ${name}`)
                : L(`已启用${pre(name)}${name}`, `Enabled ${name}`),
            )
          }
        >
          {on ? L('停用', 'Disable') : L('启用', 'Enable')}
        </Act>
        <Act opens="remove" tone="bad">
          {L('删除', 'Delete')}
        </Act>
      </Acts>
      <Slot
        of="zero"
        label={L('重置流量', 'Reset traffic')}
        choices={[
          {
            label: L('重置', 'Reset'),
            run: () =>
              void act(
                'person',
                () => zeroUsage([p]),
                L(`已重置${pre(name)}${name}${post(name)}的流量`, `Traffic reset for ${name}`),
              ),
          },
          {
            note: L(
              `本周期已用 ${amount(usedOf(p))}，重置后计入历史，累计用量不变。此操作无法撤销。`,
              `This period’s ${amount(usedOf(p))} moves to history. The all-time total stays the same. This can’t be undone.`,
            ),
          },
        ]}
      />
      <Slot
        of="remove"
        label={L('删除', 'Delete')}
        choices={[
          {
            label: L(`删除${pre(name)}${name}`, `Delete ${name}`),
            tone: 'bad',
            run: () => void remove(),
          },
          {
            note: L(
              '订阅链接将立即失效，用量记录一并删除。此操作无法撤销。',
              'The link stops working immediately and the usage history is deleted. This can’t be undone.',
            ),
          },
        ]}
      />
    </>
  );
}

function One({ p }: { p: Person }) {
  const { state: came } = useLocation();
  const born = Boolean((came as { born?: boolean } | null)?.born);
  const { data: base, isError } = usePerson(p.email);
  const known = useMemo<PersonDoc>(
    () => ({ client: p, via: p.inboundIds, links: [], addresses: {} }),
    [p],
  );
  const sheet: Sheet<PersonDoc> = usePersonSheet(p, base) ?? still(known);
  const doc = sheet.now;
  const state = useStates()(p);
  const doing = useDoing(p, state);
  const terms = useTerms(sheet);
  const { doors } = useDoors();
  const mine = doors.filter((d) => doc.via.includes(d.id));
  const sub = useSubscribing();
  const { data: links = [] } = useLinks(p.email);
  const link = sub.link(p.subId) || links[0] || '';
  const spec = (title: string, body: ReactNode) => <Spec title={title}>{body}</Spec>;
  return (
    <Detail
      up="/users"
      title={p.email}
      body={
        <Terms
          terms={terms}
          before={
            born && state.k === ''
              ? L(
                  '已添加，请将二维码或链接发送给用户',
                  'Added. Send the QR code or the link to the user.',
                )
              : doing
          }
        />
      }
      acts={
        <>
          {link && (
            <Btn main onPress={() => void copyLink(link)}>
              {L('复制链接', 'Copy link')}
            </Btn>
          )}
          {Boolean(p.expiryTime) && (
            <Btn onPress={() => void giveTime(p)}>
              {L(`延长${NB}${MORE_DAYS}${NB}天`, `Extend ${MORE_DAYS} days`)}
            </Btn>
          )}
          {Boolean(p.totalGB) && (
            <Btn onPress={() => void giveData(p)}>
              {L(`增加${NB}${MORE_GB}${NB}GB`, `Add ${MORE_GB}${NB}GB`)}
            </Btn>
          )}
          {born && <Act to="/users/new">{L('继续添加', 'Add another')}</Act>}
        </>
      }
      side={link && <Code value={link} name={p.email} />}
    >
      {isError && (
        <Note bad>
          {L('部分内容加载失败，请刷新重试', 'Some of this didn’t load. Refresh to try again.')}
        </Note>
      )}
      <Usage p={p} sheet={sheet} state={state} />
      <Devices p={p} sheet={sheet} />
      <Tunnels p={p} doc={doc} sheet={sheet} mine={mine} />
      <Addresses p={p} sheet={sheet} />
      <Links p={p} sheet={sheet} mine={mine} />
      {spec(
        L('续期与流量重置', 'Renewal and traffic reset'),
        <Renewal sheet={sheet} done={p.traffic?.resetCount ?? 0} />,
      )}
      {spec(
        L('基本信息', 'Details'),
        <Form sheet={sheet} rows={[['client.email', 'text', ['名称', 'Name'], ''], ...PROFILE]} />,
      )}
      {spec(L('凭据', 'Credentials'), <Secrets sheet={sheet} mine={mine} />)}
      <History p={p} />
      <Foot p={p} doc={doc} look={sub.link(p.subId)} />
    </Detail>
  );
}

export function PersonPage() {
  const { id } = useParams();
  const { data: all, isPending, isError } = usePeople();
  const p = all?.find((x) => x.id === Number(id));
  if (p) return <One key={p.id} p={p} />;
  if (isPending) return <main />;
  return (
    <Detail
      up="/users"
      title={isError ? L('加载失败', 'Loading failed') : L('用户不存在', 'User not found')}
      body={
        <Lede>
          {isError
            ? L('面板无响应，请稍后重试', 'The panel isn’t responding. Try again in a moment.')
            : L('可能已被删除', 'It may have been deleted')}
        </Lede>
      }
    />
  );
}
