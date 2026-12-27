import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-aria-components';
import { useNavigate, useParams } from 'react-router';

import { act, why } from '../../api';
import { useCoreSheet, usePress } from '../../data/core';
import type { CoreDoc } from '../../data/core';
import { addExits, exitsFrom } from '../../data/exchange';
import { addFeed, newFeed } from '../../data/feeds';
import type { Feed } from '../../data/feeds';
import { applyGroup, freshGroup, groupTroubles, nameGroup } from '../../data/exit/group';
import type { GroupDoc } from '../../data/exit/group';
import { freshValues, rawOf } from '../../data/exit/model';
import type { ExitDoc } from '../../data/exit/model';
import { exitTroubles, nameFor, namesIn, outsideTags } from '../../data/exit/save';
import {
  enrolled,
  makerOf,
  useMembership,
  useWarp,
  VENDORS,
  warpInto,
  warpOverMasque,
} from '../../data/exit/vendors';
import type { Server, VendorId } from '../../data/exit/vendors';
import {
  exitKind,
  exitPath,
  isTestable,
  netOf,
  outName,
  serverOf,
  useOutside,
} from '../../data/exits';
import type { Exit, Net, Outbound } from '../../data/exits';
import { Chips, term } from '../../ui/choose';
import { Folds, Form } from '../../ui/form';
import { comma, L, NB, T } from '../../ui/lang';
import type { Pair } from '../../ui/lang';
import { shaped } from '../../ui/lens';
import { Act, Btn, Lede, Line, Note, Picks, Spec } from '../../ui/parts';
import { useSettled } from '../../ui/settled';
import { useBlank } from '../../ui/sheet';
import type { Sheet } from '../../ui/sheet';
import { Detail, nameUp } from '../../ui/shell';
import { marked, tell } from '../../ui/view';
import { FEED, FEED_MORE, FEED_SHAPES } from '../network/feeds';
import { HOW_TERMS, HowRows, MemberSlot, memberWord } from './group';
import { ProfileRows } from './openvpn';
import { Reach, Rest } from './sections';
import { Servers, SignInTo } from './vendor';

const NEW = '/network/exits/new';
nameUp(NEW, ['添加出站', 'Add outbound']);

const KINDS: [string, Pair, Pair][] = [
  [
    'warp',
    ['WARP', 'WARP'],
    [
      'Cloudflare 提供的免费出站，自动注册账户',
      'Cloudflare’s free outbound. The account is registered automatically.',
    ],
  ],
  [
    'link',
    ['导入分享链接', 'Import share links'],
    ['支持 vless://、trojan://、ss:// 等格式', 'Supports vless://, trojan://, ss:// and more'],
  ],
  [
    'feed',
    ['出站订阅', 'Outbound subscription'],
    [
      '将订阅中的服务器添加为出站，并自动更新',
      'Adds its servers as outbounds and keeps them updated',
    ],
  ],
  ['vpn', ['NordVPN 或 PIA', 'NordVPN or PIA'], ['需要付费账号', 'Requires a paid account']],
  ['openvpn', ['OpenVPN', 'OpenVPN'], ['导入 .ovpn 配置文件', 'Import an .ovpn profile']],
  [
    'group',
    ['负载均衡', 'Load balancer'],
    ['在多个出站之间自动选择，支持故障切换', 'Chooses among several outbounds, with failover'],
  ],
  ['manual', ['自定义', 'Custom'], ['从全部出站协议中选择', 'Choose from all outbound protocols']],
];
/** Every one the core can dial, the ones people ask for first. */
const PROTOCOLS = [
  'vless',
  'vmess',
  'trojan',
  'shadowsocks',
  'hysteria',
  'wireguard',
  'amneziawg',
  'masque',
  'socks',
  'http',
  'openvpn',
  'freedom',
  'blackhole',
  'dns',
  'loopback',
];

/** Puts them in and goes to the first, where it can be tested. */
function useAdd() {
  const press = usePress();
  const navigate = useNavigate();
  const core = useCoreSheet();
  return async (raws: Outbound[]) => {
    const rehearse = core && addExits(structuredClone(core.now), raws, [], outsideTags());
    const [first = '', ...more] = rehearse ?? [];
    let tags: string[] = [];
    const ok = await press(
      'add',
      (doc) => {
        tags = addExits(doc, raws, [], outsideTags());
      },
      more.length
        ? L(`已添加 ${more.length + 1}${NB}个出站`, `Added ${more.length + 1} outbounds`)
        : L(`已添加“${first}”`, `Added “${first}”`),
    );
    if (!ok) return false;
    const [to = first] = tags;
    void navigate(`/network/exits/${encodeURIComponent(to)}`, {
      replace: true,
      state: { from: '/network' },
    });
    return true;
  };
}

