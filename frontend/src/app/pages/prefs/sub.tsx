import type { Row, When } from '../../ui/form';
import { L } from '../../ui/lang';
import { Act, Acts } from '../../ui/parts';
import { written } from '../../ui/lens';
import { Masks } from '../entry/masks';
import { DOMAIN } from './core';
import { HOSTS, HOURS, PROFILE, XUDP } from './options';
import { SET } from './types';
import type { Around, Category } from './types';
import { exampleOf, LINE_WORDS, USER_WORDS } from './words';

/** A whole profile brings rules and DNS of its own, so these only count without one. */
const SIMPLE: When = ['subJsonRoutingRules', (own: string) => !own];
const NONE = ['未设置', 'Not set'] as const;
const BUILT_IN = ['默认', 'Default'] as const;
const auto = (key: string, when: string[]): Row => [
  key,
  'text',
  ['User-Agent 匹配规则（正则）', 'User-Agent pattern (regex)'],
  SET,
  null,
  ['默认规则', 'Default rule'],
  when,
];

const names = ({ sheet }: Around) => {
  const row = (key: string, name: Row[2]): Row => [
    key,
    'tpl',
    name,
    SET,
    exampleOf(sheet.get(key)),
    LINE_WORDS,
  ];
  return {
    line: row('remarkTemplate', ['名称模板', 'Name template']),
    expired: row('subExpiredTemplate', ['到期后显示', 'When expired']),
    spent: row('subTrafficDepletedTemplate', ['流量用尽后显示', 'When out of data']),
  };
};

