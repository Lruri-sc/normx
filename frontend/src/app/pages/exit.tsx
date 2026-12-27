import { useNavigate, useParams } from 'react-router';

import { act } from '../api';
import { useCore, useCoreSheet, usePress } from '../data/core';
import type { CoreDoc } from '../data/core';
import { useEntries } from '../data/entries';
import { useExitSheet, usesOf } from '../data/exit/load';
import { docOf, rawOf, viaOf } from '../data/exit/model';
import type { ExitDoc } from '../data/exit/model';
import { movedTo } from '../data/exit/save';
import { countryName, makerOf } from '../data/exit/vendors';
import {
  exitKind,
  exitName,
  exitPath,
  isOverUdp,
  isPaused,
  isTestable,
  netOf,
  outboundsIn,
  protocolOf,
  serverOf,
  testExits,
  testing,
  useExitTraffic,
  useOutside,
  useTests,
  WAYS,
  zeroExits,
} from '../data/exits';
import type { Exit, Net, Way } from '../data/exits';
import { feedName, feedOf, useFeeds } from '../data/feeds';
import { usePeople, personPath } from '../data/people';
import { entryName } from '../data/protocols';
import { dropExits, switchExits } from '../data/reshape';
import { Slot, term } from '../ui/choose';
import type { Term } from '../ui/choose';
import { amount } from '../ui/format';
import { join, L, list, NB, pre, sentence, T } from '../ui/lang';
import type { Pair } from '../ui/lang';
import { Act, Acts, Btn, Does, Fact, Facts, Lede, Note, Spec } from '../ui/parts';
import { forget, still } from '../ui/sheet';
import type { Sheet } from '../ui/sheet';
import { Detail, Renamed } from '../ui/shell';
import { plain } from '../reason';
import { isFixed } from './network/batch';
import { OpenVpn } from './exit/openvpn';
import { Raw } from './exit/raw';
import { Reach, Rest } from './exit/sections';
import { Vpn, Warp } from './exit/vendor';

type Tested = ReturnType<ReturnType<typeof useTests>>;
const refusal = (error = '') =>
  join(L('不可用', 'Unavailable'), plain(error) || L('无响应', 'no response'));
/** What the last test found, or nothing before one. */
export function found(tested: Tested): string {
  if (!tested) return '';
  if (tested.busy) return L('测试中…', 'Testing…');
  const { result } = tested;
  if (!result) return '';
  if (!result.success) return sentence(refusal(result.error));
  const { ipv4, ipv6, country } = result.egress ?? {};
  const ip = ipv4 || ipv6;
  const land = country ? countryName(country) : '';
  return join(
    L(`可用，延迟 ${result.delay}${NB}ms`, `Available, ${result.delay}${NB}ms`),
    ip && L(`出口 IP ${ip}`, `egress IP ${ip}`) + (land && L(`（${land}）`, ` (${land})`)),
  );
}

const WAY_TERMS = Object.entries(WAYS).map(([way, name]): Term<Way> => [way as Way, name]);
/** Only what gets tested through it has anything to say. */
function Testing({ raw }: { raw: Exit['raw'] }) {
  const { way } = testing.use((now) => now);
  const tested = useTests()(raw);
  const { result } = tested ?? {};
  const udp = isOverUdp(raw);
  const { word, slot } = term('way', L('测试方式', 'Test method'), way, WAY_TERMS, (next) =>
    testing.set({ way: next }),
  );
  const times: [Pair, number | undefined][] = [
    [['连接代理', 'Connect to proxy'], result?.connectMs],
    [['TLS 握手', 'TLS handshake'], result?.tlsMs],
    [['首字节', 'First byte'], result?.ttfbMs],
  ];
  const seen = times.filter((t): t is [Pair, number] => typeof t[1] === 'number');
  const each = (result?.endpoints ?? []).filter((e) => e.address);
  return (
    <Spec title={L('测试', 'Test')}>
      <Does
        name={L('测试方式', 'Test method')}
        note={
          udp && way === 'tcp'
            ? L(
                '该协议基于 UDP，将改用 HTTP 请求测试',
                'This protocol runs over UDP, so an HTTP request is used instead',
              )
            : undefined
        }
      >
        {word}
      </Does>
      {slot}
      {result?.success && (seen.length > 0 || Boolean(result.httpStatus)) && (
        <Facts>
          {result.httpStatus ? (
            <Fact name={L('HTTP 状态码', 'HTTP status')}>{String(result.httpStatus)}</Fact>
          ) : null}
          {seen.map(([name, ms]) => (
            <Fact key={name[0]} name={T(name)}>
              {ms}
              {NB}
              {L('ms', 'ms')}
            </Fact>
          ))}
        </Facts>
      )}
      {each.length > 1 &&
        each.map((e) => (
          <Does
            key={e.address}
            name={e.address}
            note={
              e.success
                ? L(`可用，延迟 ${e.delay ?? 0}${NB}ms`, `Available, ${e.delay ?? 0}${NB}ms`)
                : sentence(refusal(e.error))
            }
          />
        ))}
    </Spec>
  );
}

