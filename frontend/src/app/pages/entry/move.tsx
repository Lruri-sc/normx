import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';

import { preferPublicHost, resolveShareHost } from '@/lib/xray/inbound-link';

import { act, fail, why } from '../../api';
import { refreshEntries, useEntries } from '../../data/entries';
import type { Entry } from '../../data/entries';
import {
  heldBy,
  movePreview,
  moveStatus,
  readyToMove,
  reserveMove,
  stepMove,
} from '../../data/entry/act';
import { useEntryDoc } from '../../data/entry/load';
import { useNodes, useServers } from '../../data/nodes';
import type { Server } from '../../data/nodes';
import { useSubscribing } from '../../data/people';
import { entryName, protocolName } from '../../data/protocols';
import { Slot } from '../../ui/choose';
import { L, list, NB, post, pre, T } from '../../ui/lang';
import type { Pair } from '../../ui/lang';
import { Btn, Does, Lede, Line, Meter, Note, Spec, Word } from '../../ui/parts';
import { Detail } from '../../ui/shell';
import { during, tell, view } from '../../ui/view';

const STEPS = [
  'reserve_source',
  'reserve_destination',
  'capture_source',
  'stage_destination',
  'validate_destination',
  'quiesce_source',
  'verify_destination',
  'finalize_ownership',
  'cleanup_source',
  'release_source',
  'release_destination',
];
/** Until the old one is asked to stop, everything can still be put back as it was. */
const SAFE = STEPS.slice(0, 5);
const DONE = ['completed', 'cancelled'];

/** What has to be put right on a server first; introducing the two is part of the move itself. */
const FIRST: Record<string, { why: (name: string) => string; press: Pair }> = {
  https: {
    why: (name) =>
      L(
        `迁移会传输密钥和用户，必须先通过 HTTPS 连接${pre(name)}${name}${post(name)}并验证其证书`,
        `Moving transfers keys and users, so ${name} must be connected over HTTPS with a verified certificate`,
      ),
    press: ['修改连接设置', 'Change the connection'],
  },
  token: {
    why: (name) =>
      L(
        `${name}${post(name)}的令牌没有迁移权限。请在该服务器的“开发者”中生成“同步并管理服务器”令牌，并在此更换。`,
        `The token for ${name} doesn’t allow moves. Create a “Sync and manage server” token under Developer on that server, then replace it here.`,
      ),
    press: ['更换令牌', 'Replace the token'],
  },
  update: {
    why: (name) =>
      L(
        `${name}${post(name)}的面板版本过低，不支持迁移`,
        `The panel on ${name} is too old to support moves`,
      ),
    press: ['更新面板', 'Update the panel'],
  },
  core: {
    why: (name) =>
      L(
        `${name}${post(name)}的 Xray 未运行，请先启动`,
        `Xray isn’t running on ${name}. Start it first.`,
      ),
    press: ['启动 Xray', 'Start Xray'],
  },
};

const path = (e: Entry) => `/network/entries/${e.id}`;

/** A move goes on by itself once it has begun, whether anyone is watching or not. */
function useMove(e: Entry) {
  const [mine, setMine] = useState('');
  const query = useQuery({
    queryKey: ['inbounds', 'move', e.id],
    queryFn: () => moveStatus(e.id),
    refetchInterval: 2000,
  });
  const found = query.data;
  // The server also remembers earlier moves; one that was over before we came is none of ours.
  if (found && !DONE.includes(found.phase) && found.operationId !== mine) {
    setMine(found.operationId);
  }
  const now = found && found.operationId === mine && found.phase !== 'cancelled' ? found : null;
  return { now, query, setMine };
}

/** Where users are sent: an address the entrance has of its own, or else that of its server. */
function useAddress(e: Entry) {
  const { base } = useEntryDoc(e.id);
  const { publicHost } = useSubscribing();
  const own = base?.hosts.filter((h) => !h.isDisabled).flatMap((h) => h.hosts) ?? [];
  const here = preferPublicHost(window.location.hostname, publicHost);
  return {
    users: base?.who.length,
    at: (server: Server) =>
      own.length ? list([...new Set(own)]) : resolveShareHost(e, server.address, here),
  };
}