const Add = ({
  off,
  busy,
  onPress,
  children,
}: {
  off?: boolean;
  busy?: boolean;
  onPress: () => void;
  children?: string;
}) => (
  <Btn main off={off || busy} onPress={onPress}>
    {busy ? L('添加中…', 'Adding…') : (children ?? L('添加', 'Add'))}
  </Btn>
);

/* ── WARP ─────────────────────────────────────────── */
function NewWarp({ net }: { net: Net }) {
  const add = useAdd();
  const { data: account } = useWarp();
  const has = (kind: 'wireguard' | 'masque') =>
    net.exits.find((x) => makerOf(x.raw) === 'warp' && x.raw.protocol === kind);
  const plain = has('wireguard');
  const masque = has('masque');
  const [over, setOver] = useState<'wireguard' | 'masque'>(plain ? 'masque' : 'wireguard');
  const [busy, setBusy] = useState(false);
  const there = over === 'masque' ? masque : plain;
  const { word, slot } = term(
    'over',
    L('连接方式', 'Connection'),
    over,
    [
      ['wireguard', ['WireGuard', 'WireGuard']],
      ['masque', ['MASQUE', 'MASQUE']],
    ],
    setOver,
  );
  const go = async () => {
    setBusy(true);
    const made = await act('add', async () =>
      over === 'masque' ? warpOverMasque() : warpInto(undefined, await enrolled()),
    );
    if (made.ok) await add([made.result]);
    setBusy(false);
  };
  return (
    <Detail
      up={NEW}
      title="WARP"
      body={
        <Lede>
          {L('连接方式 ', 'Connection ')}
          {word}
          <br />
          {over === 'masque'
            ? L(
                '流量特征与普通 HTTPS 一致，将单独注册一台设备',
                'Traffic looks like ordinary HTTPS. Registers a separate device.',
              )
            : account
              ? L('使用已注册的账户', 'Uses the registered account')
              : L(
                  '自动注册账户，无需邮箱',
                  'The account is registered automatically. No email needed.',
                )}
        </Lede>
      }
      acts={
        there ? (
          <Act to={exitPath(there)}>{L('已添加，前往查看', 'Already added. View it.')}</Act>
        ) : (
          <Add busy={busy} onPress={() => void go()} />
        )
      }
    >
      {slot}
    </Detail>
  );
}

/* ── Share links ──────────────────────────────────── */
function NewLink() {
  const add = useAdd();
  const [typed, setTyped] = useState('');
  const links = useSettled(typed.trim(), 300)
    .split(/\s*\n\s*|\s+(?=[a-z][a-z0-9+.-]*:\/\/)/i)
    .filter(Boolean);
  const text = links.join('\n');
  const {
    data: found,
    error,
    isFetching,
  } = useQuery({
    queryKey: ['exits', 'links', text],
    queryFn: () => exitsFrom(links),
    enabled: links.length > 0,
    retry: false,
    gcTime: 0,
  });
  const [busy, setBusy] = useState(false);
  const go = async () => {
    if (!found?.length) return;
    setBusy(true);
    await add(found);
    setBusy(false);
  };
  return (
    <Detail
      up={NEW}
      title={L('导入分享链接', 'Import share links')}
      body={
        <Lede>{L('每行一条，支持批量导入', 'One per line. Several at once are supported.')}</Lede>
      }
      acts={
        <Add busy={busy} off={!found?.length || isFetching} onPress={() => void go()}>
          {found && found.length > 1
            ? L(`添加 ${found.length}${NB}个出站`, `Add ${found.length} outbounds`)
            : undefined}
        </Add>
      }
    >
      <Spec title={L('分享链接', 'Share links')}>
        <textarea
          className="code"
          data-first
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
          aria-label={L('分享链接', 'Share links')}
          placeholder="vless://…"
          rows={4}
          spellCheck={false}
          autoCapitalize="none"
          autoComplete="off"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
        />
        {links.length > 0 && error && <Note bad>{why(error)}</Note>}
        {found?.map((raw, i) => {
          const x = { id: '', tag: String(raw.tag ?? ''), from: 'own', at: i, raw } as Exit;
          return (
            <Line
              key={`${x.tag}${i}`}
              name={x.tag || exitKind(x)}
              note={[exitKind(x), serverOf(raw)].filter(Boolean).join(L('，', ', '))}
            />
          );
        })}
      </Spec>
    </Detail>
  );
}

