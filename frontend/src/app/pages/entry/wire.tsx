import { masksFor } from '@/lib/xray/mask-settings';
import type { CustomSockopt } from '@/schemas/protocols/stream/sockopt';

import { securityOf } from '../../data/entry/model';
import { Several } from '../../ui/form';
import { join, L } from '../../ui/lang';
import { Note, Spec } from '../../ui/parts';
import { getIn } from '../../ui/path';
import { inside } from '../../ui/sheet';
import type { Sheet } from '../../ui/sheet';
import { Block } from './block';
import { Masks } from './masks';
import { quic, socket, SOCKOPT_ROWS } from './rows';
import { loose } from './scene';
import type { Scene } from './scene';

const STREAM = 'v.streamSettings';
/** These run on their own, without Xray's sockets. */
const APART = ['tuic', 'amneziawg', 'mtproto', 'tun'];

/** Options the panel has no row for, passed to the system as they are. */
export const SocketOptions = ({ sheet }: { sheet: Sheet }) => (
  <Several<CustomSockopt>
    sheet={sheet}
    at="customSockopt"
    rows={() => SOCKOPT_ROWS}
    name={(o) => (o.opt ? `${o.opt} = ${o.value}` : '')}
    note={(o) => join(o.system, o.network)}
    make={() => ({ type: 'int', level: '6', opt: '', value: '' })}
    add={L('添加其他 Sockopt 选项', 'Add another sockopt option')}
  />
);

export function Connection({ sheet }: Scene) {
  const { v } = sheet.now;
  if (APART.includes(v.protocol)) return null;
  const network = v.streamSettings?.network ?? 'tcp';
  const own = loose(sheet);
  const at = `${STREAM}.sockopt`;
  return (
    <Spec title={L('连接', 'Connection')}>
      <Block sheet={own} part={socket(network, v.protocol)} />
      <SocketOptions sheet={inside(own, at)} />
    </Spec>
  );
}

export function Quic({ sheet }: Scene) {
  const { v } = sheet.now;
  if (APART.includes(v.protocol)) return null;
  const network = v.streamSettings?.network ?? 'tcp';
  const scope = { protocol: v.protocol, network, side: 'server' as const };
  const set = getIn(v, 'streamSettings.finalmask.quicParams') !== undefined;
  // XHTTP only runs over QUIC as HTTP/3, which needs TLS.
  const can = masksFor(scope).quic && !(network === 'xhttp' && securityOf(v) !== 'tls');
  if (!can && !set) return null;
  return (
    <Spec title="QUIC">
      <Block
        sheet={loose(sheet)}
        part={quic({
          at: `${STREAM}.finalmask.quicParams`,
          hops: network !== 'xdrive',
          hysteria: v.protocol === 'hysteria',
          drive: network === 'xdrive',
        })}
      />
    </Spec>
  );
}

const PLAIN_UDP = ['salamander', 'noise', 'filter'];
export function Disguise({ sheet }: Scene) {
  const { v } = sheet.now;
  if (APART.includes(v.protocol) || ['tunnel', 'http', 'mixed'].includes(v.protocol)) return null;
  const network = v.streamSettings?.network ?? 'tcp';
  const own = inside(loose(sheet), `${STREAM}.finalmask`) as unknown as Sheet;
  const udp = (getIn(v, 'streamSettings.finalmask.udp') as { type: string }[] | undefined) ?? [];
  const lost = v.protocol === 'hysteria' && udp.some((m) => !PLAIN_UDP.includes(m.type));
  return (
    <Spec title={L('伪装（FinalMask）', 'Masks (FinalMask)')}>
      <Masks
        sheet={own}
        scope={{ protocol: v.protocol, network, side: 'server' }}
        onType={(type) => {
          // Answers from a DNS server are small, so the packets have to fit in them.
          if (type === 'xdns' && network === 'kcp') sheet.put(`${STREAM}.kcpSettings.mtu`, 900);
        }}
      />
      {lost && (
        <Note>
          {L(
            'Hysteria2 链接和 Clash 不支持该伪装，仅 JSON 订阅支持',
            'Hysteria2 links and Clash don’t support this mask. Only the JSON subscription does.',
          )}
        </Note>
      )}
    </Spec>
  );
}
