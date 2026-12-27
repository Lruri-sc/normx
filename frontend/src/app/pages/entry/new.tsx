import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-aria-components';
import { useNavigate, useParams } from 'react-router';

import { act, why } from '../../api';
import { useEntries } from '../../data/entries';
import type { Entry } from '../../data/entries';
import { newPair, scanSite } from '../../data/entry/keys';
import {
  bySocket,
  carry,
  encrypt,
  kindOf,
  newValues,
  NOT_WATCHED,
  portHolder,
  securityOf,
  siteOf,
  takesUsers,
} from '../../data/entry/model';
import type { EntryDoc, KeyPair, Values } from '../../data/entry/model';
import { openEntry, portTrouble } from '../../data/entry/save';
import { usePanelPorts } from '../../data/panel';
import { useDoors, usePeople } from '../../data/people';
import type { Door, Person } from '../../data/people';
import { protocolName, PROTOCOLS } from '../../data/protocols';
import { join, L, NB, sentence, T } from '../../ui/lang';
import type { Pair } from '../../ui/lang';
import { Btn, commas, Lede, Note, Picks } from '../../ui/parts';
import { getIn } from '../../ui/path';
import { useSettled } from '../../ui/settled';
import { useBlank } from '../../ui/sheet';
import type { Sheet } from '../../ui/sheet';
import { Detail, nameUp } from '../../ui/shell';
import { marked, tell } from '../../ui/view';
import { Sections } from './sections';
import { usePanelCert } from './security';
import { useWhere, WhoSlot, whoWord } from './where';

interface Purpose {
  /** What the entrance will be called, and what the page says it is for. */
  name: Pair;
  title: Pair;
  note: Pair;
  protocol: string;
  ports: number[];
  network?: string;
  security?: string;
}
const CDN_PORTS = [443, 2053, 2083, 2087, 2096, 8443];
export const PURPOSES: Record<string, Purpose> = {
  daily: {
    name: ['常规', 'Standard'],
    title: ['常规', 'Standard'],
    note: [
      '推荐。无需域名，流量特征与访问普通网站一致。',
      'Recommended. No domain needed. Traffic looks like a visit to an ordinary website.',
    ],
    protocol: 'vless',
    ports: [443, 8443],
    security: 'reality',
  },
  lossy: {
    name: ['高丢包网络', 'Lossy network'],
    title: ['高丢包网络', 'Lossy network'],
    note: ['适用于丢包严重的线路', 'For connections with heavy packet loss'],
    protocol: 'hysteria',
    ports: [8443, 443],
  },
  cdn: {
    name: ['CDN 中转', 'Via CDN'],
    title: ['CDN 中转', 'Through a CDN'],
    note: ['需要自有域名', 'Requires your own domain'],
    protocol: 'vless',
    ports: CDN_PORTS,
    network: 'xhttp',
    security: 'tls',
  },
  router: {
    name: ['路由器', 'Router'],
    title: ['路由器', 'Router'],
    note: [
      '多数路由器原生支持，无需安装客户端',
      'Supported natively by most routers. No client needed.',
    ],
    protocol: 'wireguard',
    ports: [51820],
  },
  tg: {
    name: ['Telegram', 'Telegram'],
    title: ['Telegram 代理', 'Telegram proxy'],
    note: ['点击链接即可使用，无需安装客户端', 'Opens with a link. No client needed.'],
    protocol: 'mtproto',
    ports: [8444],
  },
};
nameUp('/network/entries/new', ['添加入站', 'Add inbound']);
nameUp('/network/entries/new/protocol', ['选择协议', 'Choose a protocol']);

/** The port each protocol is usually found on; anything else starts from 443. */
const USUAL: Record<string, number> = {
  shadowsocks: 8388,
  hysteria: 8443,
  tuic: 8443,
  wireguard: 51820,
  amneziawg: 51820,
  mtproto: 8444,
  http: 8080,
  mixed: 1080,
  tunnel: 10080,
  tun: 10081,
};

