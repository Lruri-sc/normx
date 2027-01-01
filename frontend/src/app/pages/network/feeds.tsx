import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router';

import { act } from '../../api';
import { useCoreSheet } from '../../data/core';
import {
  feedName,
  hasFailed,
  newFeed,
  peekFeed,
  updateFeeds,
  useFeeds,
  useFeedSheet,
} from '../../data/feeds';
import type { Feed } from '../../data/feeds';
import { exitName, netOf, useOutside } from '../../data/exits';
import { plain } from '../../reason';
import { Several } from '../../ui/form';
import type { Rows } from '../../ui/form';
import { ago, clock } from '../../ui/format';
import { count, join, L, list, NB, post, pre, sentence } from '../../ui/lang';
import { shaped } from '../../ui/lens';
import type { Shapes } from '../../ui/lens';
import { Act, Lede, Line, Note, Spec, Void } from '../../ui/parts';
import { Detail } from '../../ui/shell';
import { tell, view } from '../../ui/view';

/** Kept in seconds, read in minutes. */
export const FEED_SHAPES: Shapes = {
  updateInterval: { read: (v) => Number(v) / 60, write: (v) => Math.round(Number(v) * 60) },
};
export const FEED: Rows = [
  ['url', 'text', ['订阅地址', 'Subscription URL'], '', null, ['必填', 'Required']],
  ['remark', 'text', ['名称', 'Name'], '', null, ['自动，取自地址', 'Automatic, from the URL']],
  [
    'tagPrefix',
    'text',
    ['出站名称前缀', 'Outbound name prefix'],
    '',
    ['添加到该订阅所有出站的名称前', 'Added to the name of every outbound in this subscription'],
    ['自动，如 sub1-', 'Automatic, such as sub1-'],
  ],
  ['updateInterval', 'num.min', ['更新间隔', 'Update interval'], 10],
];
export const FEED_MORE: Rows = [
  [
    'prepend',
    'sw',
    ['设为默认出站', 'Use as the default outbound'],
    false,
    [
      '未匹配规则的流量使用该订阅的第一个出站',
      'Unmatched traffic uses the first outbound in this subscription',
    ],
  ],
  ['userAgent', 'text', ['User-Agent', 'User-Agent'], '', null, ['默认', 'Default']],
  [
    'allowPrivate',
    'sw',
    ['允许内网地址', 'Allow private addresses'],
    false,
    [
      '仅当订阅包含内网服务器时开启',
      'Enable only if the subscription includes servers on a private network',
    ],
  ],
  [
    'allowInsecure',
    'sw',
    ['跳过证书验证', 'Skip certificate verification'],
    false,
    ['仅当订阅地址使用自签名证书时开启', 'Enable only if the URL uses a self-signed certificate'],
  ],
];

const when = (f: Feed) => {
  if (!f.lastUpdated) return '';
  const at = f.lastUpdated * 1000;
  return new Date().getTime() - at < 864e5
    ? L(`更新于 ${clock(at)}`, `updated at ${clock(at)}`)
    : L(`更新于${pre(ago(at))}${ago(at)}`, `updated ${ago(at)}`);
};
/** How it stands: what it has brought, or why it has brought nothing. */
export function feedState(f: Feed) {
  if (!f.enabled) return L('已停用', 'Disabled');
  if (f.id === undefined) return L('应用后获取', 'Fetched once applied');
  if (f.lastError) return <span className="bad">{sentence(plain(f.lastError))}</span>;
  return join(
    L(`${f.outboundCount ?? 0}${NB}个出站`, count(f.outboundCount ?? 0, 'outbound')),
    when(f),
  );
}