/* ── A subscription ───────────────────────────────── */
function NewFeed() {
  const navigate = useNavigate();
  const { sheet, setProblems } = useBlank<Feed>(() => newFeed());
  const [busy, setBusy] = useState(false);
  const own = shaped(sheet as unknown as Sheet, FEED_SHAPES);
  const go = async () => {
    if (!sheet.now.url.trim()) {
      setProblems({ url: L('请填写订阅地址', 'Enter the subscription URL') });
      return;
    }
    setBusy(true);
    const { ok } = await act(
      'add',
      () => addFeed(sheet.now),
      L('订阅已添加', 'Subscription added'),
    );
    setBusy(false);
    if (ok) void navigate('/network/feeds', { replace: true, state: { from: '/network' } });
  };
  return (
    <Detail
      up={NEW}
      title={L('添加出站订阅', 'Add outbound subscription')}
      body={
        <Lede>
          {L(
            '将订阅中的服务器添加为出站，并自动更新',
            'Adds its servers as outbounds and keeps them updated',
          )}
        </Lede>
      }
      acts={<Add busy={busy} off={!sheet.now.url.trim()} onPress={() => void go()} />}
    >
      <Spec title={L('订阅', 'Subscription')}>
        <Form sheet={own} rows={FEED} />
        <Folds sheet={own} rows={FEED_MORE} all={[...FEED, ...FEED_MORE]} />
      </Spec>
    </Detail>
  );
}

/* ── A VPN you already pay for ────────────────────── */
function NewVpn() {
  const add = useAdd();
  const [id, setId] = useState<VendorId>('nord');
  const { data: who, isPending } = useMembership(id);
  const [server, setServer] = useState<Server>();
  const [busy, setBusy] = useState(false);
  const vendor = VENDORS[id];
  const go = async () => {
    if (!server) return;
    setBusy(true);
    const made = await act('add', () => vendor.exit(server));
    if (made.ok) await add([made.result]);
    setBusy(false);
  };
  return (
    <Detail
      up={NEW}
      title={L('NordVPN 或 PIA', 'NordVPN or PIA')}
      body={
        <Lede>
          {L('登录后，可将其服务器添加为出站', 'Sign in to add their servers as outbounds')}
        </Lede>
      }
      acts={
        who ? (
          <Add busy={busy} off={!server} onPress={() => void go()}>
            {server
              ? L(`添加 ${server.name.replace(/\.nordvpn\.com$/, '')}`, `Add ${server.name}`)
              : undefined}
          </Add>
        ) : undefined
      }
    >
      <Spec title={L('服务商', 'Provider')}>
        <Chips
          label={L('服务商', 'Provider')}
          now={id}
          options={Object.entries(VENDORS).map(([key, { name }]) => [key, [name, name]])}
          pick={(next) => {
            setId(next as VendorId);
            setServer(undefined);
          }}
        />
        {!isPending && !who && <SignInTo id={id} />}
        {who && <Servers key={id} id={id} now={server?.tag} pick={setServer} />}
      </Spec>
    </Detail>
  );
}

/* ── By hand ──────────────────────────────────────── */
function useBlankExit(protocol: string) {
  return useBlank<ExitDoc>(() => ({ v: freshValues(protocol), beside: {} }), `new-${protocol}`);
}
/** Named after where it goes when no name is given, and checked before it goes in. */
function useCheckedAdd(core: CoreDoc, setProblems: (bad: Record<string, string>) => void) {
  const add = useAdd();
  return async (doc: ExitDoc) => {
    const taken = namesIn(core, outsideTags());
    const named = { ...doc, v: { ...doc.v, tag: nameFor(doc.v) } };
    const bad = Object.fromEntries(
      Object.entries(exitTroubles(named, [])).filter(
        ([key]) => key !== 'v.tag' || doc.v.tag.trim(),
      ),
    );
    if (doc.v.tag.trim() && taken.includes(doc.v.tag.trim())) {
      bad['v.tag'] = L('名称已存在', 'Name already in use');
    }
    if (Object.keys(bad).length) {
      setProblems(bad);
      tell(marked(Object.keys(bad).length));
      return;
    }
    await add([rawOf(named)]);
  };
}

