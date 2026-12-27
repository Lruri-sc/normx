import { useMemo } from 'react';

import { useRawHostsQuery } from '@/api/queries/useRawHostsQuery';
import { generateMtprotoSecret } from '@/lib/xray/inbound-defaults';
import { RandomUtil, Wireguard } from '@/utils';

import { doorName } from '../../data/people';
import type { Door } from '../../data/people';
import { Slot } from '../../ui/choose';
import type { Choice } from '../../ui/choose';
import { Form, listed } from '../../ui/form';
import type { Option, Rows } from '../../ui/form';
import { L, same2 } from '../../ui/lang';
import { keyed } from '../../ui/lens';
import { Act, Acts } from '../../ui/parts';
import { through } from '../../ui/sheet';
import type { Sheet } from '../../ui/sheet';

export const FLOWS: Option[] = [
  ['xtls-rprx-vision', ['Vision', 'Vision']],
  ['xtls-rprx-vision-udp443', ['Vision（UDP 443）', 'Vision (UDP 443)']],
  ['', ['无', 'None']],
];
const CIPHERS = listed(['auto', 'aes-128-gcm', 'chacha20-poly1305']);

/** Which protocols someone can use decides which keys they have. */
export const has = (mine: Door[], ...kinds: string[]) =>
  mine.some((d) => kinds.includes(d.protocol ?? ''));
export const takesFlow = (mine: Door[]) => mine.some((d) => d.tlsFlowCapable);