export function FeedsPage() {
  const { data, isError } = useFeeds();
  const sheet = useFeedSheet();
  const core = useCoreSheet();
  const outside = useOutside();
  const busy = view.use((now) => now.busy);
  const [params] = useSearchParams();
  const wanted = Number(params.get('at'));
  const led = useRef(false);
  const i = sheet?.now.feeds.findIndex((f) => f.id === wanted) ?? -1;
  // Coming from one of its exits: that subscription is the one to look at.
  useEffect(() => {
    if (led.current || i < 0) return;
    led.current = true;
    view.set({ item: `feeds/feeds.${i}` });
  }, [i]);
  if (!sheet) {
    return isError ? (
      <Detail
        up="/network"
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
  const { feeds } = sheet.now;
  const net = core && netOf(core.now.xray, outside);
  const fetchAll = (ids: number[], name: string) =>
    act(
      `feed${ids.join('-')}`,
      () => updateFeeds(ids),
      L(`已更新${pre(name)}${name}`, `Updated ${name}`),
    );
  const peek = (f: Feed) =>
    act('peek', async () => {
      const inside = (await peekFeed(f)) ?? [];
      tell(
        inside.length
          ? L(
              `共 ${inside.length}${NB}个：${list(inside.slice(0, 5).map((o) => o.tag ?? ''))}${inside.length > 5 ? '…' : ''}`,
              `${count(inside.length, 'server')}: ${list(inside.slice(0, 5).map((o) => o.tag ?? ''))}${inside.length > 5 ? '…' : ''}`,
            )
          : L('未找到可用的服务器', 'No usable servers found'),
      );
    });
  const live = feeds.filter((f) => f.id !== undefined && f.enabled);
  const bad = live.filter(hasFailed).map(feedName);
  return (
    <Detail
      up="/network"
      title={L('出站订阅', 'Outbound subscriptions')}
      body={
        <Lede>
          {feeds.length
            ? bad.length
              ? L(`${list(bad)}${post(list(bad))}更新失败`, `${list(bad)} couldn’t be updated`)
              : L(
                  '订阅中的服务器将添加为出站，并自动更新',
                  'Servers in the subscriptions are added as outbounds and kept up to date',
                )
            : L(
                '订阅中的服务器将添加为出站，并自动更新',
                'Servers in the subscriptions are added as outbounds and kept up to date',
              )}
        </Lede>
      }
    >
      <Spec title={L('订阅', 'Subscriptions')}>
        <Several<Feed>
          sheet={sheet as never}
          at="feeds"
          dress={(own) => shaped(own, FEED_SHAPES)}
          rows={() => FEED}
          rest={() => FEED_MORE}
          name={(f) => feedName(f)}
          note={(f) => feedState(f)}
          extra={(f) =>
            f.id !== undefined && f.enabled ? (
              <Act
                off={busy === `feed${f.id}`}
                onPress={() => void fetchAll([f.id as number], feedName(f))}
              >
                {busy === `feed${f.id}` ? L('更新中…', 'Updating…') : L('更新', 'Update')}
              </Act>
            ) : undefined
          }
          below={(f) => (
            <Act off={!f.url.trim() || busy === 'peek'} onPress={() => void peek(f)}>
              {busy === 'peek' ? L('加载中…', 'Loading…') : L('预览', 'Preview')}
            </Act>
          )}
          make={newFeed}
          add={feeds.length ? L('添加订阅', 'Add subscription') : L('添加订阅', 'Add subscription')}
          order
          empty={<Void>{L('暂无订阅', 'No subscriptions')}</Void>}
        />
        {live.length > 1 && (
          <Act
            off={busy.startsWith('feed')}
            onPress={() =>
              void fetchAll(
                live.map((f) => f.id as number),
                L('全部订阅', 'All subscriptions'),
              )
            }
          >
            {L('全部更新', 'Update all')}
          </Act>
        )}
      </Spec>
      {net && (data ?? []).some((f) => f.enabled && f.outboundCount) && (
        <Spec title={L('订阅出站', 'Outbounds from subscriptions')}>
          {net.exits
            .filter((x) => x.from === 'feed')
            .map((x) => (
              <Line
                key={x.id}
                name={exitName(x)}
                to={`/network/exits/${encodeURIComponent(x.id)}`}
              />
            ))}
          <Note>
            {L('出站按订阅顺序排列', 'Outbounds follow the order of their subscriptions')}
          </Note>
        </Spec>
      )}
    </Detail>
  );
}
