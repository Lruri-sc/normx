import { NIC, SESSION } from './options';
import { SET } from './types';
import type { Category } from './types';

const ALL = ['全部', 'All'] as const;
const AUTO = ['自动', 'Automatic'] as const;

export const ACCESS: Category = {
  id: 'access',
  name: ['访问', 'Access'],
  groups: ({ sheet, ways, cards }) => [
    {
      rows: [
        [
          'webPort',
          'num',
          ['端口', 'Port'],
          SET,
          sheet.get('webPort') === 2053
            ? ['默认端口，建议修改', 'Default port. Changing it is recommended.']
            : ['面板的访问端口', 'Port used to access the panel'],
        ],
        [
          'webBasePath',
          'text',
          ['路径', 'Path'],
          SET,
          String(sheet.get('webBasePath') ?? '/').replaceAll('/', '')
            ? [
                '使用自定义路径可避免登录页被扫描',
                'A custom path keeps scanners away from the sign-in page',
              ]
            : [
                '建议使用自定义路径，避免登录页被扫描',
                'Use a custom path to keep scanners away from the sign-in page',
              ],
        ],
        [
          'webDomain',
          'text',
          ['域名', 'Domain'],
          SET,
          ['仅允许通过该域名访问', 'Only allow access through this domain'],
          ['不限', 'Any'],
        ],
        ['sessionMaxAge', 'pick', ['登录有效期', 'Session duration'], SET, null, SESSION],
      ],
    },
    {
      name: ['证书', 'Certificate'],
      rows: [
        [
          'webCertFile',
          'text',
          ['证书文件', 'Certificate file'],
          SET,
          null,
          ['/root/cert/fullchain.pem', '/root/cert/fullchain.pem'],
        ],
        [
          'webKeyFile',
          'text',
          ['私钥文件', 'Private key file'],
          SET,
          sheet.get('webCertFile')
            ? null
            : [
                '可在服务器上运行 x-ui，选择第 20 项申请证书',
                'To get one, run x-ui on the server and choose item 20',
              ],
          ['/root/cert/privkey.pem', '/root/cert/privkey.pem'],
        ],
      ],
    },
    {
      name: ['网络', 'Network'],
      rows: [
        ['webListen', 'text', ['监听 IP', 'Listen IP'], SET, null, ALL],
        [
          'trustedProxyCIDRs',
          'text',
          ['可信代理', 'Trusted proxies'],
          SET,
          [
            '使用 Nginx 或 CDN 反向代理时，填写其 IP 网段',
            'If the panel is behind Nginx or a CDN, enter its IP ranges',
          ],
        ],
        [
          'panelOutbound',
          'pick',
          ['面板出站', 'Panel outbound'],
          SET,
          [
            '用于检查更新、发送通知和下载数据',
            'Used for update checks, notifications and downloads',
          ],
          [['', ['直连', 'Direct']], ...ways],
        ],
        ['networkTrafficMode', 'pick', ['网速统计网卡', 'Interface for speed'], SET, null, NIC],
        [
          'networkTrafficInterface',
          'pick',
          ['网卡', 'Interface'],
          SET,
          null,
          cards,
          ['networkTrafficMode', (mode: string) => mode === 'manual'],
        ],
      ],
    },
    {
      name: ['公网 IP', 'Public IP'],
      rows: [
        [
          'publicIpRefreshMinutes',
          'num.min',
          ['检查间隔', 'Check interval'],
          '',
          null,
          ['仅检查一次', 'Once only'],
        ],
        ['publicIpv6Detect', 'sw', ['检测 IPv6', 'Detect IPv6']],
        ['publicIpv4Override', 'text', ['手动指定 IPv4', 'Manual IPv4'], SET, null, AUTO],
        ['publicIpv6Override', 'text', ['手动指定 IPv6', 'Manual IPv6'], SET, null, AUTO],
      ],
    },
  ],
};
