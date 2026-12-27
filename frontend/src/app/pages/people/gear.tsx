import { useFail2banStatusQuery } from '@/api/queries/useFail2banStatusQuery';
import { useHostsQuery } from '@/api/queries/useHostsQuery';
import { formatTunnelConfigMeta } from '@/lib/inbounds/label';
import { buildAmneziaWGClientConfig } from '@/lib/clients/amneziawg-config';
import { tunnelConfigEndpoints, tunnelEndpointLabel } from '@/lib/clients/tunnel-endpoints';
import { buildWireguardDeviceConfigs } from '@/lib/clients/wireguard-config';
import type { ClientHwidInfo } from '@/lib/clients/hwid-log';

import { act } from '../../api';
import { useHere, useNodes } from '../../data/nodes';
import {
  blockDevice,
  clearIps,
  doorName,
  dropDevice,
  tunnelDevice,
  useDevices,
  useIps,
  useSubscribing,
  useTunnelDevices,
} from '../../data/people';
import type { Door, Person, PersonDoc } from '../../data/people';
import { copyLink } from '../../ui/copy';
import { Slot } from '../../ui/choose';
import type { Choice } from '../../ui/choose';
import { ago, moment } from '../../ui/format';
import { Form } from '../../ui/form';
import type { Row } from '../../ui/form';
import { count, join, L, NB, pre } from '../../ui/lang';
import type { Pair } from '../../ui/lang';
import { Act, Acts, Does, Line, Note, Spec } from '../../ui/parts';
import type { Sheet } from '../../ui/sheet';
import { CodeRow } from '../../ui/code-row';

const FREE: Pair = ['不限', 'No limit'];
export const DEVICES: Row = [
  'client.limitHwid',
  'num.set',
  ['设备数量上限', 'Device limit'],
  '',
  [
    '仅对上报设备标识（HWID）的客户端有效',
    'Only works with clients that report a device ID (HWID)',
  ],
  FREE,
];
/** Limiting addresses is done by fail2ban, so without it the number would be a promise. */
export function useAddressRow(): Row {
  const { enabled, usable, windows } = useFail2banStatusQuery();
  const note: Pair | null = usable
    ? null
    : !enabled
      ? [
          '本机已关闭 IP 限制，该设置不生效',
          'IP limits are off on this server, so this has no effect',
        ]
      : windows
        ? [
            'Windows 不支持 IP 限制，该设置不生效',
            'Windows doesn’t support IP limits, so this has no effect',
          ]
        : ['需在服务器上安装 fail2ban 才能生效', 'Requires fail2ban on the server'];
  return ['client.limitIp', 'num.each', ['IP 数量上限', 'IP limit'], '', note, FREE];
}

