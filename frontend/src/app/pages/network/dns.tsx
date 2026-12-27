import { useCoreSheet } from '../../data/core';
import type { CoreDoc } from '../../data/core';
import {
  addressOf,
  dnsNow,
  dnsSheet,
  FRESH,
  hasOwnPort,
  hosts,
  poolSheet,
  POOLS,
  RESOLVERS,
  serverSheet,
} from '../../data/dns';
import type { DnsServer, Pool, Resolver } from '../../data/dns';
import { Slot, term } from '../../ui/choose';
import type { Choice, Term } from '../../ui/choose';
import { Folds, Form, Several } from '../../ui/form';
import type { Option, Rows } from '../../ui/form';
import { join, L, NB, sentence, T } from '../../ui/lang';
import type { Pair } from '../../ui/lang';
import { shaped, words } from '../../ui/lens';
import { commas, Lede, Note, Spec, Word } from '../../ui/parts';
import type { Sheet } from '../../ui/sheet';
import { Detail } from '../../ui/shell';
import { MUST } from '../entry/rows';

const FAMILY: Term<string>[] = [
  ['UseIP', ['IPv4 和 IPv6', 'IPv4 and IPv6']],
  ['UseIPv4', ['仅 IPv4', 'IPv4 only']],
  ['UseIPv6', ['仅 IPv6', 'IPv6 only']],
  ['UseSystem', ['与系统一致', 'Same as the system']],
];
const AS_REST: Pair = ['使用全局设置', 'Same as global'];
const YES_NO: Option[] = [
  ['', AS_REST],
  [true, ['是', 'Yes']],
  [false, ['否', 'No']],
];

const SERVER: Rows = [
  [
    'address',
    'text',
    ['地址', 'Address'],
    '',
    [
      'IP，或以 https://、tcp://、quic+local:// 开头的地址',
      'An IP, or an address starting with https://, tcp:// or quic+local://',
    ],
    MUST,
  ],
  ['port', 'num', ['端口', 'Port'], 53, null, null, ['address', (v: string) => !hasOwnPort(v)]],
  ['domains', 'text', ['匹配域名', 'Domains'], '', null, ['全部域名', 'All domains']],
];
const serverMore = (scripted: boolean): Rows => [
  ['expectedIPs', 'text', ['期望 IP', 'Expected IPs'], '', null, ['不限', 'Any']],
  ['unexpectedIPs', 'text', ['排除 IP', 'Rejected IPs'], '', null, ['无', 'None']],
  [
    'skipFallback',
    'sw',
    ['跳过回退', 'Skip fallback'],
    false,
    ['其他服务器无结果时，不使用该服务器', 'Not used when other servers return nothing'],
  ],
  [
    'finalQuery',
    'sw',
    ['最终查询', 'Final query'],
    false,
    ['该服务器无结果时，停止查询', 'Stops here even if this server returns nothing'],
  ],
  ['queryStrategy', 'pick', ['查询策略', 'Query strategy'], '', null, [['', AS_REST], ...FAMILY]],
  ['clientIP', 'text', ['客户端 IP（ECS）', 'Client IP (ECS)'], '', null, AS_REST],
  ['disableCache', 'pick', ['禁用缓存', 'Disable cache'], '', null, YES_NO],
  ['serveStale', 'pick', ['使用过期缓存', 'Serve stale results'], '', null, YES_NO],
  ['serveExpiredTTL', 'num.sec', ['过期缓存有效期', 'Stale result lifetime'], '', null, AS_REST],
  ['timeoutMs', 'num.ms', ['超时时间', 'Timeout'], 4000],
  ['tag', 'text', ['标签', 'Tag'], '', null, ['未设置', 'Not set']],
  scripted && [
    'id',
    'text',
    ['编号，供脚本引用该服务器', 'ID the script uses to refer to this server'],
    '',
  ],
];
/** The core also takes the older name for the first of these. */
const LISTS = { domains: words(), expectedIPs: words(), unexpectedIPs: words() };

const NOTHING: Pair = ['未设置', 'Not set'];
const more = (at: Sheet): Rows => [
  ['clientIp', 'text', ['客户端 IP（ECS）', 'Client IP (ECS)'], '', null, ['未设置', 'Not set']],
  ['disableCache', 'sw', ['禁用缓存', 'Disable cache'], false],
  [
    'serveStale',
    'sw',
    ['使用过期缓存，并在后台刷新', 'Serve stale results while refreshing'],
    false,
  ],
  [
    'serveExpiredTTL',
    'num.sec',
    ['过期缓存有效期', 'Stale result lifetime'],
    '',
    null,
    ['不限', 'No limit'],
    'serveStale',
  ],
  ['disableFallback', 'sw', ['禁用回退', 'Disable fallback'], false],
  [
    'disableFallbackIfMatch',
    'sw',
    ['匹配域名后禁用回退', 'Disable fallback on domain match'],
    false,
  ],
  ['enableParallelQuery', 'sw', ['并行查询', 'Query in parallel'], false],
  ['useSystemHosts', 'sw', ['使用系统 hosts 文件', 'Use the system hosts file'], false],
  [
    'tag',
    'text',
    ['标签', 'Tag'],
    at.get('') ? '' : FRESH.tag,
    ['用于在路由规则中匹配 DNS 查询', 'Used by routing rules to match these queries'],
    NOTHING,
  ],
  [
    'script',
    'text',
    ['Lua 脚本', 'Lua script'],
    '',
    at.get('script')
      ? [
          '所有查询由脚本处理，脚本无效时 Xray 无法启动',
          'The script handles every query. Xray won’t start if it’s invalid.',
        ]
      : null,
    NOTHING,
  ],
];

