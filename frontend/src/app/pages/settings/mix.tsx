import { HOW } from '../../data/exits';
import { bodyOf, isWatching, newMix, useMixes, useMixSheet } from '../../data/mixes';
import type { Mix } from '../../data/mixes';
import { doorName, useDoors } from '../../data/people';
import type { Door } from '../../data/people';
import { settingSheet, useSettingsSheet } from '../../data/settings';
import { Form, Several } from '../../ui/form';
import type { Option, Row, Rows } from '../../ui/form';
import { count, join, L, list, NB, T } from '../../ui/lang';
import type { Pair } from '../../ui/lang';
import { Lede, Note, Spec, Void, Word } from '../../ui/parts';
import { same } from '../../ui/path';
import { Detail } from '../../ui/shell';

/** These have no JSON form, so an app could never be offered them here. */
const LEFT_OUT = new Set(['amneziawg', 'tuic', 'mtproto']);
const capital = (text: string) => text.replace(/^./, (c) => c.toUpperCase());
const HOWS: Option[] = (['leastPing', 'leastLoad', 'roundRobin', 'random'] as const).map((how) => [
  how,
  [HOW[how][0], capital(HOW[how][1])],
]);
const SAME: Pair = ['使用默认设置', 'Use the defaults'];
const watching: Row[6] = ['strategy', (how: Mix['strategy']) => isWatching({ strategy: how })];

const rowsOf = (doors: Door[]) => (): Rows => [
  ['remark', 'text', ['名称', 'Name'], '', null, ['显示在客户端中', 'Shown in clients']],
  ['strategy', 'pick', ['策略', 'Strategy'], 'leastPing', null, HOWS],
  [
    'inboundIds',
    'many',
    ['入站', 'Inbounds'],
    null,
    null,
    doors.map((d): Option => [d.id, [doorName(d), doorName(d)]]),
    null,
    ['未选择', 'None selected'],
  ],
  [
    'sortOrder',
    'num',
    ['排序', 'Position'],
    null,
    [
      '与入站共同排序，相同时排在入站之后',
      'Sorted together with inbounds. Ties go after the inbound.',
    ],
  ],
  ['enabled', 'sw', ['启用', 'Enabled'], true],
];
const restOf =
  (doors: Door[]) =>
  (m: Mix): Rows => [
    ...(m.strategy === 'leastLoad' && m.inboundIds.length > 1
      ? m.inboundIds.map((id, i): Row => {
          const door = doors.find((d) => d.id === id);
          const name = door ? doorName(door) : `#${id}`;
          return [
            `weights.w${id}`,
            'num',
            [`“${name}”的权重`, `Weight of “${name}”`],
            '',
            i ? null : ['值越小，优先级越高', 'Lower is preferred'],
            ['1', '1'],
          ];
        })
      : []),
    ['url', 'text', ['测试地址', 'Test URL'], '', null, SAME, watching],
    ['every', 'num.sec', ['测试间隔', 'Test interval'], '', null, SAME, watching],
    ['sampling', 'num.times', ['采样次数', 'Samples'], '', null, SAME, watching],
  ];

/** How every group that compares entrances does it, unless it says otherwise itself. */
const PROBING: Rows = [
  [
    'subJsonObservatory.url',
    'text',
    ['测试地址', 'Test URL'],
    null,
    ['客户端将通过每个入站访问该地址', 'Clients request it through every inbound'],
  ],
  ['subJsonObservatory.every', 'num.sec', ['测试间隔', 'Test interval'], null],
  ['subJsonObservatory.sampling', 'num.times', ['采样次数', 'Samples'], null],
  ['subJsonObservatory.timeout', 'num.sec', ['超时时间', 'Timeout'], null],
  [
    'subJsonObservatory.connectivity',
    'text',
    ['联网检测地址', 'Connectivity check URL'],
    null,
    ['该地址无法访问时，不计为入站故障', 'If it’s unreachable, inbounds aren’t counted as failed'],
    ['关闭', 'Off'],
  ],
  [
    'subJsonObservatory.method',
    'pick',
    ['请求方法', 'Request method'],
    null,
    null,
    [
      ['HEAD', ['HEAD', 'HEAD']],
      ['GET', ['GET', 'GET']],
    ],
  ],
];

