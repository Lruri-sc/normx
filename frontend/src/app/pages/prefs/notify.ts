import { SET } from './types';
import type { Category } from './types';

const OFF = ['关闭', 'Off'] as const;

export const NOTIFY: Category = {
  id: 'notify',
  name: ['通知', 'Notifications'],
  groups: () => [
    {
      name: ['到期与流量提醒', 'Expiry and data warnings'],
      rows: [
        ['expireDiff', 'num.day', ['到期前', 'Before expiry'], '', null, OFF],
        ['trafficDiff', 'num.gb', ['剩余流量低于', 'Data left below'], '', null, OFF],
      ],
    },
    {
      name: ['告警阈值', 'Alert thresholds'],
      rows: [
        ['tgCpu', 'num.pct', ['CPU', 'CPU'], '', null, OFF],
        ['tgMemory', 'num.pct', ['内存', 'Memory'], '', null, OFF],
        [
          'clientTrafficAlertMB',
          'num.mb',
          ['流量突增：用量', 'Traffic spike: usage'],
          '',
          null,
          OFF,
        ],
        ['clientTrafficAlertMinutes', 'num.min', ['流量突增：时间窗口', 'Traffic spike: window']],
        ['outboundDownThreshold', 'num.times', ['出站不可用：连续失败', 'Outbound down: failures']],
        ['nodeDownThreshold', 'num.times', ['服务器离线：连续失败', 'Server offline: failures']],
        ['subLeakAlertMaxIPs', 'num.each', ['链接泄露：IP 数量超过', 'Link leak: IPs above']],
        ['subLeakAlertWindowHours', 'num.hour', ['链接泄露：时间窗口', 'Link leak: window'], SET],
      ],
    },
  ],
};