const nameOf = (r: Resolver) => T(r.name);
export function Dns() {
  const sheet = useCoreSheet();
  return sheet ? <Resolving sheet={sheet} /> : <main aria-busy="true" />;
}
function Resolving({ sheet }: { sheet: Sheet<CoreDoc> }) {
  const at = shaped(dnsSheet(sheet), { hosts });
  const fake = shaped(sheet as Sheet, POOLS);
  const { servers, known, plain } = dnsNow(sheet.now.xray);
  const n = servers.length;
  const choices = (): Choice[] => {
    const some = (safe: boolean) =>
      RESOLVERS.filter((r) => r.safe === safe).map((r) => ({
        label: `${nameOf(r)}${r.also ? ` · ${T(r.also)}` : ''}`,
        on: r === known,
        run: () => at.put('servers', r.servers),
      }));
    return [
      { note: L('加密', 'Encrypted') },
      ...some(true),
      { note: L('未加密', 'Not encrypted') },
      ...some(false),
      { note: L('系统', 'System') },
      {
        label: L('系统默认', 'System default'),
        on: !n,
        run: () =>
          sheet.edit(
            'xray.dns',
            (now: CoreDoc) => {
              const { dns: _dns, fakedns: _fake, ...xray } = now.xray;
              return { ...now, xray } as CoreDoc;
            },
            ['xray.dns', 'xray.fakedns'],
          ),
      },
    ];
  };
  const label = !n
    ? L('系统默认', 'system default')
    : known
      ? `${nameOf(known)}${known.safe ? L('（加密）', ' (encrypted)') : ''}`
      : L(`自定义（${n}${NB}台）`, `custom (${n})`);
  const family = term(
    'family',
    L('查询策略', 'Query strategy'),
    String(at.get('queryStrategy') ?? 'UseIP'),
    FAMILY,
    (value) => at.put('queryStrategy', value),
  );
  const remarks = [
    known?.also && T(known.also),
    plain > 0 &&
      L(
        `${plain < n ? `${plain}${NB}台服务器` : ''}未加密，查询内容可能被监听`,
        `${plain < n ? `${plain} ${plain === 1 ? 'server isn’t' : 'servers aren’t'}` : 'not'} encrypted, so queries can be read in transit`,
      ),
  ].filter(Boolean);
  const pools = (fake.get('pools') ?? []) as Pool[];
  return (
    <Detail
      up="/network"
      title="DNS"
      body={
        <>
          <Lede>
            {commas([
              <>
                {L('服务器', 'Server')} <Word opens="resolver">{label}</Word>
              </>,
              n > 0 && (
                <>
                  {L('查询', 'queries')} {family.word}
                </>
              ),
            ])}
            {remarks.length > 0 && (
              <>
                <br />
                {sentence(join(...remarks))}
              </>
            )}
          </Lede>
          <Slot of="resolver" label={L('DNS 服务器', 'DNS server')} choices={choices} />
          {family.slot}
        </>
      }
    >
      <Spec title={L('DNS 服务器', 'DNS servers')}>
        <Several<DnsServer>
          sheet={at}
          at="servers"
          order
          rows={() => SERVER}
          rest={() => serverMore(Boolean(at.get('script')))}
          dress={(own) => shaped(serverSheet(own), LISTS)}
          name={addressOf}
          note={(s) => {
            const only = typeof s === 'object' ? ((s?.domains ?? []) as string[]) : [];
            return [
              only.length > 0 && L(`仅用于 ${only.join('、')}`, `Only for ${only.join(', ')}`),
              /\+local/i.test(addressOf(s)) && L('不经过路由规则', 'bypasses routing rules'),
            ]
              .filter(Boolean)
              .join(L('，', ', '));
          }}
          make={() => ''}
          add={L('添加服务器', 'Add server')}
          empty={<Note>{L('未添加时使用系统 DNS', 'Without one, the system DNS is used')}</Note>}
        />
      </Spec>
      <Spec title={L('静态解析（hosts）', 'Static hosts')}>
        <Form
          sheet={at}
          rows={[
            [
              'hosts',
              'long',
              ['域名与 IP', 'Domain and IP'],
              '',
              ['每行一条，可填写多个 IP', 'One per line, with one or more IPs'],
              ['example.com 203.0.113.9', 'example.com 203.0.113.9'],
            ],
          ]}
        />
      </Spec>
      <Spec title={L('FakeDNS', 'FakeDNS')}>
        <Several<Pool>
          sheet={fake}
          at="pools"
          dress={(_, i) => poolSheet(fake, i)}
          rows={() => [
            ['ipPool', 'text', ['IP 池', 'IP pool'], '', null, MUST],
            ['poolSize', 'num.each', ['池大小', 'Pool size'], 65535],
          ]}
          name={(p) => p.ipPool}
          make={() => ({ ipPool: '198.18.0.0/15', poolSize: 65535 })}
          add={pools.length ? L('添加 IP 池', 'Add IP pool') : L('启用', 'Enable')}
          empty={
            <Note>
              {L(
                '向客户端返回虚拟 IP，连接时还原为域名进行路由',
                'Returns virtual IPs to clients and restores the domain for routing',
              )}
            </Note>
          }
        />
      </Spec>
      <Spec title={L('其他', 'More')}>
        <Folds sheet={at} rows={more(at)} />
      </Spec>
    </Detail>
  );
}