/** What the server found that would keep entrances, or all of it, out of the subscription. */
function troublesOf(m: Mix, doors: Door[]): { text: string; bad?: boolean }[] {
  const named = (ids: number[] = []) =>
    list(
      ids.map((id) => {
        const door = doors.find((d) => d.id === id);
        return door ? L(`“${doorName(door)}”`, `“${doorName(door)}”`) : `#${id}`;
      }),
    );
  return (m.problems ?? []).map(({ code, inboundIds }) => {
    const who = named(inboundIds);
    switch (code) {
      case 'no_members':
        return {
          text: L(
            '没有可用的入站，订阅中不包含此项',
            'No usable inbounds, so it’s left out of the subscription',
          ),
          bad: true,
        };
      case 'unknown_inbound':
        return { text: L(`${who}已删除`, `${who} no longer exists`) };
      case 'disabled_inbound':
        return { text: L(`${who}已停用，不会被选中`, `${who} is disabled and won’t be used`) };
      case 'json_incapable_protocol':
        return {
          text: L(`${who}的协议不支持 JSON 订阅`, `${who} can’t be used in JSON subscriptions`),
        };
      case 'inbound_without_clients':
        return { text: L(`${who}暂无用户`, `${who} has no users`) };
      case 'hosts_excluded_from_json':
        return {
          text: L(
            `${who}的对外地址均不包含在 JSON 订阅中`,
            `${who} keeps its public addresses out of JSON subscriptions`,
          ),
        };
      case 'invalid_observatory_destination':
        return {
          text: L('测试地址无效，将使用默认设置', 'Invalid test URL. The default is used.'),
        };
      case 'invalid_observatory_interval':
        return {
          text: L('测试间隔无效，将使用默认设置', 'Invalid test interval. The default is used.'),
        };
      case 'invalid_observatory_sampling':
        return {
          text: L(
            '采样次数无效，将使用默认设置',
            'Invalid number of samples. The default is used.',
          ),
        };
      case 'invalid_observatory_timing':
        return {
          text: L(
            '测试间隔过长或采样次数过多，将使用默认设置',
            'The interval is too long for that many samples. The defaults are used.',
          ),
        };
    }
  });
}

export function MixPage() {
  const { isError } = useMixes();
  const sheet = useMixSheet();
  const raw = useSettingsSheet();
  const { doors: all } = useDoors();
  if (!sheet || !raw) {
    return isError ? (
      <Detail
        up="/settings/sub"
        title={L('加载失败', 'Loading failed')}
        body={
          <Lede>
            {L('面板无响应，请稍后重试', 'The panel isn’t responding. Try again in a moment.')}
          </Lede>
        }
      />
    ) : (
      <main aria-busy="true" />
    );
  }
  const settings = settingSheet(raw);
  const { mixes } = sheet.now;
  const picked = new Set(mixes.flatMap((m) => m.inboundIds));
  const doors = all.filter(
    (d) => (!LEFT_OUT.has(d.protocol ?? '') && d.enable !== false) || picked.has(d.id),
  );
  const saved = (sheet.was('mixes') as Mix[] | undefined) ?? [];
  const isSaved = (m: Mix) => {
    const old = saved.find((s) => s.id === m.id && m.id !== undefined);
    return Boolean(old && same(bodyOf(old), bodyOf(m)));
  };
  return (
    <Detail
      up="/settings/sub"
      title={L('订阅负载均衡', 'Subscription load balancing')}
      body={
        <Lede>
          {settings.get('subJsonEnable') ? (
            L(
              '每个负载均衡在订阅中显示为一条线路，由客户端选择最佳入站',
              'Each balancer shows up as one configuration, and clients pick the best inbound',
            )
          ) : (
            <>
              {L('仅支持 JSON 订阅，请先开启', 'JSON subscriptions only. First turn on the ')}
              <Word to="/settings/sub?at=subJsonEnable">{L('JSON 订阅', 'JSON subscription')}</Word>
            </>
          )}
        </Lede>
      }
    >
      <Spec title={L('负载均衡', 'Balancers')}>
        <Several<Mix>
          sheet={sheet as never}
          at="mixes"
          rows={rowsOf(doors)}
          rest={restOf(doors)}
          name={(m) => m.remark}
          note={(m) => (
            <>
              {join(
                T(HOW[m.strategy]),
                L(`${m.inboundIds.length}${NB}个入站`, count(m.inboundIds.length, 'inbound')),
                !m.enabled && L('已停用', 'disabled'),
              )}
              {m.enabled &&
                isSaved(m) &&
                troublesOf(m, all).map(({ text, bad }) => (
                  <span key={text} className={bad ? 'bad' : undefined}>
                    <br />
                    {text}
                  </span>
                ))}
            </>
          )}
          make={() =>
            newMix(
              doors.filter((d) => d.enable !== false).map((d) => d.id),
              mixes.length ? '' : L('自动选择', 'Automatic'),
            )
          }
          add={mixes.length ? L('添加负载均衡', 'Add balancer') : L('添加负载均衡', 'Add balancer')}
          empty={<Void>{L('暂无负载均衡', 'No balancers')}</Void>}
        />
        {Boolean(settings.get('subJsonEnable')) && (
          <Note>{L('仅支持 JSON 订阅', 'JSON subscriptions only')}</Note>
        )}
      </Spec>
      {(mixes.some(isWatching) || Boolean(raw.now.subJsonObservatory)) && (
        <Spec title={L('默认测试设置', 'Default test settings')}>
          <Form sheet={settings} rows={PROBING} />
        </Spec>
      )}
    </Detail>
  );
}
