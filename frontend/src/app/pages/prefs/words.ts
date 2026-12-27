import { REMARK_VARIABLES, SUBSCRIPTION_METADATA_VARIABLES } from '@/lib/remark/remarkVariables';
import { previewRemark } from '@/lib/remark/remarkVariables';

import type { Option } from '../../ui/form';
import { L, T } from '../../ui/lang';
import type { Pair } from '../../ui/lang';

/** Words the server fills in for each user: what they are called, and one example. */
const WORDS: Record<string, readonly [name: Pair, sample?: Pair]> = {
  EMAIL: [
    ['用户名', 'Username'],
    ['小林', 'john'],
  ],
  INBOUND: [
    ['入站', 'Inbound'],
    ['东京', 'Tokyo'],
  ],
  HOST: [['对外地址', 'Public address']],
  COMMENT: [
    ['备注', 'Note'],
    ['同事', 'colleague'],
  ],
  TRAFFIC_LEFT: [['剩余流量', 'Data left']],
  TRAFFIC_USED: [['已用流量', 'Data used']],
  TRAFFIC_TOTAL: [['总流量', 'Data in total']],
  USAGE_PERCENTAGE: [['已用百分比', 'Percent used']],
  UP: [['上传', 'Upload']],
  DOWN: [['下载', 'Download']],
  DAYS_LEFT: [['剩余天数', 'Days left']],
  TIME_LEFT: [['剩余时间', 'Time left']],
  EXPIRE_DATE: [['到期日期', 'Expiry date']],
  JALALI_EXPIRE_DATE: [['到期日期（波斯历）', 'Expiry date (Persian)']],
  STATUS: [['状态', 'Status']],
  STATUS_EMOJI: [['状态图标', 'Status icon']],
  RESET_DAYS: [['流量重置周期（天）', 'Reset interval (days)']],
  RESET_DAY: [['每月流量重置日', 'Monthly reset day']],
  PROTOCOL: [['协议', 'Protocol']],
  TRANSPORT: [['传输方式', 'Transport']],
  SECURITY: [['加密方式', 'Security']],
  ID: [['完整 ID', 'Full ID']],
  SHORT_ID: [['ID 前 8 位', 'First 8 of the ID']],
  SUB_ID: [['订阅 ID', 'Subscription ID']],
  TELEGRAM_ID: [['Telegram ID', 'Telegram ID']],
  TRAFFIC_LEFT_BYTES: [['剩余流量（字节）', 'Data left (bytes)']],
  TRAFFIC_USED_BYTES: [['已用流量（字节）', 'Data used (bytes)']],
  TRAFFIC_TOTAL_BYTES: [['总流量（字节）', 'Data in total (bytes)']],
  EXPIRE_UNIX: [['到期时间戳', 'Expiry timestamp']],
  CREATED_UNIX: [['创建时间戳', 'Created timestamp']],
};
const known = new Map(REMARK_VARIABLES.map((v) => [v.token, v]));
const optionsFor = (tokens: string[]): Option[] =>
  Object.keys(WORDS)
    .filter((token) => tokens.includes(token))
    .map((token) => [`{{${token}}}`, WORDS[token][0]]);

/** For the name of a line. */
export const LINE_WORDS: Option[] = [
  ...optionsFor([...known.keys()]),
  ['|', ['分隔符', 'Separator']],
  [
    '',
    [
      '以 | 分隔的部分，若其中的流量或到期时间为不限，将自动隐藏',
      'A part between | marks is hidden when its limit is unlimited',
    ],
  ],
];
/** For the title and the announcement, which belong to a user and not to a line. */
export const USER_WORDS = optionsFor(SUBSCRIPTION_METADATA_VARIABLES.map((v) => v.token));

const samples = () =>
  REMARK_VARIABLES.map((v) => {
    const sample = WORDS[v.token]?.[1];
    return sample ? { ...v, sample: T(sample) } : v;
  });
/** What a template turns into for a made-up user. */
export function exampleOf(template: unknown): Pair | null {
  const text = String(template ?? '');
  if (!text.includes('{{')) return null;
  const shown = previewRemark(text, samples());
  const line = L(`预览：${shown}`, `Preview: ${shown}`);
  return [line, line];
}
