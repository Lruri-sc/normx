import { isReadable } from '../../data/happ';
import { settingSheet, useSettingsSheet } from '../../data/settings';
import { textOf } from '../../data/settings-check';
import { copy } from '../../ui/copy';
import { Folds, Form } from '../../ui/form';
import { L, T } from '../../ui/lang';
import { Act, Acts, Lede, Spec } from '../../ui/parts';
import type { Sheet } from '../../ui/sheet';
import { Detail } from '../../ui/shell';
import { HAPP, HAPP_LISTS, HAPP_TEXT, INCY } from '../prefs/apps';
import type { AppGroup } from '../prefs/apps';

function Groups({
  sheet,
  groups,
  routing,
}: {
  sheet: Sheet;
  groups: AppGroup[];
  routing?: React.ReactNode;
}) {
  return groups.map(({ name, rows }) => (
    <Spec key={name[1]} title={T(name)}>
      <Form sheet={sheet} rows={rows} />
      {name[1] === 'Routing' && routing}
    </Spec>
  ));
}

export function HappPage() {
  const raw = useSettingsSheet();
  if (!raw) return <main aria-busy="true" />;
  const sheet = settingSheet(raw);
  const rules = textOf(raw.now, 'subRoutingRules');
  const more = [...(isReadable(rules) ? HAPP_LISTS : []), ...HAPP_TEXT];
  return (
    <Detail
      up="/settings/sub"
      title="Happ"
      body={<Lede>{L('仅对 Happ 客户端生效', 'Applies to Happ clients only')}</Lede>}
    >
      <Groups
        sheet={sheet}
        groups={HAPP}
        routing={
          Boolean(sheet.get('subEnableRouting')) && (
            <>
              <Folds sheet={sheet} rows={more} all={[...HAPP.flatMap((g) => g.rows), ...more]} />
              {rules.startsWith('happ://') && (
                <Acts>
                  <Act onPress={() => void copy(rules, L('已复制链接', 'Link copied'))}>
                    {L('复制为 happ:// 链接', 'Copy as a happ:// link')}
                  </Act>
                </Acts>
              )}
            </>
          )
        }
      />
    </Detail>
  );
}

export function IncyPage() {
  const raw = useSettingsSheet();
  if (!raw) return <main aria-busy="true" />;
  return (
    <Detail
      up="/settings/sub"
      title="Incy"
      body={<Lede>{L('仅对 Incy 客户端生效', 'Applies to Incy clients only')}</Lede>}
    >
      <Groups sheet={settingSheet(raw)} groups={INCY} />
    </Detail>
  );
}
