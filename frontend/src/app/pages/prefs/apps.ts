import { PRESETS } from '../../data/happ';
import type { Row, Rows, When } from '../../ui/form';
import type { Pair } from '../../ui/lang';
import { APP_RULES as O, TRI } from './options';
import { SET } from './types';

export interface AppGroup {
  name: Pair;
  rows: Rows;
}

const URL_HINT = ['https://', 'https://'] as const;
const link = (key: string, name: Pair, when?: When, note?: Pair): Row => [
  key,
  'text',
  name,
  SET,
  note,
  URL_HINT,
  when,
];
const PACKAGES: Pair = [
  'com.google.chrome\norg.telegram.messenger',
  'com.google.chrome\norg.telegram.messenger',
];
const ROUTED: When = 'subEnableRouting';
const listed = (key: string, name: Pair, like: string): Row => [
  `subRoutingRules.${key}`,
  'long',
  name,
  '',
  null,
  [like, like],
];

export const HAPP: AppGroup[] = [
  {
    name: ['常规', 'General'],
    rows: [
      [
        'subHappAutoDetect',
        'sw',
        ['向 Happ 客户端下发以下设置', 'Send these settings to Happ clients'],
      ],
      ['happLinkEnable', 'sw', ['加密订阅链接', 'Encrypt subscription link']],
      ['subHideSettings', 'sw', ['隐藏服务器配置', 'Hide server settings']],
      ['subHappAlwaysHwid', 'sw', ['强制开启设备识别（HWID）', 'Require device ID (HWID)']],
    ],
  },
  {
    name: ['分流', 'Routing'],
    rows: [
      ['subEnableRouting', 'sw', ['下发分流规则', 'Send routing rules']],
      ['subRoutingRules.preset', 'pick', ['预设规则', 'Preset'], '', null, PRESETS, ROUTED],
      [
        'subRoutingRules.ads',
        'sw',
        ['拦截广告', 'Block ads'],
        false,
        null,
        null,
        [ROUTED, ['subRoutingRules.preset', (p: string) => Boolean(p) && p !== 'off']],
      ],
    ],
  },
  {
    name: ['横幅', 'Banner'],
    rows: [
      [
        'subHappSubInfoText',
        'text',
        ['文字', 'Text'],
        SET,
        [
          '显示在客户端顶部，最多 200 个字符',
          'Shown at the top of the client, up to 200 characters',
        ],
      ],
      ['subHappSubInfoColor', 'pick', ['颜色', 'Color'], SET, null, O.color, 'subHappSubInfoText'],
      [
        'subHappSubInfoButtonText',
        'text',
        ['按钮文字', 'Button text'],
        SET,
        ['最多 25 个字符', 'Up to 25 characters'],
        null,
        'subHappSubInfoText',
      ],
      link(
        'subHappSubInfoButtonLink',
        ['按钮链接', 'Button link'],
        ['subHappSubInfoText', 'subHappSubInfoButtonText'],
      ),
    ],
  },
  {
    name: ['到期', 'Expiry'],
    rows: [
      [
        'subHappSubExpire',
        'sw',
        ['到期或流量用尽时显示横幅', 'Show a banner on expiry or when data runs out'],
      ],
      link('subHappSubExpireButtonLink', ['续费链接', 'Renewal link'], 'subHappSubExpire'),
      ['subHappNotificationExpire', 'sw', ['到期前 3 天提醒', 'Remind 3 days before expiry']],
    ],
  },
  {
    name: ['连接', 'Connection'],
    rows: [
      ['subHappAutoConnect', 'sw', ['启动时自动连接', 'Connect on launch']],
      [
        'subHappAutoConnectType',
        'pick',
        ['默认服务器', 'Default server'],
        SET,
        null,
        O.connect,
        'subHappAutoConnect',
      ],
      ['subHappPingType', 'pick', ['延迟测试方式', 'Latency test method'], SET, null, O.ping],
      ['subHappExcludeApns', 'sw', ['Apple 推送直连', 'Bypass the proxy for Apple push']],
      [
        'subHappExcludeRoutes',
        'text',
        ['直连网段', 'Direct IP ranges'],
        SET,
        ['多个用逗号分隔', 'Separate with commas'],
        ['192.168.0.0/16, 10.0.0.0/8', '192.168.0.0/16, 10.0.0.0/8'],
      ],
      [
        'subHappLocalProxyAuth',
        'pick',
        ['本地代理密码', 'Local proxy password'],
        SET,
        [
          '未设置密码时，设备上的其他应用也可使用本地代理',
          'Without a password, other apps on the device can use the local proxy',
        ],
        O.auth,
      ],
      [
        'subHappPerAppMode',
        'pick',
        ['Android 分应用代理', 'Android per-app proxy'],
        SET,
        null,
        O.apps,
      ],
      [
        'subHappPerAppList',
        'long',
        ['应用包名', 'Package names'],
        SET,
        ['多个用逗号分隔', 'Separate with commas'],
        ['com.google.chrome, org.telegram.messenger', 'com.google.chrome, org.telegram.messenger'],
        ['subHappPerAppMode', (mode: string) => Boolean(mode) && mode !== 'off'],
      ],
      [
        'subHappNoLimit',
        'sw',
        ['提高内存上限', 'Raise the memory limit'],
        SET,
        ['连接更稳定，测试功能', 'More stable, beta'],
      ],
      ['subHappTunMode', 'pick', ['桌面版 TUN 网络栈', 'Desktop TUN stack'], SET, null, O.stack],
      ['subHappTunType', 'pick', ['桌面版 TUN 内核', 'Desktop TUN core'], SET, null, O.core],
    ],
  },
  {
    name: ['迁移', 'Migration'],
    rows: [
      [
        'subHappProviderId',
        'text',
        ['服务商 ID', 'Provider ID'],
        SET,
        ['由 Happ 分配，迁移时需要', 'Assigned by Happ, required for migration'],
      ],
      link('subHappNewUrl', ['新订阅地址', 'New subscription URL'], undefined, [
        '设置后，客户端将自动切换',
        'Clients switch to it automatically',
      ]),
      link('subHappFallbackUrl', ['备用订阅地址', 'Fallback subscription URL']),
      [
        'subHappColorProfile',
        'long',
        ['iOS 主题颜色', 'iOS colors'],
        SET,
        [
          'JSON 格式，填写 resetcolors 可恢复默认',
          'JSON. Enter resetcolors to restore the defaults.',
        ],
      ],
    ],
  },
];
/** What the chosen set of rules says, list by list. */
export const HAPP_LISTS: Rows = [
  listed('DirectSites', ['直连域名', 'Direct domains'], 'geosite:cn\ndomain:example.com'),
  listed('DirectIp', ['直连 IP', 'Direct IPs'], 'geoip:cn\n192.168.0.0/16'),
  listed('ProxySites', ['代理域名', 'Proxied domains'], 'geosite:google'),
  listed('ProxyIp', ['代理 IP', 'Proxied IPs'], '1.1.1.1/32'),
  listed('BlockSites', ['拦截域名', 'Blocked domains'], 'geosite:category-ads-all'),
  listed('BlockIp', ['拦截 IP', 'Blocked IPs'], 'geoip:phishing'),
];
export const HAPP_TEXT: Rows = [
  [
    'subRoutingRules.text',
    'long',
    ['完整规则', 'Full rules'],
    '',
    [
      'JSON、happ:// 链接，或规则文件的 https:// 地址',
      'JSON, a happ:// link, or the https:// URL of the rules',
    ],
    ['happ://routing/onadd/…', 'happ://routing/onadd/…'],
  ],
];

