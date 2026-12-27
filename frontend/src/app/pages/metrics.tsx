import { useMemo } from 'react';

import { useCoreSheet, useMetricsState, useProbes } from '../data/core';
import type { Probe } from '../data/core';
import { gridOf, RANGES, useHistory } from '../data/server';
import type { Metric, Range } from '../data/server';
import { Chart, Tile } from '../ui/chart';
import { ago, size, whole } from '../ui/format';
import { Form } from '../ui/form';
import { L, NB, T } from '../ui/lang';
import { Fact, Facts, Label, Lede, Mini, Spec, Void, Word } from '../ui/parts';
import { BYTES } from '../ui/series';
import { Detail } from '../ui/shell';
import { store } from '../ui/store';
import { METRICS_ROW } from './prefs/core';

const INSIDE = {
  heap: { name: ['内存占用', 'Allocated'], keys: ['xrAlloc'], show: size, grain: () => BYTES },
  sys: { name: ['系统分配', 'Reserved'], keys: ['xrSys'], show: size, grain: () => BYTES },
  objects: { name: ['堆对象', 'Heap objects'], keys: ['xrHeapObjects'], show: whole },
  gc: { name: ['GC 次数', 'GC runs'], keys: ['xrNumGC'], show: whole },
  pause: {
    name: ['GC 停顿', 'GC pause'],
    keys: ['xrPauseNs'],
    show: (n) =>
      n >= 1e6 ? [(n / 1e6).toFixed(2), 'ms'] : [(n / 1e3).toFixed(n >= 1e5 ? 0 : 1), 'µs'],
    grain: () => [1000, 1000],
  },
} satisfies Record<string, Metric>;
type Inner = keyof typeof INSIDE;
const LATENCY: Metric = {
  name: ['延迟', 'Latency'],
  keys: [''],
  show: (n) => [String(Math.round(n)), 'ms'],
};
const seen = store<{ metric: Inner; tag: string; range: Range }>({
  metric: 'heap',
  tag: '',
  range: 'live',
});
const WHERE = '/server/xrayMetricsHistory';

const last = (values: (number | null)[] | undefined) =>
  values?.reduce<number | null>((found, v) => v ?? found, null) ?? null;

function One({ id }: { id: Inner }) {
  const metric: Metric = INSIDE[id];
  const on = seen.use((now) => now.metric === id && !now.tag);
  const { data } = useHistory(WHERE, metric, 2);
  const track = useMemo(() => data && gridOf(id, data, 2), [data, id]);
  const now = last(track?.a);
  return (
    <Tile
      name={T(metric.name)}
      value={now === null ? ['—', ''] : metric.show(now)}
      on={on}
      onPress={() => seen.set({ metric: id, tag: '' })}
      picture={<Mini values={track?.a ?? []} />}
    />
  );
}

function Curve({ probe }: { probe?: Probe }) {
  const { metric, range } = seen.use((now) => now);
  const def: Metric = probe ? LATENCY : INSIDE[metric];
  const { step } = RANGES[range];
  const own = useHistory(WHERE, def, step, !probe);
  const tag = useHistory(
    '/server/xrayObservatoryHistory',
    { ...LATENCY, keys: [encodeURIComponent(probe?.tag ?? '')] },
    step,
    Boolean(probe),
  );
  const { data } = probe ? tag : own;
  const track = useMemo(
    () =>
      data
        ? gridOf(`${probe?.tag ?? metric}/${range}`, data, step, { live: range === 'live' })
        : null,
    [data, probe?.tag, metric, range, step],
  );
  return (
    <Chart
      metric={probe ? { ...LATENCY, name: [`${probe.tag} 的延迟`, `${probe.tag} latency`] } : def}
      track={track}
      now={[probe ? probe.delay : last(track?.a)]}
      range={range}
      onRange={(r) => seen.set({ range: r })}
      more={
        probe && (
          <Word onPress={() => seen.set({ tag: '' })}>{L('返回内存', 'Back to memory')}</Word>
        )
      }
    />
  );
}

export function Metrics() {
  const { tag } = seen.use((now) => now);
  const { data: state } = useMetricsState();
  const probes = useProbes();
  const sheet = useCoreSheet();
  const probe = probes.find((p) => p.tag === tag);
  const off = state && !state.enabled;
  return (
    <Detail
      up="/"
      title={L('Xray 运行指标', 'Xray metrics')}
      body={
        <Lede>
          {off
            ? L('请先设置指标端点', 'Set the metrics endpoint first')
            : L('内存、垃圾回收与健康检查', 'Memory, garbage collection and health checks')}
        </Lede>
      }
      chart={off ? undefined : <Curve probe={probe} />}
    >
      {!off && (
        <div className="vitals five">
          {(Object.keys(INSIDE) as Inner[]).map((id) => (
            <One key={id} id={id} />
          ))}
        </div>
      )}
      <Spec title={L('健康检查', 'Health checks')}>
        {!probes.length && (
          <Void>
            {L(
              '暂无健康检查，使用“最低延迟”策略的负载均衡会定期检查出站',
              'No health checks. Balancers that use the lowest latency check their outbounds regularly.',
            )}
          </Void>
        )}
        {probes.map((p) => (
          <div className="row" key={p.tag}>
            <Label
              name={p.tag}
              note={L(`${ago(p.lastTryTime * 1000)}检查`, `Checked ${ago(p.lastTryTime * 1000)}`)}
            />
            {p.alive ? (
              <Word onPress={() => seen.set({ tag: p.tag })}>
                {p.delay}
                {NB}
                ms
              </Word>
            ) : (
              <span className="val bad">{L('不可用', 'Unavailable')}</span>
            )}
          </div>
        ))}
      </Spec>
      <Spec title={L('数据来源', 'Source')}>
        {sheet && <Form sheet={METRICS_ROW.sheet(sheet)} rows={METRICS_ROW.rows} />}
        {state?.reason && off && (
          <Facts>
            <Fact name={L('原因', 'Reason')} wide>
              {state.reason}
            </Fact>
          </Facts>
        )}
      </Spec>
    </Detail>
  );
}