function freePort(v: Values, ports: number[], entries: Entry[], own: number[]): number {
  const free = (port: number) =>
    !portHolder({ ...v, port }, entries) && (v.nodeId || !own.includes(port));
  const hit = ports.find(free);
  if (hit) return hit;
  let port = ports[0] + 1;
  while (port < 65535 && !free(port)) port += 1;
  return port;
}
/** Everyone who can already use every entrance there is can use this one as well. */
const everywhere = (people: Person[], doors: Door[]) => {
  const open = doors.filter((d) => d.enable !== false);
  return people.filter((p) => open.every((d) => p.inboundIds.includes(d.id))).map((p) => p.id);
};

interface Ground {
  entries: Entry[];
  people: Person[];
  doors: Door[];
  own: number[];
  pair?: KeyPair;
  cert?: { cert: string; key: string };
}
export function startWith(what: string, g: Ground): EntryDoc {
  const purpose = PURPOSES[what];
  const protocol = purpose?.protocol ?? what;
  let v = newValues(protocol, 443);
  v = {
    ...v,
    port: freePort(v, purpose?.ports ?? [USUAL[protocol] ?? 443, 8443], g.entries, g.own),
  };
  if (purpose) v = { ...v, remark: T(purpose.name) };
  if (purpose?.network) v = { ...v, streamSettings: carry(v, purpose.network) };
  if (purpose?.security) {
    v = { ...v, streamSettings: encrypt(v, purpose.security, undefined, g.pair) };
  }
  return {
    v: withCert(v, g.cert),
    who: takesUsers(protocol) ? everywhere(g.people, g.doors) : [],
    falls: [],
    hosts: [],
    watch: NOT_WATCHED,
  };
}
/** The panel's own certificate is the likeliest one to be here already. */
function withCert(v: Values, cert?: Ground['cert']): Values {
  if (!cert?.cert || !cert.key) return v;
  if (v.protocol === 'tuic') {
    const server = {
      ...(v.settings.server as object),
      certificate: cert.cert,
      private_key: cert.key,
    };
    return { ...v, settings: { ...v.settings, server } };
  }
  const tls = v.streamSettings?.tlsSettings as { certificates?: object[] } | undefined;
  if (!tls?.certificates?.length) return v;
  const [first, ...rest] = tls.certificates;
  const mine = { ...first, useFile: true, certificateFile: cert.cert, keyFile: cert.key };
  return {
    ...v,
    streamSettings: { ...v.streamSettings, tlsSettings: { ...tls, certificates: [mine, ...rest] } },
  };
}

/** Whether the site it would pass for answers right now. */
function useDisguise(v: Values) {
  const target = useSettled(
    securityOf(v) === 'reality'
      ? String(getIn(v, 'streamSettings.realitySettings.target') ?? '')
      : '',
    600,
  );
  return useQuery({
    queryKey: ['server', 'site', target],
    queryFn: () => scanSite(target),
    enabled: Boolean(target) && !v.nodeId,
    staleTime: 6e4,
    retry: false,
  });
}
function Ready({
  sheet,
  entries,
  own,
}: {
  sheet: Sheet<EntryDoc>;
  entries: Entry[];
  own: number[];
}) {
  const { v } = sheet.now;
  const wrong = portTrouble(v, { entries, people: [], own });
  const site = useDisguise(v);
  if (wrong) return <span className="bad">{wrong}</span>;
  const free = bySocket(v.listen) ? '' : L('端口可用', 'Port available');
  if (site.isError) return sentence(join(free, why(site.error)));
  if (!site.data) return free;
  return sentence(
    join(
      free,
      site.data.feasible
        ? L(
            `目标网站延迟 ${site.data.latencyMs}${NB}ms`,
            `target answers in ${site.data.latencyMs}${NB}ms`,
          )
        : L(
            `${siteOf(v)} 不适合用于 REALITY，请更换`,
            `${siteOf(v)} isn’t suitable for REALITY. Choose another.`,
          ),
    ),
  );
}