export const SUB: Category = {
  id: 'sub',
  name: ['订阅', 'Subscription'],
  groups(a) {
    const { sheet } = a;
    const { line, expired, spent } = names(a);
    const certs = Boolean(sheet.get('webCertFile')) && !sheet.get('subCertFile');
    return [
      {
        rows: [
          [
            'subTitle',
            'tpl',
            ['标题', 'Title'],
            SET,
            exampleOf(sheet.get('subTitle')) ?? ['显示在客户端中', 'Shown in clients'],
            USER_WORDS,
            null,
            NONE,
          ],
          [
            'subAnnounce',
            'tpl',
            ['公告', 'Announcement'],
            SET,
            exampleOf(sheet.get('subAnnounce')) ?? ['向全部用户显示', 'Shown to all users'],
            USER_WORDS,
            null,
            NONE,
          ],
          [
            'subSupportUrl',
            'tpl',
            ['联系方式', 'Contact'],
            SET,
            exampleOf(sheet.get('subSupportUrl')),
            USER_WORDS,
            null,
            ['https://t.me/…', 'https://t.me/…'],
          ],
          ['subUpdates', 'pick', ['客户端更新间隔', 'Client update interval'], SET, null, HOURS],
        ],
      },
      {
        name: ['订阅页面', 'Subscription page'],
        rows: [
          [
            'subPageEnable',
            'sw',
            ['在浏览器中打开时显示订阅页面', 'Show a page when opened in a browser'],
            SET,
            ['包含用量信息和导入步骤', 'Includes usage and setup steps'],
          ],
          [
            'subProfileMode',
            'pick',
            ['客户端中的网站按钮', 'Website button in clients'],
            SET,
            null,
            PROFILE,
          ],
          [
            'subProfileUrl',
            'tpl',
            ['网站地址', 'Website URL'],
            SET,
            exampleOf(sheet.get('subProfileUrl')),
            USER_WORDS,
            ['subProfileMode', (mode: string) => mode === 'custom'],
            ['https://', 'https://'],
          ],
          [
            'subThemeDir',
            'text',
            ['自定义页面模板', 'Custom page template'],
            SET,
            ['服务器上的文件夹路径', 'Path to a folder on the server'],
            BUILT_IN,
            'subPageEnable',
          ],
        ],
      },
      {
        name: ['线路名称', 'Configuration names'],
        rows: [
          line,
          [
            'subShowIdentityOnAllLinks',
            'sw',
            ['在每条线路名称中包含用户名', 'Include the username in every name'],
          ],
          ['subHostSortMode', 'pick', ['排序', 'Order'], SET, null, HOSTS],
          [
            'subInfoNodeEnable',
            'sw',
            ['单独显示用量信息', 'Show usage as a separate entry'],
            SET,
            [
              '在列表顶部添加一条，显示剩余流量和天数',
              'Adds an entry at the top with the data and days left',
            ],
          ],
        ],
      },
      {
        name: ['到期或流量用尽后', 'After expiry or out of data'],
        rows: [
          expired,
          spent,
          [
            'subCalendarExpireInclusive',
            'sw',
            [
              '每月 1 日到期时，显示为上月最后一天',
              'Show expiry on the 1st as the last day of the previous month',
            ],
          ],
        ],
      },
      {
        name: ['格式', 'Formats'],
        rows: [
          ['subEncrypt', 'sw', ['Base64 编码', 'Base64 encoding']],
          ['subJsonEnable', 'sw', ['JSON 订阅', 'JSON subscription']],
          [
            'subJsonAutoDetect',
            'sw',
            ['自动识别 JSON 客户端', 'Detect JSON clients'],
            SET,
            null,
            null,
            'subJsonEnable',
          ],
          auto('subJsonUserAgentRegex', ['subJsonEnable', 'subJsonAutoDetect']),
          [
            'subJsonAlwaysArray',
            'sw',
            ['单个配置也返回数组', 'Return an array for a single configuration'],
            SET,
            null,
            null,
            'subJsonEnable',
          ],
          ['subClashEnable', 'sw', ['Clash / Mihomo 订阅', 'Clash / Mihomo subscription']],
          [
            'subClashAutoDetect',
            'sw',
            ['自动识别 Clash 客户端', 'Detect Clash clients'],
            SET,
            null,
            null,
            'subClashEnable',
          ],
          auto('subClashUserAgentRegex', ['subClashEnable', 'subClashAutoDetect']),
        ],
      },
      {
        name: ['JSON 订阅内容', 'JSON subscription content'],
        when: 'subJsonEnable',
        rows: [
          [
            'mixes',
            'go',
            ['订阅负载均衡', 'Subscription load balancing'],
            SET,
            null,
            '/settings/sub/mix',
          ],
          ['subJsonMux.on', 'sw', ['Mux 多路复用', 'Mux']],
          [
            'subJsonMux.concurrency',
            'num',
            ['TCP 并发数', 'TCP concurrency'],
            SET,
            null,
            null,
            'subJsonMux.on',
          ],
          [
            'subJsonMux.xudp',
            'num',
            ['XUDP 并发数', 'XUDP concurrency'],
            SET,
            null,
            null,
            'subJsonMux.on',
          ],
          ['subJsonMux.quic', 'pick', ['UDP 443', 'UDP 443'], SET, null, XUDP, 'subJsonMux.on'],
          [
            'subJsonRoutingRules',
            'long',
            ['完整路由配置', 'Full routing profile'],
            SET,
            [
              '支持 JSON、happ:// 或 incy:// 链接、https:// 地址，设置后将替代下方的规则',
              'JSON, a happ:// or incy:// link, or an https:// URL. It replaces the rules below.',
            ],
          ],
          [
            'subJsonRules.block',
            'long',
            ['拦截', 'Block'],
            SET,
            ['支持域名和 IP，每行一个', 'Domains and IPs, one per line'],
            ['geosite:category-ads-all', 'geosite:category-ads-all'],
            SIMPLE,
          ],
          [
            'subJsonRules.direct',
            'long',
            ['直连', 'Direct'],
            SET,
            null,
            ['geosite:cn\ngeoip:cn\ngeoip:private', 'geosite:cn\ngeoip:cn\ngeoip:private'],
            SIMPLE,
          ],
          [
            'subJsonDomainStrategy',
            'pick',
            ['路由域名解析策略', 'Domain strategy for routing'],
            SET,
            null,
            DOMAIN,
            SIMPLE,
          ],
          [
            'subJsonDns',
            'long',
            ['DNS', 'DNS'],
            SET,
            ['完整的 dns 配置，或服务器数组', 'A full dns block, or an array of servers'],
            ['["https://1.1.1.1/dns-query"]', '["https://1.1.1.1/dns-query"]'],
            SIMPLE,
          ],
        ],
        more: (
          <>
            <p className="sub">{L('伪装（FinalMask）', 'Masks (FinalMask)')}</p>
            <Masks
              sheet={written(sheet, 'subJsonFinalMask')}
              scope={{ protocol: '', network: '', side: 'client', every: true }}
            />
          </>
        ),
      },
      {
        name: ['Clash 订阅内容', 'Clash subscription content'],
        when: 'subClashEnable',
        rows: [
          ['subClashEnableRouting', 'sw', ['包含路由规则', 'Include routing rules']],
          [
            'subClashRules',
            'long',
            ['规则或规则地址', 'Rules, or their URL'],
            SET,
            null,
            ['GEOSITE,cn,DIRECT', 'GEOSITE,cn,DIRECT'],
            'subClashEnableRouting',
          ],
          [
            'subClashRemoteDNS',
            'sw',
            ['使用远程规则中的 DNS', 'Use DNS from remote rules'],
            SET,
            null,
            null,
            'subClashEnableRouting',
          ],
        ],
      },
      {
        name: ['地址', 'Address'],
        rows: [
          ['subEnable', 'sw', ['启用订阅服务', 'Enable the subscription service']],
          ['subPort', 'num', ['端口', 'Port'], SET, null, null, 'subEnable'],
          [
            'subPath',
            'text',
            ['路径', 'Path'],
            SET,
            sheet.get('subPath') === '/sub/'
              ? ['默认路径，建议修改', 'Default path. Changing it is recommended.']
              : null,
            null,
            'subEnable',
          ],
          [
            'subJsonPath',
            'text',
            ['JSON 路径', 'JSON path'],
            SET,
            sheet.get('subJsonPath') === '/json/'
              ? ['默认路径，建议修改', 'Default path. Changing it is recommended.']
              : null,
            null,
            ['subEnable', 'subJsonEnable'],
          ],
          [
            'subClashPath',
            'text',
            ['Clash 路径', 'Clash path'],
            SET,
            null,
            null,
            ['subEnable', 'subClashEnable'],
          ],
          [
            'subDomain',
            'text',
            ['域名', 'Domain'],
            SET,
            null,
            ['与面板相同', 'Same as the panel'],
            'subEnable',
          ],
          ['subListen', 'text', ['监听 IP', 'Listen IP'], SET, null, ['全部', 'All'], 'subEnable'],
          ['subCertFile', 'text', ['证书文件', 'Certificate file'], SET, null, NONE, 'subEnable'],
          ['subKeyFile', 'text', ['私钥文件', 'Private key file'], SET, null, NONE, 'subEnable'],
          ['subURI', 'text', ['反向代理地址', 'Reverse proxy URL'], SET, null, NONE, 'subEnable'],
          [
            'subJsonURI',
            'text',
            ['JSON 反向代理地址', 'JSON reverse proxy URL'],
            SET,
            null,
            NONE,
            ['subEnable', 'subJsonEnable'],
          ],
          [
            'subClashURI',
            'text',
            ['Clash 反向代理地址', 'Clash reverse proxy URL'],
            SET,
            null,
            NONE,
            ['subEnable', 'subClashEnable'],
          ],
        ],
        more: certs && (
          <Acts>
            <Act
              onPress={() =>
                sheet.putAll('subCertFile', {
                  subCertFile: sheet.get('webCertFile'),
                  subKeyFile: sheet.get('webKeyFile'),
                })
              }
            >
              {L('使用面板的证书', 'Use the panel’s certificate')}
            </Act>
          </Acts>
        ),
      },
      {
        name: ['限制', 'Limits'],
        rows: [
          ['subRateLimitEnable', 'sw', ['限制请求频率', 'Rate limit']],
          [
            'subRateLimit',
            'num.times',
            ['每分钟请求上限', 'Max requests per minute'],
            SET,
            null,
            null,
            'subRateLimitEnable',
          ],
          [
            'subHwidRejectWithConfig',
            'sw',
            [
              '设备超限时，返回一条不可用的线路',
              'Return a placeholder when the device limit is exceeded',
            ],
            SET,
            ['关闭时返回 404', 'When off, clients get a 404'],
          ],
          [
            'subHwidManualImportOnPage',
            'sw',
            [
              '限制设备时，仍在页面中显示单条线路',
              'Show single configurations even with a device limit',
            ],
          ],
          [
            'externalSubUserAgent',
            'text',
            ['获取外部订阅的 User-Agent', 'User-Agent for external subscriptions'],
          ],
        ],
      },
      {
        name: ['客户端专用设置', 'Client-specific settings'],
        rows: [
          [
            'happ',
            'go',
            ['Happ', 'Happ'],
            sheet.get('subHappAutoDetect') ? ['已开启', 'On'] : ['未开启', 'Off'],
            null,
            '/settings/sub/happ',
          ],
          [
            'incy',
            'go',
            ['Incy', 'Incy'],
            sheet.get('subIncyAppAutoDetect') ? ['已开启', 'On'] : ['未开启', 'Off'],
            null,
            '/settings/sub/incy',
          ],
        ],
      },
    ];
  },
};
