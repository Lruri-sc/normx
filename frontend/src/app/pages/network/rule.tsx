import type { ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';

import { useCore, useCoreSheet, usePress, useShared } from '../../data/core';
import type { CoreDoc } from '../../data/core';
import { asksNothing, ruleTroubles } from '../../data/core-check';
import { nameByTag, useEntries } from '../../data/entries';
import { netOf, useOutside } from '../../data/exits';
import type { Exit, Net } from '../../data/exits';
import { useGeoTrouble } from '../../data/geo';
import { isIp, under } from '../../data/checks';
import { isDown, nodeName, useNodes } from '../../data/nodes';
import { patternsOf, patternTroubles } from '../../data/patterns';
import { usePeople } from '../../data/people';
import { entryName } from '../../data/protocols';
import { switchRules } from '../../data/reshape';
import {
  addRules,
  dropRules,
  many,
  moveRule,
  ownRules,
  ruleName,
  rulesIn,
  sendRest,
  sitesOf,
  targetOf,
  twinOf,
} from '../../data/rules';
import type { Rule } from '../../data/rules';
import { act } from '../../api';
import { Folds, Form } from '../../ui/form';
import type { Row, Rows } from '../../ui/form';
import { comma, L, post, pre, T } from '../../ui/lang';
import type { Pair } from '../../ui/lang';
import { marked } from '../../ui/view';
import { headers, fused, pairs, shaped, words } from '../../ui/lens';
import { Act, Acts, Btn, commas, Lede, Note, Spec, Toggle } from '../../ui/parts';
import { same } from '../../ui/path';
import type { Json } from '../../ui/path';
import { inside, useBlank } from '../../ui/sheet';
import type { Sheet } from '../../ui/sheet';
import { Detail } from '../../ui/shell';
import { coreSheet, LEAVING } from '../prefs/core';
import { askedFor } from './ask';
import { Geo } from './geo';
import { Exits, goes } from './to';

/* ── The rows ─────────────────────────────────────── */
const ANY: Pair = ['不限', 'Any'];
const same2 = (text: string): Pair => [text, text];
const SYSTEMS: [string, string][] = [
  ['linux', 'Linux'],
  ['windows', 'Windows'],
  ['darwin', 'macOS'],
  ['android', 'Android'],
  ['freebsd', 'FreeBSD'],
  ['openbsd', 'OpenBSD'],
];
const KINDS: [string, string][] = [
  ['http', 'HTTP'],
  ['tls', 'TLS'],
  ['quic', 'QUIC'],
  ['bittorrent', 'BitTorrent'],
];
/** What is written there but not on offer still has to be shown and can be taken out. */
const withOwn = (known: [string, string][], now: unknown) => [
  ...known.map(([v, name]) => [v, same2(name)] as const),
  ...many(now)
    .filter((v) => !known.some(([k]) => k === v))
    .map((v) => [v, same2(v)] as const),
];

const SITES: Rows = [
  [
    'domain',
    'long',
    ['域名', 'Domains'],
    '',
    [
      '每行一个。domain: 匹配域名及其子域名，无前缀时按关键字匹配。',
      'One per line. domain: matches a domain and its subdomains. Without a prefix, it matches as a keyword.',
    ],
    ['任意域名', 'Any domain'],
  ],
];
const REST_OF_WHERE: Rows = [
  ['ip', 'text', ['IP', 'IP'], '', null, ['任意 IP', 'Any IP']],
  ['port', 'text', ['端口', 'Ports'], '', null, ['全部', 'All']],
];
const TAG: Row = [
  'ruleTag',
  'text',
  ['标签', 'Tag'],
  '',
  ['用于在日志中标识该规则', 'Identifies the rule in logs'],
  ['未设置', 'Not set'],
];
const HOOK: Rows = [
  ['webhook.url', 'text', ['Webhook 地址', 'Webhook URL'], '', null, ['未设置', 'Not set']],
  [
    'webhook.deduplication',
    'num.sec',
    ['最小通知间隔', 'Min interval'],
    '',
    null,
    ['不限', 'No limit'],
    ['webhook.url', Boolean],
  ],
  [
    'webhook.headers',
    'long',
    ['请求头', 'Headers'],
    '',
    ['每行一个，格式：名称: 值', 'One per line. Format: Name: value'],
    ['无', 'None'],
    ['webhook.url', Boolean],
  ],
];

/** The rule in the words of the form. Both spellings the core reads end up as one. */
function dressed(sheet: Sheet): Sheet {
  const text = shaped(sheet, {
    ip: words(),
    localIP: words(),
    process: words(),
    port: { read: (v) => many(v).join(', '), write: ports },
    sourcePort: { read: (v) => many(v).join(', '), write: ports },
    localPort: { read: (v) => many(v).join(', '), write: ports },
    vlessRoute: { read: (v) => many(v).join(', '), write: ports },
    user: { read: many, write: orNothing },
    inboundTag: { read: many, write: orNothing },
    protocol: { read: many, write: orNothing },
    localOS: { read: many, write: orNothing },
    network: {
      read: (v) => (many(v).length === 1 ? many(v)[0] : ''),
      write: (v) => v || undefined,
    },
    attrs: pairs(),
    'webhook.headers': headers(false),
  });
  return fused(
    text,
    {
      domain: {
        of: ['domain', 'domains'],
        read: (one: unknown, other: unknown) => many(other ?? one).join('\n'),
        write: (typed: string | undefined) => ({
          domain: orNothing(
            String(typed ?? '')
              .split('\n')
              .map((l) => l.trim()),
          ),
          domains: undefined,
        }),
      },
      sourceIP: {
        of: ['sourceIP', 'source'],
        read: (one: unknown, other: unknown) => many(one ?? other).join(', '),
        write: (typed: string | undefined) => ({
          sourceIP: orNothing(String(typed ?? '').split(/[\s,，、]+/)),
          source: undefined,
        }),
      },
      // A notice without an address is refused, so the rest of it goes along.
      'webhook.url': {
        of: ['webhook'],
        read: (hook: unknown) => (hook as Json | undefined)?.url ?? '',
        write: (url: string | undefined, get) => ({
          webhook: url ? { ...(get('webhook') as Json | undefined), url } : undefined,
        }),
      },
    },
    sheet,
  );
}
function orNothing(all: unknown) {
  const kept = many(all);
  return kept.length ? kept : undefined;
}
function ports(value: unknown) {
  return (
    String(value ?? '')
      .split(/[\s,，、]+/)
      .filter(Boolean)
      .join(',') || undefined
  );
}

/* ── What a rule looks at ─────────────────────────── */
function Where({ sheet, rule }: { sheet: Sheet; rule: Rule }) {
  const form = dressed(sheet);
  const trouble = [
    useGeoTrouble(sitesOf(rule), 'domain'),
    useGeoTrouble(many(rule.ip), 'ip'),
  ].filter(Boolean);
  return (
    <>
      <Form sheet={form} rows={SITES} />
      <Acts>
        <Act opens="geo">{L('选择 Geo 分类', 'Choose geo categories')}</Act>
      </Acts>
      <Geo
        site={sitesOf(rule)}
        ip={many(rule.ip)}
        put={(kind, all) =>
          kind === 'ip' ? form.put('ip', all.join(', ')) : form.put('domain', all.join('\n'))
        }
      />
      <Form sheet={form} rows={REST_OF_WHERE} />
      {trouble.map((text) => (
        <Note bad key={text}>
          {text}
        </Note>
      ))}
    </>
  );
}
function Who({ sheet, rule, shared }: { sheet: Sheet; rule: Rule; shared: boolean }) {
  const { data: people = [] } = usePeople();
  const { data: entries = [] } = useEntries();
  const { data } = useCore();
  const doors = entries.filter((e) => !e.nodeId);
  const known: [string, string][] = [
    ...doors.map((e): [string, string] => [e.tag, entryName(e)]),
    ...[...(data?.inboundTags ?? []), ...(data?.runningReverseTags ?? [])]
      .filter((t) => !doors.some((e) => e.tag === t) && t !== 'api')
      .filter((t) => !entries.some((e) => e.tag === t))
      .map((t): [string, string] => [t, t === 'dns_inbound' ? L('DNS 查询', 'DNS queries') : t]),
  ];
  return (
    <Form
      sheet={dressed(sheet)}
      rows={[
        [
          'user',
          'many',
          ['用户', 'Users'],
          [],
          null,
          withOwn(
            people.map((p) => [p.email, p.email]),
            rule.user,
          ),
          null,
          ['全部用户', 'All users'],
        ],
        ...(shared
          ? []
          : ([
              [
                'inboundTag',
                'many',
                ['入站', 'Inbound'],
                [],
                null,
                withOwn(known, rule.inboundTag),
                null,
                ['全部', 'All'],
              ],
            ] satisfies Rows)),
        ['sourceIP', 'text', ['来源 IP', 'Source IP'], '', null, ['任意 IP', 'Any IP']],
        ['sourcePort', 'text', ['来源端口', 'Source port'], '', null, ['全部', 'All']],
        [
          'vlessRoute',
          'text',
          ['VLESS 路由', 'VLESS route'],
          '',
          [
            '对应 UUID 第三段的数值，客户端可通过修改该值切换路由',
            'The number in the third group of the UUID. Clients can change it to switch routes.',
          ],
          ANY,
        ],
      ]}
    />
  );
}
function Rest({ sheet, rule }: { sheet: Sheet; rule: Rule }) {
  const rows: Rows = [
    [
      'protocol',
      'many',
      ['协议', 'Protocol'],
      [],
      ['需在入站中开启“流量嗅探”', 'Requires sniffing on the inbound'],
      withOwn(KINDS, rule.protocol),
      null,
      ['全部', 'All'],
    ],
    [
      'network',
      'pick',
      ['网络', 'Network'],
      '',
      null,
      [
        ['', ['TCP 和 UDP', 'TCP and UDP']],
        ['tcp', ['仅 TCP', 'TCP only']],
        ['udp', ['仅 UDP', 'UDP only']],
      ],
    ],
    [
      'attrs',
      'long',
      ['HTTP 属性', 'HTTP attributes'],
      '',
      [
        '每行一个，如 :method = GET，值支持正则表达式',
        'One per line, such as :method = GET. Values may be regular expressions.',
      ],
      ANY,
    ],
    ['localIP', 'text', ['本机 IP', 'Local IP'], '', null, ANY],
    ['localPort', 'text', ['本机端口', 'Local port'], '', null, ANY],
    [
      'process',
      'text',
      ['进程', 'Process'],
      '',
      [
        '进程名称或完整路径，self/ 表示面板，xray/ 表示内核',
        'Process name or full path. self/ is the panel and xray/ is the core.',
      ],
      ANY,
    ],
    ['localOS', 'many', ['操作系统', 'OS'], [], null, withOwn(SYSTEMS, rule.localOS), null, ANY],
  ];
  const form = dressed(sheet);
  return <Folds sheet={form} rows={rows} />;
}

/* ── Other servers ────────────────────────────────── */
function Share({
  on,
  tied,
  nodeIds,
  flip,
  put,
}: {
  on: boolean;
  /** It looks at entrances, and those are different on every server. */
  tied: boolean;
  nodeIds: number[];
  flip: (on: boolean) => void;
  put: (ids: number[]) => void;
}) {
  const { nodes } = useNodes();
  const { data } = useShared();
  if (!nodes.length) return null;
  const hash = data?.hash ?? '';
  const name = L('同步到其他服务器', 'Sync to other servers');
  const state = (id: number) => {
    const n = nodes.find((x) => x.id === id);
    if (!n) return '';
    const who = nodeName(n);
    if (n.routingError === 'unsupported') {
      return L(
        `${who}${post(who)}的面板版本过低，不支持规则同步`,
        `The panel on ${who} is too old to sync rules`,
      );
    }
    if (n.routingError === 'forbidden') {
      return L(
        `${who}${post(who)}的令牌没有修改规则的权限，请更换`,
        `The token for ${who} doesn’t allow changing rules. Replace it.`,
      );
    }
    if (n.routingError) {
      return L(
        `${who}${post(who)}拒绝了规则：${n.routingError}`,
        `${who} rejected the rules: ${n.routingError}`,
      );
    }
    if (isDown(n)) {
      return L(
        `${who}${post(who)}离线，恢复后自动同步`,
        `${who} is offline. Rules sync once it’s back.`,
      );
    }
    return n.routingHash === hash ? '' : L(`正在同步到${pre(who)}${who}`, `Syncing to ${who}`);
  };
  return (
    <Spec title={L('适用服务器', 'Servers')}>
      {tied ? (
        <Note>
          {L(
            '按入站匹配的规则仅适用于本机',
            'Rules that match an inbound apply to this server only',
          )}
        </Note>
      ) : (
        <div className="row">
          <span>
            {name}
            <small>
              {L(
                '目标服务器需有同名出站，否则同步会被拒绝',
                'The other server needs an outbound with the same name, or the sync is rejected',
              )}
            </small>
          </span>
          <Toggle label={name} on={on} onChange={flip} />
        </div>
      )}
      {on && (
        <>
          <Form
            sheet={{
              id: 'share',
              now: {},
              get: () => nodeIds.map(String),
              was: () => (data?.nodeIds ?? []).map(String),
              put: (_, ids) => put(many(ids).map(Number)),
              putAll: () => {},
              edit: () => {},
              problem: () => undefined,
            }}
            rows={[
              [
                'nodes',
                'many',
                ['目标服务器', 'Servers'],
                [],
                [
                  '所有同步规则都会发送到这些服务器，优先于其自身规则',
                  'All synced rules are sent to these servers and take priority over their own',
                ],
                nodes.map((n) => [String(n.id), same2(nodeName(n))] as const),
                null,
                ['未选择', 'None selected'],
              ],
            ]}
          />
          {nodeIds
            .map(state)
            .filter(Boolean)
            .map((text) => (
              <Note key={text}>{text}</Note>
            ))}
        </>
      )}
    </Spec>
  );
}

/* ── One that exists ──────────────────────────────── */
/** Writes to the rule and to the copy other servers hold in one go. */
function bothOf(core: Sheet<CoreDoc>, i: number): Sheet {
  const at = `xray.routing.rules.${i}`;
  const own = inside(core as Sheet, at);
  const twin = twinOf(core.now, rulesIn(core.now.xray)[i]);
  if (twin < 0) return own;
  const all = (values: Json) =>
    Object.fromEntries(
      Object.entries(values).flatMap(([key, value]) => [
        [`${at}.${key}`, value],
        [`shared.rules.${twin}.${key}`, value],
      ]),
    );
  return {
    ...own,
    put: (key, value) => core.putAll(`${at}.${key}`, all({ [key]: value })),
    putAll: (key, values) => core.putAll(`${at}.${key}`, all(values)),
  };
}
const toward = (x: Exit): Json => ({
  outboundTag: x.from === 'group' ? undefined : x.tag,
  balancerTag: x.from === 'group' ? x.tag : undefined,
});

function One({ core, net, i }: { core: Sheet<CoreDoc>; net: Net; i: number }) {
  const navigate = useNavigate();
  const press = usePress();
  const { data: entries = [] } = useEntries();
  const { nodes } = useNodes();
  const doc = core.now;
  const rule = rulesIn(doc.xray)[i];
  const all = ownRules(doc.xray);
  const at = all.findIndex((r) => r.i === i);
  const sheet = bothOf(core, i);
  const tag = targetOf(rule);
  const exit = net.byTag(tag);
  const on = rule.enabled !== false;
  const twin = twinOf(doc, rule);
  const name = ruleName(rule, (t) => nameByTag(entries, t));
  const problem = core.problem(`xray.routing.rules.${i}`);
  const say = !exit
    ? L('出站已不存在，该规则已跳过', 'The outbound no longer exists, so this rule is skipped')
    : !net.works({ ...rule, enabled: true })
      ? L('出站已停用，该规则已跳过', 'The outbound is disabled, so this rule is skipped')
      : '';

  const flip = () =>
    void press(
      'rule',
      (next) => switchRules(next, [i], !on),
      on
        ? L(`已停用${pre(name)}${name}`, `Disabled ${name}`)
        : L(`已启用${pre(name)}${name}`, `Enabled ${name}`),
    );
  const shift = async (by: -1 | 1) => {
    let to = i;
    const ok = await press(
      'rule',
      (next) => {
        to = moveRule(next, i, by);
      },
      by < 0 ? L('已上移', 'Moved up') : L('已下移', 'Moved down'),
    );
    if (ok) void navigate(`/network/rules/${to}`, { replace: true, state: { from: '/network' } });
  };
  const drop = async () => {
    const ok = await press(
      'rule',
      (next) => dropRules(next, [i]),
      L(`已删除${pre(name)}${name}`, `Deleted ${name}`),
    );
    if (ok) void navigate('/network', { replace: true });
  };
  const share = (to: boolean) =>
    core.edit('shared', (now: CoreDoc) => {
      const next = structuredClone(now);
      const mine = rulesIn(next.xray)[i];
      const place = twinOf(next, mine);
      if (to && place < 0) {
        // Kept in the order they run here.
        const seen = ownRules(next.xray).filter((r) => r.i < i && twinOf(next, r.rule) >= 0).length;
        next.shared.rules.splice(seen, 0, structuredClone(mine));
        if (!next.shared.nodeIds.length) next.shared.nodeIds = nodes.map((n) => n.id);
      } else if (!to && place >= 0) next.shared.rules.splice(place, 1);
      return next;
    });
  return (
    <Detail
      up="/network"
      title={name}
      body={
        <>
          <Lede>
            {commas([!on && L('已停用', 'Disabled'), goes(net, tag, { after: !on })])}
            {say && (
              <>
                <br />
                {say}
              </>
            )}
          </Lede>
          <Exits net={net} now={tag} pick={(x) => sheet.putAll('to', toward(x))} />
          {problem && <Note bad>{problem}</Note>}
        </>
      }
      acts={<Btn onPress={flip}>{on ? L('停用', 'Disable') : L('启用', 'Enable')}</Btn>}
    >
      <Spec title={L('基本', 'Basics')}>
        <Form
          sheet={sheet}
          rows={[
            [
              'comment',
              'text',
              ['名称', 'Name'],
              '',
              null,
              null,
              null,
              same2(ruleName({ ...rule, comment: '' }, (t) => nameByTag(entries, t))),
            ],
            TAG,
          ]}
        />
      </Spec>
      <Spec title={L('目标', 'Destination')}>
        <Where sheet={sheet} rule={rule} />
      </Spec>
      <Spec title={L('来源', 'Source')}>
        <Who sheet={sheet} rule={rule} shared={twin >= 0} />
      </Spec>
      <Spec title={L('其他条件', 'More conditions')}>
        <Rest sheet={sheet} rule={rule} />
      </Spec>
      <Share
        on={twin >= 0}
        tied={many(rule.inboundTag).length > 0}
        nodeIds={doc.shared.nodeIds}
        flip={share}
        put={(ids) => core.put('shared.nodeIds', ids)}
      />
      <Spec title={L('命中通知（Webhook）', 'Webhook on match')}>
        <Form sheet={dressed(sheet)} rows={HOOK} />
      </Spec>
      <Acts foot>
        {at > 0 && <Act onPress={() => void shift(-1)}>{L('上移', 'Move up')}</Act>}
        {at < all.length - 1 && <Act onPress={() => void shift(1)}>{L('下移', 'Move down')}</Act>}
        <Act tone="bad" onPress={() => void drop()}>
          {L('删除', 'Delete')}
        </Act>
      </Acts>
    </Detail>
  );
}

/* ── Everything else ──────────────────────────────── */
function Remaining({ core, net }: { core: Sheet<CoreDoc>; net: Net }) {
  const x = net.rest;
  const pick = (to: Exit) =>
    core.edit('rest', (now: CoreDoc) => {
      const next = structuredClone(now);
      sendRest(
        next,
        { tag: to.tag, group: to.from === 'group' },
        to.from === 'own' && !net.restFixed,
      );
      return next;
    });
  return (
    <Detail
      up="/network"
      title={L('默认规则', 'Default rule')}
      body={
        <>
          <Lede>
            {goes(net, x?.tag ?? '')}
            <br />
            {L('用于未匹配任何规则的流量', 'For traffic that matches no rule')}
          </Lede>
          <Exits net={net} now={x?.tag ?? ''} pick={pick} which={(e) => e.from !== 'back'} />
        </>
      }
    >
      <Spec title={L('域名解析', 'Domain resolution')}>
        <Form sheet={coreSheet(core)} rows={LEAVING.slice(0, 5)} />
      </Spec>
    </Detail>
  );
}

/* ── A new one ────────────────────────────────────── */
const KINDS_OF_SITES: [Pair, Json][] = [
  [['AI 服务', 'AI services'], { domain: ['geosite:category-ai-!cn'] }],
  [['流媒体', 'Streaming'], { domain: ['geosite:netflix', 'geosite:disney', 'geosite:spotify'] }],
  [['广告', 'Ads'], { domain: ['geosite:category-ads-all'] }],
  [['中国网站', 'Sites in China'], { domain: ['geosite:cn'], ip: ['geoip:cn'] }],
];
/** What was typed as one matcher: an address goes with the IPs, a bare site brings its subdomains. */
export function matcherOf(text: string): { site?: string; ip?: string } {
  const typed = text.trim();
  if (/^(geoip|ext-ip):/i.test(typed)) return { ip: typed };
  if (/^(domain|full|regexp|keyword|dotless|geosite|ext|ext-domain|ext-site):/i.test(typed)) {
    return { site: typed };
  }
  if (isIp(typed.replace(/^!/, '').replace(/\/\d+$/, ''))) return { ip: typed };
  const { host } = askedFor(typed);
  if (!host) return {};
  return isIp(host) ? { ip: host } : { site: `domain:${host}` };
}
interface Making {
  typed: string;
  rule: Rule;
  shared: boolean;
  nodeIds: number[];
}
function New({ core, net }: { core: Sheet<CoreDoc>; net: Net }) {
  const navigate = useNavigate();
  const press = usePress();
  const { nodes } = useNodes();
  const { data: entries = [] } = useEntries();
  const first = net.exits.find((x) => x.from === 'own' && x.id !== net.rest?.id && net.runs(x));
  const { sheet, setProblems } = useBlank<Making>(() => ({
    typed: '',
    rule: { ...toward(first ?? net.exits[0]) },
    shared: false,
    nodeIds: core.now.shared.nodeIds,
  }));
  const { typed, rule, shared, nodeIds } = sheet.now;
  const own = inside(sheet as Sheet, 'rule');
  const tag = targetOf(rule);
  const kindOn = KINDS_OF_SITES.findIndex(
    ([, wants]) =>
      same(sitesOf(rule), wants.domain) && same(many(rule.ip), (wants.ip as string[]) ?? []),
  );
  const type = (text: string) => {
    const { site, ip } = matcherOf(text);
    sheet.putAll('typed', {
      typed: text,
      'rule.domain': site ? [site] : undefined,
      'rule.ip': ip ? [ip] : undefined,
    });
  };
  const empty = asksNothing(rule);
  const add = async () => {
    const ready = Object.fromEntries(
      Object.entries(rule).filter(([, value]) => value !== undefined),
    ) as Rule;
    const tags = rulesIn(core.now.xray).map((r) => String(r.ruleTag ?? ''));
    const checked = await act('rule', async () => {
      const bad = { ...(await patternTroubles(patternsOf(ready))), ...ruleTroubles(ready, tags) };
      setProblems(under('rule', bad));
      if (Object.keys(bad).length) throw new Error(marked(Object.keys(bad).length));
    });
    if (!checked.ok) return;
    const name = ruleName(ready, (t) => nameByTag(entries, t));
    const ok = await press(
      'rule',
      (doc) => {
        addRules(doc, [ready]);
        if (!shared) return;
        const at = ownRules(doc.xray).at(-1);
        if (at) doc.shared.rules.push(structuredClone(at.rule));
        doc.shared.nodeIds = nodeIds;
      },
      L(`已添加${pre(name)}${name}`, `Added ${name}`),
    );
    if (ok) void navigate('/network', { replace: true });
  };
  return (
    <Detail
      up="/network"
      title={L('添加规则', 'Add rule')}
      body={
        <>
          <Lede>
            {L('匹配 ', 'Match ')}
            <input
              className="ask"
              data-first
              // eslint-disable-next-line jsx-a11y/no-autofocus
              autoFocus
              value={typed}
              placeholder={L('域名或 IP', 'a domain or an IP')}
              aria-label={L('域名或 IP', 'Domain or IP')}
              inputMode="url"
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => type(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing && !empty) void add();
              }}
            />
            {comma()}
            {goes(net, tag, { after: true })}
          </Lede>
          <Exits net={net} now={tag} pick={(x) => own.putAll('to', toward(x))} />
        </>
      }
      acts={
        <>
          <Btn main off={empty || !tag} onPress={() => void add()}>
            {L('添加', 'Add')}
          </Btn>
          {rulesIn(core.now.xray).length > 0 && (
            <span className="dim">
              {L('新规则排在最后，按顺序匹配', 'Added last. Rules are matched in order.')}
            </span>
          )}
        </>
      }
    >
      <Spec title={L('目标', 'Destination')}>
        <div className="chips" role="group" aria-label={L('预设分类', 'Preset categories')}>
          {KINDS_OF_SITES.map(([name, wants], i) => (
            <Chip
              key={name[0]}
              on={i === kindOn}
              onPress={() =>
                sheet.putAll('typed', {
                  typed: '',
                  'rule.domain': i === kindOn ? undefined : wants.domain,
                  'rule.ip': i === kindOn ? undefined : wants.ip,
                })
              }
            >
              {T(name)}
            </Chip>
          ))}
        </div>
        <Where sheet={own} rule={rule} />
      </Spec>
      <Spec title={L('来源', 'Source')}>
        <Who sheet={own} rule={rule} shared={shared} />
      </Spec>
      <Spec title={L('其他条件', 'More conditions')}>
        <Rest sheet={own} rule={rule} />
      </Spec>
      <Share
        on={shared}
        tied={many(rule.inboundTag).length > 0}
        nodeIds={nodeIds}
        flip={(on) => {
          sheet.put('shared', on);
          if (on && !nodeIds.length)
            sheet.put(
              'nodeIds',
              nodes.map((n) => n.id),
            );
        }}
        put={(ids) => sheet.put('nodeIds', ids)}
      />
    </Detail>
  );
}
function Chip({
  on,
  onPress,
  children,
}: {
  on: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" className="chip" aria-pressed={on} onClick={onPress}>
      {children}
    </button>
  );
}

export function RulePage() {
  const { i = '' } = useParams();
  const core = useCoreSheet();
  const outside = useOutside();
  if (!core) return <main aria-busy="true" />;
  const net = netOf(core.now.xray, outside);
  if (i === 'new') return <New core={core} net={net} />;
  if (i === 'rest') return <Remaining core={core} net={net} />;
  const known = ownRules(core.now.xray).some((r) => String(r.i) === i);
  if (known) return <One key={i} core={core} net={net} i={Number(i)} />;
  return (
    <Detail
      up="/network"
      title={L('规则不存在', 'Rule not found')}
      body={<Lede>{L('可能已被删除', 'It may have been deleted')}</Lede>}
    />
  );
}
