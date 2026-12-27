import { dnsWord } from '../../data/dns';
import { fetchingOf } from '../../data/geo';
import type { CoreDoc } from '../../data/core';
import { same2 } from '../../ui/lang';
import { CONNECTIONS, LEAVING, LOGGING, STATISTICS } from './core';
import { ORDER } from './options';
import { SET } from './types';
import type { Category } from './types';

export const kernel = (xray?: CoreDoc['xray']): Category => ({
  id: 'core',
  name: ['内核', 'Core'],
  groups: () => [
    {
      rows: [
        [
          'geo',
          'go',
          ['Geo 数据', 'Geo data'],
          xray && fetchingOf(xray).cron
            ? ['自动更新', 'Automatic updates']
            : ['手动更新', 'Manual updates'],
          ['用于在路由规则中匹配网站和国家', 'Used by routing rules to match sites and countries'],
          '/network/geo',
        ],
        ['dns', 'go', ['DNS', 'DNS'], xray ? same2(dnsWord(xray)) : SET, null, '/network/dns'],
        [
          'config',
          'go',
          ['完整配置', 'Full configuration'],
          ['JSON', 'JSON'],
          null,
          '/network/config',
        ],
      ],
    },
    { name: ['日志', 'Logs'], rows: LOGGING },
    {
      name: ['断开连接', 'Disconnecting users'],
      rows: [
        [
          'restartXrayOnClientDisable',
          'sw',
          [
            '停用用户时重启 Xray，立即断开其连接',
            'Restart Xray to disconnect disabled users immediately',
          ],
        ],
        [
          'restartXrayOnClientDepleted',
          'sw',
          ['流量用尽或到期时同样处理', 'Also when data runs out or a user expires'],
        ],
        [
          'ipLimitAllowlist',
          'text',
          ['IP 限制白名单', 'IP limit allowlist'],
          SET,
          ['如办公室共用的公网 IP', 'Such as a shared office IP'],
        ],
      ],
    },
    { name: ['出站', 'Outbound'], rows: LEAVING },
    {
      name: ['入站', 'Inbound'],
      rows: [
        ['inboundListOrder', 'pick', ['排列顺序', 'Order'], SET, null, ORDER],
        [
          'realityScanCandidates',
          'long',
          ['REALITY 目标网站候选', 'REALITY target candidates'],
          SET,
          ['每行一个', 'One per line'],
          ['www.microsoft.com:443', 'www.microsoft.com:443'],
        ],
      ],
    },
    { name: ['统计', 'Statistics'], rows: STATISTICS },
    { name: ['连接', 'Connections'], rows: CONNECTIONS },
  ],
});
