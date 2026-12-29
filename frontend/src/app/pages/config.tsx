import { FileManager } from '@/utils';

import { act } from '../api';
import { defaultTemplate, useCoreSheet, useRunning } from '../data/core';
import type { CoreDoc, Template } from '../data/core';
import { copy } from '../ui/copy';
import { JsonBox } from '../ui/json-box';
import { L } from '../ui/lang';
import { Act, Btn, Lede, Tab, Void } from '../ui/parts';
import { Detail } from '../ui/shell';
import { store } from '../ui/store';
import { tell } from '../ui/view';

/** Half-typed JSON is kept here, so stepping away to look something up loses nothing. */
export const page = store<{ live: boolean; typed?: string }>({ live: false });

export function Config() {
  const sheet = useCoreSheet();
  const { live, typed } = page.use((now) => now);
  const running = useRunning(live);
  const xray = live ? running.data : sheet?.now.xray;
  const shown = (!live && typed) || (xray ? JSON.stringify(xray, null, 2) : '');
  return (
    <Detail
      up="/network"
      title={L('完整配置', 'Full configuration')}
      body={
        <Lede>
          {live
            ? L('Xray 当前使用的配置，只读', 'The configuration Xray is running. Read-only.')
            : L(
                '面板将入站和用户合并到此模板，生成 Xray 配置。可直接编辑。',
                'The panel merges inbounds and users into this template to build the Xray configuration. You can edit it here.',
              )}
        </Lede>
      }
      acts={
        <>
          <Btn main onPress={() => void copy(shown)}>
            {L('复制', 'Copy')}
          </Btn>
          <Act onPress={() => FileManager.downloadTextFile(shown, 'config.json')}>
            {L('下载', 'Download')}
          </Act>
          {!live && (
            <Act
              onPress={async () => {
                const answer = await act('default', defaultTemplate);
                if (!answer.ok) return;
                page.set({ typed: undefined });
                sheet?.edit('xray', (now: CoreDoc) => ({ ...now, xray: answer.result }), ['xray']);
                tell(L('已恢复默认，应用后生效', 'Default restored. Apply to use it.'));
              }}
            >
              {L('恢复默认', 'Restore default')}
            </Act>
          )}
        </>
      }
    >
      <div className="tools">
        <div className="tabs">
          <Tab label={L('模板', 'Template')} on={!live} onPress={() => page.set({ live: false })} />
          <Tab label={L('运行中', 'Running')} on={live} onPress={() => page.set({ live: true })} />
        </div>
      </div>
      {live && running.error ? (
        <Void>{L('无法读取，Xray 可能未运行', 'Unavailable. Xray may not be running.')}</Void>
      ) : (
        <JsonBox
          key={String(live)}
          className="code whole"
          label={L('完整配置', 'Full configuration')}
          value={xray}
          typed={live ? undefined : typed}
          onType={(text) => page.set({ typed: text })}
          take={
            live
              ? undefined
              : (value) =>
                  sheet?.edit('xray', (now: CoreDoc) => ({ ...now, xray: value as Template }), [
                    'xray',
                  ])
          }
        />
      )}
    </Detail>
  );
}