function Make({ what, ground }: { what: string; ground: Ground }) {
  const navigate = useNavigate();
  const { entries, people, own } = ground;
  const { sheet, setProblems } = useBlank<EntryDoc>(() => startWith(what, ground), 'new-entry');
  const { v, who } = sheet.now;
  const purpose = PURPOSES[what];
  const place = (server: number) => {
    const next = { ...v, nodeId: server || null };
    const ports = purpose?.ports ?? [v.port];
    sheet.put('v', { ...next, port: freePort(next, [v.port, ...ports], entries, own) });
  };
  const scene = { sheet, entries };
  const where = useWhere(scene, {
    ports: purpose?.ports.length === CDN_PORTS.length ? CDN_PORTS : [],
    place,
  });
  const wrong = portTrouble(v, { entries, people: [], own });
  const open = async () => {
    const made = await act('open', async () => {
      const got = await openEntry(sheet.now, { entries, people, own });
      if ('bad' in got) {
        setProblems(got.bad);
        throw new Error(got.bad['v.port'] ?? marked(Object.keys(got.bad).length));
      }
      return got;
    });
    if (!made.ok || !made.result) return;
    if (made.result.left) {
      tell(
        L(
          `已添加，但部分设置未保存：${made.result.left}`,
          `Added, but some settings weren’t saved: ${made.result.left}`,
        ),
      );
    }
    void navigate(`/network/entries/${made.result.id}`, {
      replace: true,
      state: { from: '/network', born: true },
    });
  };
  return (
    <Detail
      up={purpose ? '/network/entries/new' : '/network/entries/new/protocol'}
      title={purpose ? T(purpose.title) : protocolName(what)}
      body={
        <>
          <Lede>
            {commas([...where.parts, takesUsers(v.protocol) && whoWord(who.length, true)])}
            <br />
            <Ready sheet={sheet} entries={entries} own={own} />
          </Lede>
          {where.slots}
          <WhoSlot {...scene} people={people} />
        </>
      }
      acts={
        <Btn main off={Boolean(wrong)} onPress={() => void open()}>
          {L('添加', 'Add')}
        </Btn>
      }
    >
      <Sections {...scene} />
    </Detail>
  );
}

export const Purposes = () => {
  const n = Object.keys(PROTOCOLS).length;
  return (
    <Picks
      items={[
        ...Object.entries(PURPOSES).map(([key, p]) => ({
          name: T(p.title),
          note: T(p.note),
          side: kindOf(p.protocol, { network: p.network, security: p.security }),
          to: `/network/entries/new/${key}`,
        })),
        {
          name: L('自定义', 'Custom'),
          note: L(`从 ${n}${NB}种协议中选择`, `Choose from ${n} protocols`),
          to: '/network/entries/new/protocol',
        },
      ]}
    />
  );
};

export function NewEntry() {
  const { what = '' } = useParams();
  const known = what in PURPOSES || what in PROTOCOLS;
  const entries = useEntries();
  const people = usePeople();
  const doors = useDoors();
  const own = usePanelPorts();
  const cert = usePanelCert(null);
  // Every new entrance gets keys of its own, so nothing here may be kept for the next one.
  const pair = useQuery({
    queryKey: ['server', 'pair', what],
    queryFn: newPair,
    enabled: PURPOSES[what]?.security === 'reality',
    staleTime: Infinity,
    gcTime: 0,
  });
  if (!what) {
    return (
      <Detail
        up="/network"
        title={L('添加入站', 'Add inbound')}
        body={
          <Lede>
            {L('选择使用场景，其余参数将自动填写', 'Pick a use. The rest is filled in for you.')}
          </Lede>
        }
      >
        <Purposes />
      </Detail>
    );
  }
  if (what === 'protocol' || !known) {
    return (
      <Detail up="/network/entries/new" title={L('选择协议', 'Choose a protocol')}>
        <div className="chips">
          {Object.entries(PROTOCOLS).map(([key, name]) => (
            <Link key={key} className="chip" href={`/network/entries/new/${key}`}>
              {name}
            </Link>
          ))}
        </div>
      </Detail>
    );
  }
  if (pair.isError) {
    return (
      <Detail up="/network/entries/new" title={L('密钥生成失败', 'Couldn’t generate the keys')}>
        <Note bad>{why(pair.error)}</Note>
      </Detail>
    );
  }
  const waiting =
    entries.isPending ||
    people.isPending ||
    doors.isPending ||
    cert.isPending ||
    (PURPOSES[what]?.security === 'reality' && !pair.data);
  if (waiting) return <main aria-busy="true" />;
  return (
    <Make
      key={what}
      what={what}
      ground={{
        entries: entries.data ?? [],
        people: people.data ?? [],
        doors: doors.doors,
        own,
        pair: pair.data,
        cert: cert.data,
      }}
    />
  );
}