export function Secrets({ sheet, mine }: { sheet: Sheet; mine: Door[] }) {
  const { hosts } = useRawHostsQuery();
  const bound = sheet.get('client.clientHostRuleIds') as number[] | undefined;
  const places = useMemo(
    () =>
      hosts
        .filter((h) => mine.some((d) => d.id === h.inboundId) || bound?.includes(h.id))
        .map((h): Option => {
          const name = h.remark || h.address || `#${h.id}`;
          return [h.id, h.isDisabled ? [`${name}（已停用）`, `${name} (disabled)`] : same2(name)];
        }),
    [hosts, mine, bound],
  );
  const wg = has(mine, 'wireguard');
  const awg = has(mine, 'amneziawg');
  const tunnels = mine.filter((d) => ['wireguard', 'amneziawg'].includes(d.protocol ?? ''));
  const form = through(sheet, {
    cipher: {
      get: (now: { client: { security?: string } }) => now.client.security || 'auto',
      set: (now: { client: object }, security) => ({ ...now, client: { ...now.client, security } }),
    },
    reverse: keyed('client.reverse.tag'),
    // Seconds are a number, a range such as 20-30 stays text; only AmneziaWG takes ranges.
    beat: {
      get: (now: { client: { keepAlive?: number | string } }) => now.client.keepAlive ?? '',
      set: (now: { client: object }, value) => {
        const text = String(value).trim();
        const keepAlive = /^\d+$/.test(text) ? Number(text) : text || 0;
        return { ...now, client: { ...now.client, keepAlive } };
      },
    },
  });
  const rows: Rows = [
    has(mine, 'vless', 'vmess', 'tuic') && ['client.uuid', 'text', ['UUID', 'UUID'], ''],
    has(mine, 'trojan', 'shadowsocks', 'tuic', 'masque') && [
      'client.password',
      'text',
      ['密码', 'Password'],
      '',
    ],
    has(mine, 'hysteria') && ['client.auth', 'text', ['Hysteria 密码', 'Hysteria password'], ''],
    takesFlow(mine) && ['client.flow', 'pick', ['Flow', 'Flow'], '', null, FLOWS],
    has(mine, 'vless') && ['reverse', 'text', ['反向代理标签', 'Reverse proxy tag'], ''],
    has(mine, 'vmess') && [
      'cipher',
      'pick',
      ['VMess 加密方式', 'VMess encryption'],
      'auto',
      null,
      CIPHERS,
    ],
    has(mine, 'mtproto') && ['client.secret', 'text', ['MTProto 密钥', 'MTProto secret'], ''],
    has(mine, 'mtproto') && [
      'client.adTag',
      'text',
      ['推广标签（Ad Tag）', 'Ad tag'],
      '',
      ['从 @MTProxybot 获取', 'Get it from @MTProxybot'],
    ],
    (wg || awg) && [
      'client.privateKey',
      'text',
      ['WireGuard 私钥', 'WireGuard private key'],
      '',
      ['公钥由私钥推导', 'The public key is derived from it'],
    ],
    (wg || awg) && [
      'client.preSharedKey',
      'text',
      ['WireGuard 预共享密钥', 'WireGuard pre-shared key'],
      '',
    ],
    ...tunnels.map((d): Rows[number] => [
      `addresses.${d.id}`,
      'text',
      [`${doorName(d)} 地址`, `${doorName(d)} address`],
      '',
      null,
      ['自动', 'Automatic'],
    ]),
    (wg || awg) && [
      'beat',
      awg && !wg ? 'text' : 'num.sec',
      ['保活间隔', 'Keepalive interval'],
      '',
      awg && !wg
        ? ['填写 20-30 时，在该范围内随机取值', '20-30 picks a random value in that range']
        : null,
      ['关闭', 'Off'],
    ],
    [
      'client.subId',
      'text',
      ['订阅 ID', 'Subscription ID'],
      '',
      ['更换后，原订阅链接失效', 'Changing it invalidates the old link'],
    ],
    places.length > 0 && [
      'client.clientHostRuleIds',
      'many',
      ['可用的对外地址', 'Public addresses to use'],
      [],
      null,
      places,
      null,
      ['全部', 'All'],
    ],
  ];

  const put = (key: string, value: string) => () => sheet.put(`client.${key}`, value);
  const ss = mine.find((d) => d.protocol === 'shadowsocks')?.ssMethod;
  const telegram = mine.find((d) => d.protocol === 'mtproto')?.mtprotoDomain;
  const fresh = (
    [
      has(mine, 'vless', 'vmess', 'tuic') && {
        label: 'UUID',
        run: put('uuid', RandomUtil.randomUUID()),
      },
      has(mine, 'trojan', 'shadowsocks', 'tuic', 'masque') && {
        label: L('密码', 'Password'),
        run: put(
          'password',
          ss ? RandomUtil.randomShadowsocksPassword(ss) : RandomUtil.randomLowerAndNum(32),
        ),
      },
      has(mine, 'hysteria') && {
        label: L('Hysteria 密码', 'Hysteria password'),
        run: put('auth', RandomUtil.randomLowerAndNum(32)),
      },
      has(mine, 'mtproto') && {
        label: L('MTProto 密钥', 'MTProto secret'),
        run: put('secret', generateMtprotoSecret(telegram || 'www.cloudflare.com')),
      },
      (wg || awg) && {
        label: L('WireGuard 私钥', 'WireGuard private key'),
        run: put('privateKey', Wireguard.generateKeypair().privateKey),
      },
      (wg || awg) && {
        label: L('WireGuard 预共享密钥', 'WireGuard pre-shared key'),
        run: put('preSharedKey', Wireguard.keyToBase64(Wireguard.generatePresharedKey())),
      },
      {
        label: L('订阅 ID', 'Subscription ID'),
        run: put('subId', RandomUtil.randomLowerAndNum(16)),
      },
    ] as (Choice | false)[]
  ).filter((c) => c !== false);
  return (
    <>
      <Form sheet={form} rows={rows} />
      <Acts>
        <Act opens="fresh-keys">{L('重新生成', 'Regenerate')}</Act>
      </Acts>
      <Slot
        of="fresh-keys"
        label={L('重新生成', 'Regenerate')}
        choices={[
          ...fresh,
          {
            note: L(
              '应用后，使用旧凭据的设备将断开连接',
              'Devices using the old credentials are disconnected once applied',
            ),
          },
        ]}
      />
    </>
  );
}
