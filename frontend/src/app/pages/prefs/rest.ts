import { createElement } from 'react';

import { backup, backupForSqlite, onPostgres } from '../../data/panel';
import type { SpeedUnit } from '../../ui/format';
import type { Option } from '../../ui/form';
import type { Pair } from '../../ui/lang';
import { DRAWINGS } from '../../ui/pens';
import type { Drawing } from '../../ui/pens';
import type { Mode } from '../../ui/theme';
import { Sample } from '../../ui/wave';
import { Version } from '../update';
import { CALENDAR, zones } from './options';
import { SET } from './types';
import type { Category, Group } from './types';

const MODES: Option[] = [
  ['system' satisfies Mode, ['跟随系统', 'System']],
  ['light' satisfies Mode, ['浅色', 'Light']],
  ['dark' satisfies Mode, ['深色', 'Dark']],
];
const LANGS: Option[] = [
  ['zh', ['中文', '中文']],
  ['en', ['English', 'English']],
];
const WAYS: Record<Drawing, Pair> = {
  mirror: ['双向', 'Mirrored'],
  line: ['折线', 'Lines'],
  area: ['面积', 'Area'],
  bars: ['柱状', 'Bars'],
  rows: ['分行', 'Rows'],
  dots: ['点阵', 'Dots'],
};
const CHARTS = DRAWINGS.map((as): Option => [
  as,
  WAYS[as],
  undefined,
  createElement(Sample, { as }),
]);
const SPEEDS: Option[] = [
  ['bytes' satisfies SpeedUnit, ['MB/s', 'MB/s']],
  ['bits' satisfies SpeedUnit, ['Mbps', 'Mbps']],
];

export const SERVERS: Category = {
  id: 'servers',
  name: ['服务器', 'Servers'],
  groups: () => [
    {
      name: ['本机', 'This server'],
      rows: [
        [
          'serverName',
          'text',
          ['名称', 'Name'],
          SET,
          ['用于在多服务器管理中区分本机', 'Identifies this server when others are connected'],
          ['本机', 'This server'],
        ],
      ],
    },
    {
      name: ['服务器通信', 'Server communication'],
      rows: [
        [
          'mtls',
          'go',
          ['双向 TLS（mTLS）', 'Mutual TLS (mTLS)'],
          SET,
          [
            '双方均需验证证书，令牌泄露时也无法连接',
            'Both sides present a certificate, so a leaked token isn’t enough',
          ],
          '/settings/servers/mtls',
        ],
        ['nodeTrafficFetchTimeout', 'num.sec', ['流量同步超时', 'Traffic sync timeout']],
      ],
    },
  ],
};

/** What the database's own housekeeping is up to, where there is something to say. */
const TIDYING: Record<string, Pair> = {
  not_configured: [
    '请先在服务器上运行 x-ui，在 PostgreSQL 菜单中配置自动维护',
    'First run x-ui on the server and set up automatic maintenance in the PostgreSQL menu',
  ],
  unsupported: ['当前环境不支持', 'Not supported in this environment'],
  running: ['维护中…', 'Running…'],
  skipped: ['上次检查时无需维护', 'Nothing to do last time'],
  last_run_successful: ['上次维护成功', 'Last run succeeded'],
  recovery_required: [
    '上次维护未完成，请在服务器上运行 x-ui，在 PostgreSQL 菜单中处理',
    'The last run didn’t finish. Run x-ui on the server and check the PostgreSQL menu.',
  ],
};
const tidying = (status: string): Group => ({
  name: ['PostgreSQL', 'PostgreSQL'],
  rows: [
    [
      'postgresAutoMaintenanceEnabled',
      'sw',
      ['数据库自动维护', 'Automatic database maintenance'],
      SET,
      TIDYING[status],
    ],
    [
      'postgresAutoMaintenanceTime',
      'text',
      ['维护时间', 'Time'],
      SET,
      null,
      ['04:00', '04:00'],
      'postgresAutoMaintenanceEnabled',
    ],
  ],
});

