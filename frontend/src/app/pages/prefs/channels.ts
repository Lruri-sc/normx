import type { Channel } from '../../data/settings';
import type { Row } from '../../ui/form';
import type { Pair } from '../../ui/lang';
import { LANG, REPORT, TLS, WECHAT } from './options';
import { SET } from './types';
import type { Group } from './types';
import { NB } from '../../ui/lang';

const report = (key: string, on?: string): Row => [
  key,
  'pick',
  ['定时报告', 'Scheduled report'],
  SET,
  null,
  REPORT,
  on,
];
const language = (key: string): Row => [key, 'pick', ['通知语言', 'Language'], SET, null, LANG];
const CONTENT = ['内容', 'Content'] as const;

export const CHANNEL_ROWS: Record<Channel, readonly Group[]> = {
  telegram: [
    {
      rows: [
        ['tgBotEnable', 'sw', ['Telegram 通知', 'Telegram notifications']],
        [
          'tgBotToken',
          'secret',
          ['机器人令牌', 'Bot token'],
          SET,
          ['从 @BotFather 获取', 'Get one from @BotFather'],
        ],
        [
          'tgBotChatId',
          'text',
          ['管理员 Chat ID', 'Admin chat ID'],
          SET,
          [
            `多个 ID 用逗号分隔，群组话题填写“群组${NB}ID:话题${NB}ID”`,
            'Separate multiple IDs with commas. For a group topic, enter groupID:topicID.',
          ],
          ['100000001', '100000001'],
        ],
      ],
    },
    { name: CONTENT, rows: [report('tgRunTime'), language('tgLang')] },
    {
      name: ['网络', 'Network'],
      rows: [
        [
          'tgBotProxy',
          'text',
          ['代理地址', 'Proxy URL'],
          SET,
          ['也可在“访问”中设置面板出站', 'You can also set a panel outbound under Access'],
          ['socks5://127.0.0.1:1080', 'socks5://127.0.0.1:1080'],
        ],
        [
          'tgBotAPIServer',
          'text',
          ['自定义 API 服务器', 'Custom API server'],
          SET,
          null,
          ['官方', 'Official'],
        ],
      ],
    },
  ],
  email: [
    {
      rows: [
        ['smtpEnable', 'sw', ['邮件通知', 'Email notifications']],
        [
          'smtpTo',
          'text',
          ['收件人', 'Recipients'],
          SET,
          ['多个地址用逗号分隔', 'Separate with commas'],
          ['you@example.com', 'you@example.com'],
        ],
      ],
    },
    {
      name: ['SMTP 服务器', 'SMTP server'],
      rows: [
        ['smtpHost', 'text', ['主机', 'Host'], SET, null, ['smtp.example.com', 'smtp.example.com']],
        ['smtpPort', 'num', ['端口', 'Port']],
        ['smtpEncryptionType', 'pick', ['加密', 'Encryption'], SET, null, TLS],
        ['smtpUsername', 'text', ['用户名', 'Username'], SET],
        ['smtpPassword', 'secret', ['密码', 'Password'], SET],
      ],
    },
    {
      name: ['发件人', 'Sender'],
      rows: [
        [
          'smtpFrom',
          'text',
          ['地址', 'Address'],
          SET,
          null,
          ['与用户名相同', 'Same as the username'],
        ],
        ['smtpFromName', 'text', ['名称', 'Name'], SET],
      ],
    },
  ],
  discord: [
    {
      rows: [
        ['discordBotEnable', 'sw', ['Discord 通知', 'Discord notifications']],
        [
          'discordBotToken',
          'secret',
          ['机器人令牌', 'Bot token'],
          SET,
          [
            '在 Discord 开发者平台创建机器人，令牌位于 Bot 页面',
            'Create a bot in the Discord developer portal. The token is on the Bot page.',
          ],
        ],
        ['discordChannelId', 'text', ['频道 ID', 'Channel ID'], SET],
        [
          'discordAdminIds',
          'text',
          ['可执行命令的用户', 'Users allowed to run commands'],
          SET,
          [
            '填写 Discord 用户 ID，多个用逗号分隔。留空时机器人仅发送通知。',
            'Discord user IDs, separated by commas. Leave empty to only send notifications.',
          ],
          ['无', 'None'],
        ],
      ],
    },
    { name: CONTENT, rows: [report('discordRunTime'), language('discordLang')] },
  ],
  wechat: [
    {
      rows: [
        ['wechatEnable', 'sw', ['微信通知', 'WeChat notifications']],
        [
          'wechatMode',
          'pick',
          ['发送方式', 'Send through'],
          SET,
          [
            '群机器人仅支持企业微信群，发送到个人微信需使用自定义转发服务',
            'Group bots only work in WeCom groups. Personal WeChat needs a gateway of your own.',
          ],
          WECHAT,
        ],
        [
          'wechatWebhookURL',
          'secret',
          ['Webhook 地址', 'Webhook URL'],
          SET,
          ['地址包含密钥，保存后不再显示', 'Contains a key, so it isn’t shown again once saved'],
        ],
        [
          'wechatToken',
          'secret',
          ['令牌', 'Token'],
          SET,
          ['仅在接收方要求验证时填写', 'Only if the receiver requires one'],
          null,
          ['wechatMode', (mode: string) => mode === 'webhook'],
        ],
      ],
    },
    {
      name: CONTENT,
      rows: [
        ['wechatReportEnable', 'sw', ['发送定时报告', 'Send scheduled reports']],
        report('wechatRunTime', 'wechatReportEnable'),
        language('wechatLang'),
      ],
    },
  ],
};
/** Where to look once a test message has been sent. */
export const CHECK_AT: Record<Channel, Pair> = {
  telegram: ['请在 Telegram 中查看', 'Check Telegram'],
  email: ['请在收件箱中查看', 'Check the inbox'],
  discord: ['请在该频道中查看', 'Check the channel'],
  wechat: ['请在微信中查看', 'Check WeChat'],
};