function ByHand({ protocol, net, core }: { protocol: string; net: Net; core: CoreDoc }) {
  const { sheet, setProblems } = useBlankExit(protocol);
  const check = useCheckedAdd(core, setProblems);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    await check(sheet.now);
    setBusy(false);
  };
  const openvpn = protocol === 'openvpn';
  return (
    <Detail
      up={openvpn ? NEW : `${NEW}/manual`}
      title={openvpn ? L('OpenVPN', 'OpenVPN') : outName(protocol)}
      body={
        openvpn ? (
          <Lede>
            {L(
              '由面板建立 OpenVPN 连接，Xray 流量将转发至该连接',
              'The panel runs the OpenVPN connection and Xray traffic is forwarded to it',
            )}
          </Lede>
        ) : undefined
      }
      acts={<Add busy={busy} onPress={() => void go()} />}
    >
      {openvpn ? (
        <Spec title={L('配置', 'Profile')}>
          <ProfileRows sheet={sheet} />
        </Spec>
      ) : (
        <Reach sheet={sheet} net={net} />
      )}
      <Rest sheet={sheet} net={net} making />
    </Detail>
  );
}
const Manual = () => (
  <Detail up={NEW} title={L('选择协议', 'Choose a protocol')}>
    <div className="chips">
      {PROTOCOLS.map((p) => (
        <Link key={p} className="chip" href={`${NEW}/p-${p}`}>
          {outName(p)}
        </Link>
      ))}
    </div>
  </Detail>
);

/* ── Several at once ──────────────────────────────── */
function NewGroup({ net, core }: { net: Net; core: CoreDoc }) {
  const navigate = useNavigate();
  const press = usePress();
  const { sheet, setProblems } = useBlank<GroupDoc>(() =>
    freshGroup(
      core.xray,
      net.exits
        .filter((x) => isTestable(x) && net.runs(x) && x.tag)
        .slice(0, 2)
        .map((x) => x.tag),
    ),
  );
  const { g } = sheet.now;
  const [busy, setBusy] = useState(false);
  const { word, slot } = term('how', L('负载均衡策略', 'Strategy'), g.how, HOW_TERMS, (how) =>
    sheet.put('g.how', how),
  );
  const go = async () => {
    setBusy(true);
    const taken = namesIn(core, outsideTags());
    const tag = nameGroup(g, taken);
    const next = { ...sheet.now, g: { ...g, tag } };
    const bad = await groupTroubles(next, g.tag.trim() ? taken : []);
    if (Object.keys(bad).length) {
      setProblems(bad);
      tell(marked(Object.keys(bad).length));
      setBusy(false);
      return;
    }
    const ok = await press(
      'add',
      (doc) => applyGroup(doc, tag, next),
      L(`已添加“${tag}”`, `Added “${tag}”`),
    );
    setBusy(false);
    if (ok) {
      void navigate(`/network/groups/${encodeURIComponent(tag)}`, {
        replace: true,
        state: { from: '/network' },
      });
    }
  };
  return (
    <Detail
      up={NEW}
      title={L('添加负载均衡', 'Add balancer')}
      body={
        <>
          <Lede>
            {L('策略 ', 'Strategy ')}
            {word}
            {comma()}
            {memberWord(net, g.selector)}
          </Lede>
          <MemberSlot
            net={net}
            selector={g.selector}
            pick={(next) => sheet.put('g.selector', next)}
          />
          {slot}
        </>
      }
      acts={<Add busy={busy} off={!g.selector.length} onPress={() => void go()} />}
    >
      <HowRows sheet={sheet} net={net} core={core} />
      <Spec title={L('其他', 'More')}>
        <Form
          sheet={sheet as unknown as Sheet}
          rows={[
            [
              'g.tag',
              'text',
              ['名称', 'Name'],
              '',
              ['规则通过名称引用该负载均衡', 'Rules refer to the balancer by its name'],
              ['自动', 'Automatic'],
            ],
          ]}
        />
      </Spec>
    </Detail>
  );
}

/* ── Which one ────────────────────────────────────── */
export function NewExit() {
  const { what = '' } = useParams();
  const core = useCoreSheet();
  const outside = useOutside();
  if (!core) return <main aria-busy="true" />;
  const net = netOf(core.now.xray, outside);
  const protocol = what === 'openvpn' ? what : /^p-(.+)$/.exec(what)?.[1];
  if (protocol && PROTOCOLS.includes(protocol)) {
    return <ByHand key={protocol} protocol={protocol} net={net} core={core.now} />;
  }
  if (what === 'warp') return <NewWarp net={net} />;
  if (what === 'link') return <NewLink />;
  if (what === 'feed') return <NewFeed />;
  if (what === 'vpn') return <NewVpn />;
  if (what === 'group') return <NewGroup net={net} core={core.now} />;
  if (what === 'manual') return <Manual />;
  return (
    <Detail
      up="/network"
      title={L('添加出站', 'Add outbound')}
      body={
        <Lede>
          {L('添加后，可在路由规则中使用', 'Once added, it can be used in routing rules')}
        </Lede>
      }
    >
      <Picks
        items={KINDS.map(([id, name, note]) => ({
          name: T(name),
          note: T(note),
          to: `${NEW}/${id}`,
        }))}
      />
    </Detail>
  );
}
