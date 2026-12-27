import { L } from '../../ui/lang';
import type { Json } from '../../ui/path';
import type { Problems } from '../../ui/sheet';
import {
  beyond,
  crowded,
  isIpv4,
  isNetwork,
  must,
  notNetwork,
  stray,
  textOf,
  under,
  whole,
} from '../checks';
import type { Findings } from '../checks';
import { keyTrouble, passwordTrouble } from '../secrets';
import { tuningTroubles } from '../wg';
import type { Values } from './model';

const all = (value: unknown) => (value as string[] | undefined) ?? [];
const badCard = (value: unknown) =>
  textOf(value) !== '' &&
  !/^[\w.@:-]{1,15}$/.test(textOf(value)) &&
  L('请输入网卡名称，如 eth0', 'Enter an interface name, such as eth0');
const GUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

/** What only one protocol asks for, by the row it is about. */
const CHECKS: Record<string, (s: Json) => Findings> = {
  shadowsocks: ({ method, password }) => ({
    password:
      textOf(method).startsWith('2022') && passwordTrouble(textOf(method), textOf(password)),
  }),
  wireguard: ({ secretKey, subnetIp, subnetCidr }) => ({
    secretKey: keyTrouble(secretKey),
    // Without how long the network is, the server goes on as if nothing were there.
    subnetIp:
      textOf(subnetIp) !== '' &&
      !isNetwork(`${textOf(subnetIp)}/${textOf(subnetCidr)}`) &&
      notNetwork('10.0.0.0/24')(textOf(subnetIp)),
  }),
  amneziawg: ({ server }) => {
    const s = server as Json;
    const [ip, six] = [textOf(s.subnetIp), textOf(s.ipv6Subnet)];
    return under('server', {
      ...tuningTroubles(s),
      privateKey: keyTrouble(s.privateKey),
      subnetIp: !ip ? must() : !isIpv4(ip) && notNetwork('10.8.1.0/24')(ip),
      externalInterface: badCard(s.externalInterface),
      ...(Boolean(s.ipv6Enabled) && {
        ipv6Subnet: !six
          ? must()
          : !(six.includes(':') && isNetwork(six)) && notNetwork('fd86:ea04:1115::/64')(six),
        ipv6ExternalInterface: badCard(s.ipv6ExternalInterface),
      }),
    });
  },
  masque: ({ address }) => ({
    address:
      (!all(address).length && must()) ||
      stray(all(address), isNetwork, notNetwork('10.14.0.1/24')) ||
      crowded(all(address)),
  }),
  tuic: (s) =>
    beyond(s, {
      'server.max_idle_time': whole(1, 86400, 0),
      'server.authentication_timeout': whole(1, 86400, 0),
      'server.max_udp_relay_packet_size': whole(1, 65245, 0),
    }),
  tun: ({ gateway, autoSystemDnsToGateway, guid }) => ({
    gateway:
      stray(all(gateway), isNetwork, notNetwork('10.0.0.1/16')) ||
      (Boolean(autoSystemDnsToGateway) && !all(gateway).length && must()),
    guid:
      textOf(guid) !== '' &&
      !GUID.test(textOf(guid)) &&
      L(
        '格式：xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx',
        'Format: xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx',
      ),
  }),
};

export const ownTroubles = (v: Values): Problems =>
  under('v.settings', CHECKS[v.protocol]?.(v.settings as Json) ?? {});
