import { canEnableSniffing } from '@/lib/xray/protocol-capabilities';

import { Form } from '../../ui/form';
import type { Option } from '../../ui/form';
import { L } from '../../ui/lang';
import { Spec } from '../../ui/parts';
import { inside } from '../../ui/sheet';
import { Block } from './block';
import { LIMITS, MUST, SNIFFING } from './rows';
import { loose } from './scene';
import type { Scene } from './scene';

export const Limits = ({ sheet }: Scene) => (
  <Spec title={L('限制', 'Limits')}>
    <Block sheet={loose(sheet)} part={LIMITS} />
  </Spec>
);

const WHICH: Option[] = [
  ['node', ['服务器地址', 'Server address']],
  ['listen', ['监听地址', 'Listen address']],
  ['custom', ['自定义', 'Custom']],
];
export function InSubscriptions({ sheet }: Scene) {
  const { v } = sheet.now;
  return (
    <Spec title={L('订阅', 'Subscription')}>
      <Form
        sheet={inside(loose(sheet), 'v')}
        rows={[
          ['subSortIndex', 'num', ['排序', 'Order'], 1],
          ['excludeFromSub', 'sw', ['从订阅中隐藏', 'Hide from subscriptions'], false],
          // Telegram opens the link itself, so it always carries the listening address.
          v.protocol !== 'mtproto' && [
            'shareAddrStrategy',
            'pick',
            ['分享地址', 'Shared address'],
            'node',
            null,
            WHICH,
          ],
          [
            'shareAddr',
            'text',
            ['地址', 'Address'],
            '',
            null,
            MUST,
            ['shareAddrStrategy', (s: string) => s === 'custom'],
          ],
        ]}
      />
    </Spec>
  );
}

export const Sniffing = ({ sheet }: Scene) =>
  canEnableSniffing({ protocol: sheet.now.v.protocol }) ? (
    <Spec title={L('流量嗅探', 'Sniffing')}>
      <Block sheet={loose(sheet)} part={SNIFFING} />
    </Spec>
  ) : null;