export const BACKUP: Category = {
  id: 'backup',
  name: ['备份与更新', 'Backup and updates'],
  groups: ({ sheet }) => [
    {
      name: ['备份', 'Backup'],
      rows: [
        [
          'download',
          'go',
          ['下载备份', 'Download backup'],
          onPostgres() ? ['x-ui.dump', 'x-ui.dump'] : ['x-ui.db', 'x-ui.db'],
          null,
          backup,
        ],
        [
          'restore',
          'go',
          ['从备份恢复', 'Restore from backup'],
          SET,
          null,
          '/settings/backup/restore',
        ],
        [
          'migrate',
          'go',
          ['导出迁移文件', 'Export for migration'],
          onPostgres() ? ['x-ui.db', 'x-ui.db'] : ['x-ui.dump', 'x-ui.dump'],
          onPostgres()
            ? ['用于 SQLite 面板', 'For SQLite panels']
            : ['用于 PostgreSQL 面板', 'For PostgreSQL panels'],
          backupForSqlite,
        ],

        [
          'tgBotBackup',
          'sw',
          ['随定时报告发送备份到 Telegram', 'Send a backup with each Telegram report'],
          SET,
          sheet.get('tgBotEnable')
            ? null
            : ['需先开启 Telegram 通知', 'Requires Telegram notifications'],
        ],
        [
          'discordBotBackup',
          'sw',
          ['随定时报告发送备份到 Discord', 'Send a backup with each Discord report'],
          SET,
          sheet.get('discordBotEnable')
            ? null
            : ['需先开启 Discord 通知', 'Requires Discord notifications'],
        ],
      ],
    },
    {
      name: ['更新', 'Updates'],
      lead: createElement(Version),
      rows: [
        [
          'devChannelEnable',
          'sw',
          ['接收开发版更新', 'Receive development builds'],
          SET,
          ['开发版不稳定，且无法自动降级', 'Unstable, and can’t be downgraded automatically'],
        ],
      ],
    },
    ...(onPostgres() ? [tidying(String(sheet.get('postgresAutoMaintenanceStatus') ?? ''))] : []),
  ],
};

/** Not part of what is applied together: these change at once. */
export const LIVE = ['mode', 'lang', 'unit', 'chart', 'devChannelEnable'];
export const LOOK: Category = {
  id: 'look',
  name: ['外观与语言', 'Appearance and language'],
  groups: () => [
    {
      name: ['当前浏览器', 'This browser'],
      rows: [
        ['mode', 'pick', ['外观', 'Appearance'], SET, null, MODES],
        ['lang', 'pick', ['语言', 'Language'], SET, null, LANGS],
        ['unit', 'pick', ['网速单位', 'Speed unit'], SET, null, SPEEDS],
        ['chart', 'pick', ['波形图', 'Chart style'], SET, null, CHARTS],
      ],
    },
    {
      name: ['全局', 'Panel-wide'],
      rows: [
        [
          'timeLocation',
          'pick',
          ['时区', 'Time zone'],
          SET,
          ['用于定时报告和流量重置', 'Used for scheduled reports and traffic resets'],
          zones,
        ],
        ['datepicker', 'pick', ['日历', 'Calendar'], SET, null, CALENDAR],
      ],
    },
  ],
};

export const dev = (tokens?: number, mcp?: { at: string; copy: () => void }): Category => ({
  id: 'dev',
  name: ['开发者', 'Developer'],
  groups: () => [
    {
      rows: [
        [
          'tokens',
          'go',
          ['API 令牌', 'API tokens'],
          tokens === undefined ? SET : tokens ? [`${tokens}`, `${tokens}`] : ['未添加', 'None'],
          ['用于第三方程序访问面板 API', 'Lets other programs use the panel API'],
          '/settings/dev/tokens',
        ],
        ['docs', 'go', ['API 文档', 'API reference'], SET, null, '/api-docs'],
      ],
    },
    {
      name: ['MCP', 'MCP'],
      rows: [
        [
          'mcpEnable',
          'sw',
          ['AI 助手（MCP）', 'AI assistants (MCP)'],
          SET,
          ['需使用完整权限的 API 令牌', 'Requires an API token with full access'],
        ],
        mcp && ['mcp.at', 'go', ['MCP 地址', 'MCP URL'], [mcp.at, mcp.at], null, mcp.copy],
      ],
    },
    {
      name: ['流量数据推送', 'Traffic push'],
      rows: [
        ['externalTrafficInformEnable', 'sw', ['启用推送', 'Enable']],
        [
          'externalTrafficInformURI',
          'text',
          ['推送地址', 'URL'],
          SET,
          null,
          ['https://', 'https://'],
          'externalTrafficInformEnable',
        ],
        [
          'externalTrafficInformInterval',
          'num.sec',
          ['推送间隔', 'Interval'],
          SET,
          null,
          null,
          'externalTrafficInformEnable',
        ],
      ],
    },
  ],
});
