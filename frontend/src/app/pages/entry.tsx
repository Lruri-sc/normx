import { useMemo } from 'react';
import { useLocation, useParams } from 'react-router';

import { act } from '../api';
import { useEntries } from '../data/entries';
import type { Entry } from '../data/entries';
import { linksTo, setOpen } from '../data/entry/act';
import { useEntryDoc, useEntrySheet, usersOf } from '../data/entry/load';
import { NOT_WATCHED, sharesLinks, takesUsers, valuesOf } from '../data/entry/model';
import type { EntryDoc } from '../data/entry/model';
import { useNodes } from '../data/nodes';
import { useOnlineAt, useRate } from '../data/live';
import { usePeople, useSubscribing } from '../data/people';
import { entryName } from '../data/protocols';
import { useStanding } from '../data/standing';
import { copyFetched } from '../ui/copy';
import { amount, speed } from '../ui/format';
import { count, L, NB, post, pre } from '../ui/lang';
import { Act, Btn, commas, Lede, Note } from '../ui/parts';
import { still } from '../ui/sheet';
import type { Sheet } from '../ui/sheet';
import { Detail } from '../ui/shell';
import { Foot } from './entry/foot';
import { Raw } from './entry/raw';
import { Sections } from './entry/sections';
import { useWhere, WhoSlot, whoWord } from './entry/where';

/** Why nobody gets in right now, or nothing when they do. */
export function useBlocked(): (e: Entry) => string {
  const standing = useStanding();
  return (e) => {
    const { why, where = '' } = standing(e);
    if (why === 'spent') return L('流量已用尽', 'Data limit reached');
    if (why === 'ended') return L('已到期', 'Expired');
    if (why === 'off') return L('已停用', 'Disabled');
    if (why === 'lost') return L(`${where}${post(where)}离线`, `${where} is offline`);
    if (why !== 'halted') return '';
    return where
      ? L(`${where}${post(where)}的 Xray 已停止`, `Xray is stopped on ${where}`)
      : L('Xray 已停止', 'Xray is stopped');
  };
}

function One({ e }: { e: Entry }) {
  const { state: came } = useLocation();
  const born = Boolean((came as { born?: boolean } | null)?.born);
  const { data: entries = [] } = useEntries();
  const { data: people = [] } = usePeople();
  const { all: nodes } = useNodes();
  const { publicHost } = useSubscribing();
  const { base, row, status, isError } = useEntryDoc(e.id);
  const known = useMemo<EntryDoc>(
    () => ({
      v: valuesOf(e),
      who: usersOf(people, e.id).map((p) => p.id),
      falls: [],
      hosts: [],
      watch: NOT_WATCHED,
    }),
    [e, people],
  );
  const sheet: Sheet<EntryDoc> = useEntrySheet(e.id, base) ?? still(known);
  const scene = { sheet, id: e.id, entries };
  const { v, who, hosts } = sheet.now;
  const mine = usersOf(people, e.id);
  const here = useOnlineAt()(e);
  const rate = useRate('entries', e.tag);
  const blocked = useBlocked()(e);
  const where = useWhere(scene, { after: Boolean(blocked) || born });

  const place = {
    hosts,
    nodeAddress: nodes.find((n) => n.id === e.nodeId)?.address ?? '',
    publicHost,
  };
  const withUsers = takesUsers(v.protocol);
  const online = here && mine.filter((p) => here.includes(p.email)).length;
  const used = e.up + e.down;
  const facts = [
    withUsers && whoWord(who.length),
    online && L(`在线 ${online}${NB}个`, `${online} online`),
    used && L(`累计流量 ${amount(used)}`, `${amount(used)} in total`),
    rate > 0 && L(`当前 ${speed(rate)}`, `${speed(rate)} now`),
  ].filter(Boolean);
  const flip = () => {
    const name = entryName(e);
    void act(
      'entry',
      () => setOpen(e.id, !e.enable),
      e.enable
        ? L(`已停用${pre(name)}${name}`, `Disabled ${name}`)
        : L(`已启用${pre(name)}${name}`, `Enabled ${name}`),
    );
  };
  const share = () =>
    act('entry', async () => {
      const links = await linksTo(row!, place);
      await copyFetched(
        links.join('\n'),
        L(`已复制 ${links.length}${NB}条链接`, `${count(links.length, 'link')} copied`),
      );
    });
  const canShare = sharesLinks(v.protocol) && (mine.length > 0 || !withUsers);
  return (
    <Detail
      up="/network"
      title={entryName(v)}
      body={
        <>
          <Lede>
            {commas([blocked || (born && L('已添加', 'Added')), ...where.parts])}
            {facts.length > 0 && <br />}
            {commas(facts)}
          </Lede>
          {where.slots}
          {withUsers && <WhoSlot {...scene} people={people} />}
        </>
      }
      acts={
        <>
          {canShare && row && (
            <Btn main onPress={() => void share()}>
              {L('复制全部链接', 'Copy all links')}
            </Btn>
          )}
          <Btn onPress={flip}>{e.enable ? L('停用', 'Disable') : L('启用', 'Enable')}</Btn>
          {born && <Act to="/network/entries/new">{L('继续添加', 'Add another')}</Act>}
        </>
      }
    >
      {isError && (
        <Note bad>
          {L('部分数据加载失败，请刷新重试', 'Some data failed to load. Refresh to try again.')}
        </Note>
      )}
      {base && row && (
        <>
          <Sections {...scene} status={status} />
          <Foot e={e} row={row} place={place} mine={mine} />
          <Raw {...scene} />
        </>
      )}
    </Detail>
  );
}

export function EntryPage() {
  const { id } = useParams();
  const { data: all, isPending, isError } = useEntries();
  const e = all?.find((x) => x.id === Number(id));
  if (e) return <One key={e.id} e={e} />;
  if (isPending) return <main aria-busy="true" />;
  return (
    <Detail
      up="/network"
      title={isError ? L('加载失败', 'Loading failed') : L('入站不存在', 'Inbound not found')}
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
