import type { Entry } from '../../data/entries';
import { isWeblike, parsedJson, securityOf, siteOf, takesFalls } from '../../data/entry/model';
import type { Fall } from '../../data/entry/model';
import { entryName } from '../../data/protocols';
import { OWN, Several } from '../../ui/form';
import type { Option } from '../../ui/form';
import { L, join, NB } from '../../ui/lang';
import { Act, Note, Spec } from '../../ui/parts';
import { getIn } from '../../ui/path';
import { dressed } from './block';
import { ANY, PROXY_PROTOCOL } from './rows';
import { bare } from './scene';
import type { Scene } from './scene';

const BLANK: Fall = { childId: null, name: '', alpn: '', path: '', dest: '', xver: 0 };

/** What tells the traffic of another entrance apart, read from that entrance itself. */
export function fallTo(child: Entry): Fall {
  const stream = parsedJson(child.streamSettings);
  const at = (path: string) => getIn(stream, path);
  const alpn = (at('tlsSettings.alpn') as string[] | undefined) ?? [];
  const network = String(at('network') ?? '');
  return {
    ...BLANK,
    childId: child.id,
    name: String(at('tlsSettings.serverName') ?? ''),
    alpn: network === 'grpc' ? 'h2' : alpn.length === 1 ? alpn[0] : '',
    path: ['ws', 'httpupgrade', 'xhttp'].includes(network)
      ? String(at(`${network}Settings.path`) ?? '')
      : '',
  };
}

export function Fallbacks({ sheet, id, entries }: Scene) {
  const { v, falls } = sheet.now;
  const can = takesFalls(v);
  if (!can && !falls.length) return null;
  const others = entries.filter(
    (e) => e.id !== id && (e.nodeId || null) === (v.nodeId || null) && isWeblike(e.protocol),
  );
  const title = L('回落', 'Fallbacks');
  if (!can) {
    return (
      <Spec title={title}>
        <Note>
          {L(
            `当前设置不支持回落，应用后将移除已有的 ${falls.length}${NB}条`,
            `Fallbacks aren’t available with these settings. Applying removes the existing ${falls.length}.`,
          )}
        </Note>
      </Spec>
    );
  }
  const taken = falls.map((f) => f.childId);
  const rest = others.filter((e) => !taken.includes(e.id));
  const by = (child: number | null) => entries.find((e) => e.id === child);
  const targets: Option[] = [
    ...others.map((e): Option => [e.id, [entryName(e), entryName(e)]]),
    [OWN, ['自定义地址', 'Custom address']],
  ];
  return (
    <Spec title={title}>
      {!falls.length && (
        <Note>
          {securityOf(v) === 'reality'
            ? L(`转发至 ${siteOf(v)}`, `Forwarded to ${siteOf(v)}`)
            : L('断开连接', 'Connection closed')}
        </Note>
      )}
      <Several<Fall>
        sheet={bare(sheet)}
        at="falls"
        dress={(own) =>
          dressed(own, {
            fusions: {
              to: {
                of: ['childId', 'dest'],
                read: (child: unknown, dest: unknown) => child || dest || '',
                write: (to: string | number, get) => {
                  const child = typeof to === 'number' ? by(to) : undefined;
                  if (!child) return { childId: null, dest: String(to) };
                  const blank = ['name', 'alpn', 'path'].every((k) => !get(k)) && !get('xver');
                  return blank ? { ...fallTo(child) } : { childId: child.id, dest: '' };
                },
              },
            },
          })
        }
        rows={() => [
          ['to', 'pick', ['目标', 'Destination'], '', null, targets],
          ['name', 'text', ['匹配 SNI', 'Match SNI'], '', null, ANY],
          ['path', 'text', ['匹配路径', 'Match path'], '', null, ANY],
          ['alpn', 'text', ['匹配 ALPN', 'Match ALPN'], '', null, ANY],
          ['xver', 'pick', ['发送 PROXY protocol', 'Send PROXY protocol'], 0, null, PROXY_PROTOCOL],
        ]}
        name={(f) => {
          const child = by(f.childId);
          return child ? entryName(child) : f.dest;
        }}
        note={(f) => join(f.name, f.path, f.alpn) || L('默认回落', 'Default fallback')}
        order
        make={() => (rest[0] ? fallTo(rest[0]) : { ...BLANK })}
        add={L('添加回落', 'Add fallback')}
        also={
          rest.length > 1 && (
            <Act onPress={() => sheet.put('falls', [...falls, ...rest.map(fallTo)])}>
              {L('添加全部入站', 'Add all inbounds')}
            </Act>
          )
        }
      />
    </Spec>
  );
}