function Foot({ x, sheet, net }: { x: Exit; sheet: Sheet<ExitDoc>; net: Net }) {
  const navigate = useNavigate();
  const press = usePress();
  const used = useExitTraffic()(x.tag);
  const name = exitName(x);
  const own = x.from === 'own';
  const drop = async () => {
    const ok = await press(
      'exit',
      (doc) => dropExits(doc, [x], net.outside),
      L(`已删除${pre(name)}${name}`, `Deleted ${name}`),
    );
    if (!ok) return;
    forget(`exit:${x.id}`);
    void navigate('/network', { replace: true });
  };
  return (
    <>
      <Acts foot>
        {x.tag && used > 0 && <Act opens="zero">{L('重置流量', 'Reset traffic')}</Act>}
        {(own || x.from === 'feed') && <Act opens="raw">JSON</Act>}
        {own && !isFixed(x) && (
          <Act tone="bad" onPress={() => void drop()}>
            {L('删除', 'Delete')}
          </Act>
        )}
      </Acts>
      <Slot
        of="zero"
        label={L('重置流量', 'Reset traffic')}
        choices={[
          {
            label: L(`重置 ${amount(used)}`, `Reset ${amount(used)}`),
            tone: 'bad',
            run: () => void act('exit', () => zeroExits(x.tag), L('流量已重置', 'Traffic reset')),
          },
          { note: L('此操作无法撤销', 'This can’t be undone') },
        ]}
      />
      <Raw sheet={sheet} fixed={own ? undefined : x.raw} />
    </>
  );
}

/** Quoted and put together: “A”、“B” go here. */
const named = (all: string[]) => list(all.map((n) => L(`“${n}”`, `“${n}”`)));
function standing(core: CoreDoc, net: Net, x: Exit, entryOf: (tag: string) => string): string {
  const uses = usesOf(core.xray, net, x.tag, entryOf);
  const skipped = isPaused(x) || !net.runs(x);
  const lines: string[] = [];
  const through = x.from === 'own' ? viaOf(x.raw) : '';
  const via = through && net.byTag(through);
  if (via && isPaused(via)) {
    lines.push(
      L(
        `前置出站“${exitName(via)}”已停用`,
        `the outbound it is chained through, “${exitName(via)}”, is disabled`,
      ),
    );
  }
  if (net.rest?.id === x.id) lines.push(L('默认出站', 'default outbound'));
  if (uses.rules.length) {
    lines.push(
      skipped
        ? L(`规则${named(uses.rules)}将跳过它`, `skipped by ${named(uses.rules)}`)
        : L(`用于规则${named(uses.rules)}`, `used by ${named(uses.rules)}`),
    );
  }
  if (uses.groups.length) {
    lines.push(
      L(`用于负载均衡${named(uses.groups)}`, `used by the balancer ${named(uses.groups)}`),
    );
  }
  if (uses.exits.length) {
    lines.push(L(`出站${named(uses.exits)}通过它连接`, `${named(uses.exits)} connect through it`));
  }
  return sentence(join(...lines)) || L('未被任何规则使用', 'Not used by any rule');
}