const appOf = (agent: string) => /^[\w .-]+?(?=[/(]|$)/.exec(agent)?.[0].trim() ?? '';
const gearName = (d: ClientHwidInfo) =>
  d.deviceModel || appOf(d.userAgent) || L('未知设备', 'Unknown device');

/** What the apps said about themselves when they came for the subscription. */
export function Devices({ p, sheet }: { p: Person; sheet: Sheet }) {
  const { data: gears = [] } = useDevices(p.email);
  const loose = gears.filter((d) => !d.blocked).length;
  const last = p.traffic?.lastSubFetch;
  return (
    <Spec title={L('设备', 'Devices')}>
      {gears.map((d) => {
        const name = gearName(d);
        const seen = ago(d.lastSeen);
        return (
          <Does
            key={d.id}
            name={name}
            note={join(
              [d.deviceOs, d.osVersion].filter(Boolean).join(' '),
              name !== appOf(d.userAgent) && appOf(d.userAgent),
              d.blocked
                ? L('已封禁', 'blocked')
                : L(`${seen}更新订阅`, `last refreshed ${seen.toLowerCase()}`),
            )}
          >
            <Act
              onPress={() =>
                void act(
                  'gear',
                  () => blockDevice(p.email, d.id, !d.blocked),
                  d.blocked
                    ? L(`已解封${pre(name)}${name}`, `Unblocked ${name}`)
                    : L(`已封禁${pre(name)}${name}`, `Blocked ${name}`),
                )
              }
            >
              {d.blocked ? L('解封', 'Unblock') : L('封禁', 'Block')}
            </Act>
            {!d.blocked && (
              <Act
                onPress={() =>
                  void act(
                    'gear',
                    () => dropDevice(p.email, d.id),
                    L(
                      `已移除${pre(name)}${name}，该设备下次更新订阅时将重新登记`,
                      `Removed ${name}. It registers again when it next refreshes.`,
                    ),
                  )
                }
              >
                {L('移除', 'Remove')}
              </Act>
            )}
          </Does>
        );
      })}
      {!gears.length && (
        <Line
          name={L('上次更新订阅', 'Last refreshed')}
          value={last ? ago(last) : L('从未', 'Never')}
        />
      )}
      <Form sheet={sheet} rows={[DEVICES]} />
      {loose > 1 && (
        <Acts>
          <Act
            onPress={() =>
              void act(
                'gear',
                () => dropDevice(p.email),
                L(
                  `已移除 ${loose}${NB}台设备，下次更新订阅时将重新登记`,
                  `Removed ${loose} devices. They register again when they next refresh.`,
                ),
              )
            }
          >
            {L('全部移除', 'Remove all')}
          </Act>
        </Acts>
      )}
    </Spec>
  );
}

export function Addresses({ p, sheet }: { p: Person; sheet: Sheet }) {
  const { data: seen = [] } = useIps(p.email);
  const { nodes } = useNodes();
  const here = useHere();
  const row = useAddressRow();
  return (
    <Spec title="IP">
      {seen.map(({ ip, time, node }) => {
        const at = Date.parse(time.replace(' ', 'T'));
        return (
          <Line
            key={`${ip}${node}`}
            name={ip}
            value={join(nodes.length > 0 && (node || here), Number.isNaN(at) ? time : moment(at))}
          />
        );
      })}
      <Form sheet={sheet} rows={[row]} />
      {seen.length > 0 && (
        <Acts>
          <Act
            onPress={() =>
              void act('ips', () => clearIps(p.email), L('IP 记录已清空', 'IP log cleared'))
            }
          >
            {L('清空记录', 'Clear log')}
          </Act>
        </Acts>
      )}
    </Spec>
  );
}

const nameTrouble = (name: string) =>
  name.length > 64 ? L('名称最多 64 个字符', 'Max 64 characters') : undefined;

/** WireGuard has one key per device. The first one belongs to the person and stays. */
export function Tunnels({
  p,
  doc,
  sheet,
  mine,
}: {
  p: Person;
  doc: PersonDoc;
  sheet: Sheet;
  mine: Door[];
}) {
  const wg = mine.filter((d) => d.protocol === 'wireguard');
  const awg = mine.filter((d) => d.protocol === 'amneziawg');
  const { data: devices } = useTunnelDevices(p.email, wg.length > 0);
  const { hosts } = useHostsQuery();
  const { publicHost, link } = useSubscribing();
  const here = window.location.hostname;
  if (!wg.length && !awg.length) return null;

  const all = buildWireguardDeviceConfigs(
    doc.client,
    wg,
    devices,
    doc.addresses,
    hosts,
    here,
    publicHost,
    true,
  );
  const used = devices?.inbounds[0]?.devices.length ?? 1;
  const room = devices ? devices.limit - used : 0;
  const more = (id: string, name: string, on: boolean): Choice[] => [
    {
      input: 'text',
      hint: L('名称', 'Name'),
      value: name,
      run(text) {
        const wrong = nameTrouble(text);
        if (wrong) return wrong;
        void act('wg', () => tunnelDevice(p.email, 'edit', id, { name: text }));
        return undefined;
      },
    },
    {
      label: on ? L('停用', 'Disable') : L('启用', 'Enable'),
      run: () => void act('wg', () => tunnelDevice(p.email, 'edit', id, { enable: !on })),
    },
    ...(link(p.subId)
      ? [
          {
            label: L('复制订阅链接', 'Copy subscription link'),
            run: () => {
              const url = new URL(link(p.subId), window.location.href);
              url.searchParams.set('wgDevice', id);
              void copyLink(url.toString());
            },
          },
        ]
      : []),
    {
      label: L('移除', 'Remove'),
      tone: 'bad',
      run: () =>
        void act(
          'wg',
          () => tunnelDevice(p.email, 'drop', id),
          L(`已移除${pre(name)}${name}`, `Removed ${name}`),
        ),
    },
  ];
  return (
    <>
      {wg.length > 0 && (
        <Spec title={L(`WireGuard${NB}设备`, 'WireGuard devices')}>
          {all.map(({ inbound, deviceId, deviceName, enabled, endpoint, text }) => {
            const id = `wg-${inbound.id}-${deviceId}-${endpoint}`;
            const first = deviceId === 'primary';
            const ip = /^Address = (.*)$/m.exec(text)?.[1] ?? '';
            const { fileName } = formatTunnelConfigMeta(inbound, p.email, all.length, endpoint);
            return (
              <div key={id}>
                <CodeRow
                  id={id}
                  name={deviceName || L('主设备', 'Primary device')}
                  note={join(
                    wg.length > 1 && doorName(inbound),
                    endpoint.replace(`${deviceName} - `, '').replace(deviceName, ''),
                    ip,
                    !enabled && L('已停用', 'disabled'),
                  )}
                  value={text}
                  file={first ? fileName : fileName.replace(/\.conf$/, `-${deviceId}.conf`)}
                >
                  {!first && <Act opens={`more-${id}`}>{L('更多', 'More')}</Act>}
                </CodeRow>
                {!first && (
                  <Slot
                    of={`more-${id}`}
                    label={deviceName}
                    choices={() => more(deviceId, deviceName, enabled)}
                  />
                )}
              </div>
            );
          })}
          {room > 0 && (
            <>
              <Acts>
                <Act opens="wg-add">{L('添加设备', 'Add device')}</Act>
              </Acts>
              <Slot
                of="wg-add"
                label={L('添加设备', 'Add device')}
                choices={[
                  {
                    input: 'text',
                    hint: L('设备名称，如 iPad', 'Device name, such as iPad'),
                    run(text) {
                      const wrong = nameTrouble(text);
                      if (wrong) return wrong;
                      void act(
                        'wg',
                        () => tunnelDevice(p.email, 'add', '', { name: text }),
                        L(`已添加${pre(text)}${text}`, `Added ${text}`),
                      );
                      return undefined;
                    },
                  },
                ]}
              />
            </>
          )}
          {devices && room < 1 && (
            <Note>
              {L(
                `已达到上限（${devices.limit}${NB}台）`,
                `Limit reached (${count(devices.limit, 'device')})`,
              )}
            </Note>
          )}
          <Form
            sheet={sheet}
            rows={[
              [
                'client.wgDeviceLimit',
                'num.set',
                ['设备数量上限', 'Device limit'],
                '',
                null,
                ['5 台', '5'],
              ],
            ]}
          />
        </Spec>
      )}
      {awg.length > 0 && (
        <Spec title="AmneziaWG">
          {awg.flatMap((d) =>
            tunnelConfigEndpoints(d, hosts, here, publicHost).map((end) => {
              const place = tunnelEndpointLabel(end);
              const address = doc.addresses[d.id] ?? '';
              const text = buildAmneziaWGClientConfig(
                doc.client,
                d,
                here,
                publicHost,
                address,
                end,
              );
              if (!text) return null;
              return (
                <CodeRow
                  key={`${d.id}${place}`}
                  id={`awg-${d.id}${place}`}
                  name={L(`${doorName(d)} 配置`, `Configuration for ${doorName(d)}`)}
                  note={join(place, address)}
                  value={text}
                  file={formatTunnelConfigMeta(d, p.email, awg.length, place).fileName}
                />
              );
            }),
          )}
          <Form
            sheet={sheet}
            rows={[
              [
                'client.forwardedPorts',
                'text',
                ['端口转发', 'Port forwarding'],
                '',
                ['如 80, 443, 8000-8100', 'Such as 80, 443, 8000-8100'],
              ],
            ]}
          />
        </Spec>
      )}
    </>
  );
}
