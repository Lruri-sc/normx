import { useState } from 'react';
import { Navigate, useParams } from 'react-router';

import { act, post } from '../../api';
import { CHANNELS, EVENTS, eventKey, settingSheet, useSettingsSheet } from '../../data/settings';
import type { Channel } from '../../data/settings';
import { Form } from '../../ui/form';
import { L, NB, T } from '../../ui/lang';
import { Btn, Lede, Note, Spec, Word } from '../../ui/parts';
import { isChanged } from '../../ui/sheet';
import { Detail } from '../../ui/shell';
import { view } from '../../ui/view';
import { CHANNEL_ROWS, CHECK_AT } from '../prefs/channels';

const TEST: Record<Channel, string> = {
  telegram: 'testTgBot',
  email: 'testSmtp',
  discord: 'testDiscord',
  wechat: 'testWechat',
};
/** Lists in the bot open through inline search, which only @BotFather can switch on. */
const askBot = () =>
  post<{ inlineEnabled?: boolean }>('/setting/tgBotCapabilities').then(
    (can) => can.inlineEnabled === false,
    () => false,
  );

export function ChannelPage() {
  const { channel } = useParams();
  const known = channel && channel in CHANNELS ? (channel as Channel) : null;
  const raw = useSettingsSheet();
  const busy = view.use((now) => now.busy === 'test');
  const [deaf, setDeaf] = useState(false);
  if (!known) return <Navigate to="/settings/notify" replace />;
  if (!raw) return <main aria-busy="true" />;
  const sheet = settingSheet(raw);
  const { name, on } = CHANNELS[known];
  const running = Boolean(sheet.was(on));
  const waiting = isChanged('settings');
  const heard = EVENTS.filter(([id]) => sheet.get(eventKey(known, id))).length;
  const test = async () => {
    const { ok } = await act(
      'test',
      () => post(`/setting/${TEST[known]}`),
      `${L('已发送，', 'Sent. ')}${T(CHECK_AT[known])}`,
    );
    if (ok && known === 'telegram') setDeaf(await askBot());
  };
  return (
    <Detail
      up="/settings/notify"
      title={T(name)}
      body={
        <Lede>
          {!sheet.get(on) ? (
            L('配置后即可接收通知', 'Set this up to receive notifications')
          ) : (
            <>
              {L('已开启，通知事件', 'On, events')}{' '}
              <Word to="/settings/notify">
                {heard ? L(`${heard}${NB}个`, String(heard)) : L('未选择', 'none selected')}
              </Word>
            </>
          )}
        </Lede>
      }
      acts={
        running && (
          <>
            <Btn main off={waiting || busy} onPress={() => void test()}>
              {busy ? L('发送中…', 'Sending…') : L('发送测试', 'Send test')}
            </Btn>
            {waiting && (
              <span className="dim">{L('请先应用更改', 'Apply your changes first')}</span>
            )}
          </>
        )
      }
    >
      {deaf && (
        <Spec title={L('开启内联模式', 'Enable inline mode')}>
          <Note>
            {L(
              '请在 @BotFather 中发送 /setinline 开启内联模式，否则机器人列表中的按钮无法使用',
              'Send /setinline to @BotFather to enable inline mode. Without it, the list buttons in the bot don’t work.',
            )}
          </Note>
        </Spec>
      )}
      {CHANNEL_ROWS[known].map(({ name: title, rows }) => (
        <Spec key={title?.[1] ?? ''} title={title ? T(title) : L('连接', 'Connection')}>
          <Form sheet={sheet} rows={rows} />
        </Spec>
      ))}
    </Detail>
  );
}