function One({ x, net, core }: { x: Exit; net: Net; core: Sheet<CoreDoc> }) {
  const press = usePress();
  const { data: entries = [] } = useEntries();
  const { data: feeds = [] } = useFeeds();
  const { data: people = [] } = usePeople();
  const traffic = useExitTraffic()(x.tag);
  const own = x.from === 'own';
  const kept = useExitSheet(x);
  const sheet = kept ?? still(docOf(x.raw));
  // Only noted together with other changes so far: the server has no such exit to change yet.
  const noted =
    own && !kept && !outboundsIn((core.was('') as CoreDoc).xray).some((o) => o.tag === x.tag);
  const raw = own ? rawOf(sheet.now) : x.raw;
  const tested = useTests()(raw);
  const maker = own ? makerOf(raw) : undefined;
  const openvpn = protocolOf(raw) === 'openvpn';
  const paused = isPaused(x);
  const { way } = testing.use((now) => now);

  const entryOf = (tag: string) => {
    const e = entries.find((one) => one.tag === tag);
    return e ? entryName(e) : tag;
  };
  const kind = protocolOf(raw);
  const feed = x.from === 'feed' ? feedOf(feeds, x.tag) : undefined;
  const lender =
    x.from === 'back'
      ? people.find((p) => (p as { reverse?: { tag?: string } }).reverse?.tag === x.tag)
      : undefined;
  const server = serverOf(raw);
  const what =
    kind === 'blackhole'
      ? L('丢弃匹配的流量', 'drops matching traffic')
      : kind === 'freedom'
        ? L('从本机直接连接', 'connects directly from this server')
        : x.from === 'back'
          ? lender && L(`经用户“${lender.email}”转发`, `through the user “${lender.email}”`)
          : server && L(`连接 ${server}`, `to ${server}`);
  const facts = [
    paused && L('已停用', 'Disabled'),
    exitKind({ ...x, raw }),
    what,
    feed && L(`订阅“${feedName(feed)}”`, `subscription “${feedName(feed)}”`),
    traffic > 0 && L(`累计流量 ${amount(traffic)}`, `${amount(traffic)} in total`),
  ];
  const flip = () =>
    press(
      'exit',
      (doc) => switchExits(doc, [x], paused, net.outside),
      paused
        ? L(`已启用${pre(exitName(x))}${exitName(x)}`, `Enabled ${exitName(x)}`)
        : L(`已停用${pre(exitName(x))}${exitName(x)}`, `Disabled ${exitName(x)}`),
    );
  const test = () => act('exit', () => testExits(core.now.xray, net.outside, [raw], way));

  return (
    <Detail
      up="/network"
      title={exitName(own ? { tag: sheet.now.v.tag, raw } : x)}
      body={
        <Lede>
          {join(...facts)}
          <br />
          {found(tested) || standing(core.now, net, x, entryOf)}
        </Lede>
      }
      acts={
        <>
          {isTestable({ ...x, raw }) && !openvpn && (
            <Btn main off={tested?.busy} onPress={() => void test()}>
              {L('测试', 'Test')}
            </Btn>
          )}
          {own && (
            <Btn onPress={() => void flip()}>
              {paused ? L('启用', 'Enable') : L('停用', 'Disable')}
            </Btn>
          )}
          {feed && (
            <Act to={`/network/feeds?at=${encodeURIComponent(feed.id ?? '')}`}>
              {L('管理订阅', 'Manage subscription')}
            </Act>
          )}
          {lender && (
            <Act to={personPath(lender)}>
              {L(`查看${pre(lender.email)}${lender.email}`, `View ${lender.email}`)}
            </Act>
          )}
        </>
      }
    >
      {isTestable({ ...x, raw }) && !openvpn && <Testing raw={raw} />}
      {noted && <Note>{L('应用后可编辑', 'Editable once applied')}</Note>}
      {own && !noted && (
        <>
          {maker === 'warp' && <Warp sheet={sheet} x={x} net={net} />}
          {(maker === 'nord' || maker === 'pia') && <Vpn sheet={sheet} id={maker} />}
          {openvpn && <OpenVpn sheet={sheet} x={x} />}
          <Reach sheet={sheet} net={net} x={x} given={Boolean(maker)} />
          <Rest sheet={sheet} net={net} x={x} />
        </>
      )}
      {!noted && <Foot x={x} sheet={sheet} net={net} />}
    </Detail>
  );
}

export function ExitPage() {
  const { id = '' } = useParams();
  const core = useCoreSheet();
  const outside = useOutside();
  const { isError } = useCore();
  if (!core) return isError ? <Missing failed /> : <main aria-busy="true" />;
  const net = netOf(core.now.xray, outside);
  const find = (one?: string) => net.exits.find((e) => e.id === one && e.from !== 'group');
  const x = find(id) ?? find(movedTo(id));
  if (!x) return <Missing />;
  return (
    <>
      {x.id !== id && <Renamed to={exitPath(x)} />}
      <One key={x.id} x={x} net={net} core={core} />
    </>
  );
}
const Missing = ({ failed = false }: { failed?: boolean }) => (
  <Detail
    up="/network"
    title={failed ? L('加载失败', 'Loading failed') : L('出站不存在', 'Outbound not found')}
    body={
      <Lede>
        {failed
          ? L('面板无响应，请稍后重试', 'The panel isn’t responding. Try again in a moment.')
          : L('可能已被删除或重命名', 'It may have been deleted or renamed')}
      </Lede>
    }
  />
);
