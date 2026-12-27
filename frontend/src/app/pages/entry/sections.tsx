import type { RealityWatchStatus } from '@/generated/types';

import { autoTag, kindOf, securityOf } from '../../data/entry/model';
import { protocolName } from '../../data/protocols';
import { Form } from '../../ui/form';
import { L } from '../../ui/lang';
import { Line, Spec } from '../../ui/parts';
import { inside } from '../../ui/sheet';
import { Fallbacks } from './fallbacks';
import { PublicAddresses } from './hosts';
import { InSubscriptions, Limits, Sniffing } from './limits';
import { Protocol } from './protocol';
import { loose } from './scene';
import type { Scene } from './scene';
import { Security } from './security';
import { Sites } from './sites';
import { Transport } from './transport';
import { Connection, Disguise, Quic } from './wire';

function Basics({ sheet }: Scene) {
  const { v } = sheet.now;
  const tag = autoTag(v);
  return (
    <Spec title={L('基本', 'Basics')}>
      <Form
        sheet={inside(loose(sheet), 'v')}
        rows={[
          [
            'remark',
            'text',
            ['名称', 'Name'],
            '',
            null,
            null,
            null,
            [`${protocolName(v.protocol)} ${v.port}`, `${protocolName(v.protocol)} ${v.port}`],
          ],
          [
            'tag',
            'text',
            ['标签', 'Tag'],
            '',
            [
              '路由规则通过标签引用该入站，修改后规则会同步更新',
              'Routing rules refer to the inbound by its tag and are updated when it changes',
            ],
            null,
            null,
            [tag, tag],
          ],
          [
            'listen',
            'text',
            ['监听 IP', 'Listen IP'],
            '',
            [
              '支持 Unix socket 路径，或以 @ 开头的抽象套接字',
              'Also accepts a Unix socket path, or an abstract socket starting with @',
            ],
            null,
            null,
            ['全部', 'All'],
          ],
        ]}
      />
      <Line name={L('协议', 'Protocol')} value={kindOf(v.protocol, v.streamSettings)} />
    </Spec>
  );
}

/** Everything about an entrance, in the order traffic meets it. */
export const Sections = ({ status, ...scene }: Scene & { status?: RealityWatchStatus }) => (
  <>
    <Basics {...scene} />
    <Protocol {...scene} />
    <Transport {...scene} />
    <Security {...scene} />
    {securityOf(scene.sheet.now.v) === 'reality' && <Sites {...scene} status={status} />}
    <Fallbacks {...scene} />
    <PublicAddresses {...scene} />
    <Limits {...scene} />
    <InSubscriptions {...scene} />
    <Sniffing {...scene} />
    <Quic {...scene} />
    <Connection {...scene} />
    <Disguise {...scene} />
  </>
);
