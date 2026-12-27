import { useState } from 'react';

import { docOf, rawOf } from '../../data/exit/model';
import type { ExitDoc } from '../../data/exit/model';
import type { Outbound } from '../../data/exits';
import { L } from '../../ui/lang';
import { JsonBox } from '../../ui/json-box';
import { Note } from '../../ui/parts';
import type { Json } from '../../ui/path';
import type { Sheet } from '../../ui/sheet';
import { view } from '../../ui/view';

/** The exit the way Xray reads it. One that came with a subscription can only be looked at. */
export function Raw({ sheet, fixed }: { sheet: Sheet<ExitDoc>; fixed?: Outbound }) {
  const open = view.use((now) => now.open === 'raw');
  const [typed, setTyped] = useState<string>();
  if (!open) return null;
  const take = (value: Json) => {
    const doc = docOf(value as Outbound);
    sheet.edit('v', () => doc, ['v', 'beside']);
  };
  return (
    <div className="raw fresh">
      <JsonBox
        label={L('出站 JSON', 'Outbound JSON')}
        value={fixed ?? rawOf(sheet.now)}
        typed={typed}
        onType={setTyped}
        take={fixed ? undefined : take}
      />
      {fixed && <Note>{L('由订阅管理，不可修改', 'Managed by the subscription. Read-only.')}</Note>}
    </div>
  );
}