function Moving({ e, servers }: { e: Entry; servers: Server[] }) {
  const navigate = useNavigate();
  const { now, query, setMine } = useMove(e);
  // Once it is over, the list has the entrance on the other side already; the move itself knows.
  const fromId = now ? now.sourceNodeId : (e.nodeId ?? 0);
  const others = servers.filter((s) => s.id !== fromId);
  const [picked, setPicked] = useState(others.find((s) => s.ready)?.id ?? others[0].id);
  // What only came out once the move was tried, such as a token that may look but not move.
  const [refused, setRefused] = useState<unknown>(null);
  const { users, at } = useAddress(e);
  const { nodes } = useNodes();
  const busy = view.use((v) => v.busy === 'move');
  const to = others.find((s) => s.id === (now ? now.targetNodeId : picked)) ?? others[0];
  const from = servers.find((s) => s.id === fromId);
  const check = useQuery({
    queryKey: ['inbounds', 'move', 'preview', e.id, to.id],
    queryFn: () => movePreview(e.id, to.id),
    enabled: !now && query.isSuccess,
    retry: false,
    gcTime: 0,
    refetchInterval: ({ state }) => (state.status === 'error' ? 5000 : false),
  });

  const phase = now?.phase;
  const there = to.name;
  useEffect(() => {
    if (phase !== 'completed') return;
    void refreshEntries().then(() => {
      tell(
        L(
          `已迁移到${pre(there)}${there}，请检查后启用`,
          `Moved to ${there}. Check it, then enable it.`,
        ),
      );
      return navigate(path(e), { replace: true });
    });
  }, [phase, e, there, navigate]);

  const name = entryName(e);
  const start = () =>
    during('move', async () => {
      try {
        const seen = await readyToMove(e.id, to.id);
        const held = await reserveMove(e.id, to.id, seen.snapshotDigest);
        setMine(held.operationId);
        await stepMove(held.operationId, 'start');
        await query.refetch();
      } catch (error) {
        if (heldBy(error)) setRefused(error);
        else {
          fail(error);
          await check.refetch();
        }
      }
    });
  const settle = (what: 'cancel' | 'recover') =>
    act(
      'move',
      async () => {
        await stepMove(now!.operationId, what);
        await query.refetch();
        await check.refetch();
      },
      what === 'cancel'
        ? L('已取消迁移，入站仍在原服务器', 'Cancelled. The inbound stays where it was.')
        : '',
    );
  const stuck = phase === 'recovery_required';
  const canStop = phase === 'reserved' || (stuck && SAFE.includes(now?.step ?? ''));
  const step = phase === 'completed' ? STEPS.length : STEPS.indexOf(now?.step ?? '') + 1;

  const trouble = now ? null : (refused ?? check.error);
  const held = heldBy(trouble);
  const first = held && FIRST[held.needs];
  const holding = held && servers.find((s) => s.id === held.nodeId);
  const spot = () => {
    if (held?.needs === 'token') return '?at=apiToken';
    if (held?.needs !== 'https') return '';
    const plain = nodes.find((n) => n.id === held.nodeId)?.scheme === 'http';
    return plain ? '?at=scheme' : '?at=tlsVerifyMode';
  };
  const [old, next] = [from ? at(from) : '', at(to)];
  const says = () => {
    if (stuck) return L('迁移已中断，可以继续', 'The move was interrupted. You can continue.');
    if (first) return first.why(holding?.name ?? to.name);
    if (trouble && !held) return why(trouble);
    return L(
      '迁移后默认停用，请检查后启用',
      'It stays disabled after the move until you enable it',
    );
  };
  const press = () => {
    if (!now) {
      return first ? (
        <Btn main to={held.nodeId ? `/servers/${held.nodeId}${spot()}` : '/'}>
          {T(first.press)}
        </Btn>
      ) : (
        <Btn main off={busy || !(check.data || held)} onPress={() => void start()}>
          {busy ? L('准备中…', 'Preparing…') : L('开始迁移', 'Start')}
        </Btn>
      );
    }
    return (
      <>
        {stuck ? (
          <Btn main off={busy} onPress={() => void settle('recover')}>
            {L('继续迁移', 'Continue')}
          </Btn>
        ) : (
          <Btn main off>
            {L('迁移中…', 'Moving…')}
          </Btn>
        )}
        {canStop && (
          <Btn off={busy} onPress={() => void settle('cancel')}>
            {L('取消迁移', 'Cancel')}
          </Btn>
        )}
      </>
    );
  };
  const address = L('地址', 'Address');
  return (
    <Detail
      up={path(e)}
      upName={[name, name]}
      title={L(`将“${name}”迁移到${pre(to.name)}${to.name}`, `Move “${name}” to ${to.name}`)}
      body={<Lede>{says()}</Lede>}
      acts={press()}
    >
      {now && (
        <Spec title={L('进度', 'Progress')}>
          {!stuck && (
            <Note>
              {L('关闭此页面后，迁移仍会继续', 'The move continues if you close this page')}
            </Note>
          )}
          <Meter share={(step / STEPS.length) * 100} />
        </Spec>
      )}
      <Spec title={L('变更内容', 'Changes')}>
        {others.length > 1 && !now ? (
          <>
            <Does name={L('目标服务器', 'Destination')}>
              <Word opens="to">{to.name}</Word>
            </Does>
            <Slot
              of="to"
              label={L('目标服务器', 'Destination')}
              choices={others.map((s) => ({
                label: s.ready ? s.name : L(`${s.name}（离线）`, `${s.name} (offline)`),
                on: s.id === to.id,
                run: () => {
                  setRefused(null);
                  setPicked(s.id);
                },
              }))}
            />
          </>
        ) : (
          <Line name={L('服务器', 'Server')} value={`${from?.name ?? ''} → ${to.name}`} />
        )}
        {old !== next && <Line name={address} value={`${old} → ${next}`} />}
      </Spec>
      <Spec title={L('保留内容', 'Stays the same')}>
        {old === next && <Line name={address} value={next} />}
        <Line name={L('端口', 'Port')} value={e.port} />
        <Line
          name={L('用户', 'Users')}
          value={
            users === undefined
              ? ''
              : users
                ? L(`${users}${NB}个，同步迁移`, `${users}, moved along`)
                : L('无', 'None')
          }
        />
        <Line name={L('协议与密钥', 'Protocol and keys')} value={protocolName(e.protocol)} />
      </Spec>
      <Spec title={L('注意事项', 'Notes')}>
        {old !== next && (
          <p>
            {L(
              '用户更新订阅后，才会使用新地址',
              'Users switch to the new address after refreshing their subscription',
            )}
          </p>
        )}
        <Note>
          {L('迁移期间的流量可能不计入统计', 'Traffic during the move may not be counted')}
        </Note>
      </Spec>
    </Detail>
  );
}

export function MoveEntry() {
  const { id } = useParams();
  const { data: all, isPending } = useEntries();
  const { fetched } = useNodes();
  const servers = useServers();
  const e = all?.find((x) => x.id === Number(id));
  if (isPending || !fetched) return <main aria-busy="true" />;
  if (!e || servers.length < 2) {
    return (
      <Detail
        up="/network"
        title={
          e
            ? L('没有可用的目标服务器', 'No destination server')
            : L('入站不存在', 'Inbound not found')
        }
        body={
          <Lede>
            {e
              ? L('请先在设置中添加其他服务器', 'Add another server in Settings first')
              : L('可能已被删除', 'It may have been deleted')}
          </Lede>
        }
      />
    );
  }
  return <Moving key={e.id} e={e} servers={servers} />;
}