const isOn = (key: string): When => [key, (v: string) => v === '1'];
/** What it should look like, shown while it is empty. */
const hint = (key: string, name: Pair, like: string, when?: When, note?: Pair): Row => [
  key,
  'text',
  name,
  SET,
  note,
  [like, like],
  when,
];
const PER_APP = isOn('subIncyPerAppEnable');
const PIECES = isOn('subIncyFragmentationEnable');
const NOISES = isOn('subIncyNoisesEnable');
const RESOLVE = isOn('subIncyResolveEnable');

export const INCY: AppGroup[] = [
  {
    name: ['常规', 'General'],
    rows: [
      [
        'subIncyAppAutoDetect',
        'sw',
        ['向 Incy 客户端下发以下设置', 'Send these settings to Incy clients'],
      ],
      ['subIncyProfileDescription', 'text', ['订阅说明', 'Description'], SET],
      [
        'subIncySortOrder',
        'pick',
        ['服务器排序', 'Server order'],
        SET,
        [
          '移动端仅对该订阅生效，桌面端对全部订阅生效',
          'Applies to this subscription on mobile and to all of them on desktop',
        ],
        O.sort,
      ],
      [
        'subIncySupportEmail',
        'text',
        ['客服邮箱', 'Support email'],
        SET,
        null,
        ['help@example.com', 'help@example.com'],
      ],
      link('subIncyAnnounceUrl', ['公告链接', 'Announcement link']),
      link('subIncyPremiumUrl', ['Premium 按钮链接', 'Premium button link']),
    ],
  },
  {
    name: ['横幅', 'Banner'],
    rows: [
      [
        'subIncyBannerText',
        'text',
        ['文字', 'Text'],
        SET,
        ['仅对 Premium 服务商有效', 'Premium providers only'],
      ],
      ['subIncyBannerButtonText', 'text', ['按钮文字', 'Button text'], SET],
      link('subIncyBannerButtonUrl', ['按钮链接', 'Button link'], 'subIncyBannerButtonText'),
      hint('subIncyBannerBgColor', ['背景色', 'Background color'], '#E53E3E'),
      hint(
        'subIncyBannerButtonColor',
        ['按钮颜色', 'Button color'],
        '#38A169',
        'subIncyBannerButtonText',
      ),
    ],
  },
  {
    name: ['隐私', 'Privacy'],
    rows: [
      [
        'subIncyHideUrl',
        'pick',
        ['隐藏订阅链接', 'Hide subscription link'],
        SET,
        [
          '分享、复制、二维码和备份中均不包含订阅链接',
          'Excluded from sharing, copying, QR codes and backups',
        ],
        TRI,
      ],
      ['subIncyHideCheck', 'pick', ['隐藏“检查”按钮', 'Hide the Check button'], SET, null, TRI],
    ],
  },
  {
    name: ['分流', 'Routing'],
    rows: [
      ['subIncyEnableRouting', 'sw', ['下发分流规则', 'Send routing rules']],
      [
        'subIncyRoutingRules',
        'long',
        ['规则', 'Rules'],
        SET,
        [
          'incy:// 链接，或规则文件的 https:// 地址',
          'An incy:// link, or the https:// URL of the rules',
        ],
        ['incy://routing/onadd/…', 'incy://routing/onadd/…'],
        'subIncyEnableRouting',
      ],
      [
        'subIncyPerAppEnable',
        'pick',
        ['Android 分应用代理', 'Android per-app proxy'],
        SET,
        ['关闭后，用户自行选择的应用也不生效', 'When off, the user’s own choice is ignored too'],
        TRI,
      ],
      ['subIncyPerAppMode', 'pick', ['代理范围', 'Mode'], SET, null, O.incyApps, PER_APP],
      [
        'subIncyPerAppList',
        'long',
        ['应用包名', 'Package names'],
        SET,
        ['每行一个，或填写文本文件的地址', 'One per line, or the URL of a text file'],
        PACKAGES,
        PER_APP,
      ],
    ],
  },
  {
    name: ['连接', 'Connection'],
    rows: [
      [
        'subIncyNoLimitEnabled',
        'pick',
        ['iOS 低内存模式', 'iOS low-memory mode'],
        SET,
        [
          'iOS 限制内存为 50 MB，开启后可减少断连',
          'iOS limits memory to 50 MB. This reduces disconnects.',
        ],
        TRI,
      ],
      ['subIncyFragmentationEnable', 'pick', ['分片', 'Fragmentation'], SET, null, TRI],
      ['subIncyFragmentPackets', 'pick', ['分片的数据包', 'Packets'], SET, null, O.packets, PIECES],
      hint('subIncyFragmentLength', ['分片大小（字节）', 'Fragment size (bytes)'], '10-30', PIECES),
      hint('subIncyFragmentInterval', ['分片间隔（毫秒）', 'Interval (ms)'], '20-40', PIECES),
      [
        'subIncyNoisesEnable',
        'pick',
        ['噪声', 'Noise'],
        SET,
        ['握手前发送随机 UDP 数据包', 'Sends random UDP packets before the handshake'],
        TRI,
      ],
      ['subIncyNoisesType', 'pick', ['噪声类型', 'Noise type'], SET, null, O.noise, NOISES],
      hint('subIncyNoisesPacket', ['噪声内容', 'Noise content'], '10-20', NOISES, [
        '类型为随机时，填写长度范围',
        'For random noise, enter a length range',
      ]),
      hint('subIncyNoisesDelay', ['噪声延迟（毫秒）', 'Noise delay (ms)'], '10-50', NOISES),
      [
        'subIncyResolveEnable',
        'pick',
        ['使用 DoH 解析服务器地址', 'Resolve server addresses over DoH'],
        SET,
        null,
        TRI,
      ],
      hint(
        'subIncyResolveDnsDomain',
        ['DoH 地址', 'DoH URL'],
        'https://dns.example.com/dns-query',
        RESOLVE,
      ),
      hint('subIncyResolveDnsIp', ['DoH 服务器 IP', 'DoH server IP'], '1.1.1.1', RESOLVE),
    ],
  },
];
