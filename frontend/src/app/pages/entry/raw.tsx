import { useState } from 'react';

import { formValuesToWirePayload } from '@/lib/xray/inbound-form-adapter';
import type { InboundFormValues } from '@/schemas/forms/inbound-form';

import { autoTag, parsedJson, valuesOf } from '../../data/entry/model';
import type { EntryDoc, Values } from '../../data/entry/model';
import { L } from '../../ui/lang';
import { JsonBox } from '../../ui/json-box';
import { Note } from '../../ui/parts';
import type { Json } from '../../ui/path';
import { view } from '../../ui/view';
import type { Scene } from './scene';

/** The entrance the way Xray reads it. Users are added by the panel, so they are not in here. */
export function inboundOf(v: Values): Json {
  const wire = formValuesToWirePayload(v as unknown as InboundFormValues, { omitClients: true });
  const parts = {
    listen: wire.listen,
    port: wire.port,
    protocol: wire.protocol,
    tag: v.tag || autoTag(v),
    settings: parsedJson(wire.settings),
    streamSettings: parsedJson(wire.streamSettings),
    sniffing: parsedJson(wire.sniffing),
  };
  return Object.fromEntries(
    Object.entries(parts).filter(
      ([, value]) => value !== '' && !(typeof value === 'object' && !Object.keys(value).length),
    ),
  );
}
const readBack = (v: Values, typed: Json): Values => {
  const own = formValuesToWirePayload(v as unknown as InboundFormValues, { omitClients: true });
  return valuesOf({
    ...own,
    listen: String(typed.listen ?? ''),
    port: Number(typed.port ?? 0),
    tag: String(typed.tag ?? ''),
    settings: typed.settings ?? {},
    streamSettings: typed.streamSettings ?? {},
    sniffing: typed.sniffing ?? {},
    nodeId: v.nodeId,
  });
};

export function Raw({ sheet }: Scene) {
  const open = view.use((now) => now.open === 'raw');
  const [typed, setTyped] = useState<string>();
  if (!open) return null;
  return (
    <div className="raw fresh">
      <JsonBox
        label={L('入站 JSON', 'Inbound JSON')}
        value={inboundOf(sheet.now.v)}
        typed={typed}
        onType={setTyped}
        take={(value) => {
          const v = readBack(sheet.now.v, value);
          sheet.edit('v', (doc: EntryDoc) => ({ ...doc, v }), ['v']);
        }}
      />
      <Note>
        {L(
          '用户由面板管理，不包含在内。协议不可修改。',
          'Users are managed by the panel and not included. The protocol can’t be changed.',
        )}
      </Note>
    </div>
  );
}
