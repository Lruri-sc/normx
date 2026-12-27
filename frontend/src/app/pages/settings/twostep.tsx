import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Secret, TOTP } from 'otpauth';

import { RandomUtil } from '@/utils';

import { act, post, why } from '../../api';
import { toSignIn, useSettings } from '../../data/panel';
import { refreshSettings } from '../../data/settings';
import type { Settings } from '../../data/settings-check';
import { useDefaults } from '../../data/nodes';
import { Code } from '../../ui/code';
import { copy } from '../../ui/copy';
import { L, NB } from '../../ui/lang';
import { Act, Lede, Note, Spec } from '../../ui/parts';
import { Qr } from '../../ui/qr';
import { Detail } from '../../ui/shell';
import { during, tell, view } from '../../ui/view';

const RESET = '/usr/local/x-ui/x-ui setting -resetTwoFactor';
/** Only these fields, laid over what the server has now: anything else unsaved stays a draft. */
const store = async (change: Settings) =>
  post('/setting/update', { ...(await post<Settings>('/setting/all')), ...change });

function TurnOn() {
  const { serverName } = useDefaults();
  const [secret] = useState(() => RandomUtil.randomBase32String());
  const [bad, setBad] = useState(false);
  const busy = view.use((now) => now.busy === 'twostep');
  const code = new TOTP({
    issuer: String(serverName || window.location.hostname),
    label: L('面板', 'Panel'),
    secret: Secret.fromBase32(secret),
  });
  const check = async (typed: string, again: () => void) => {
    if (code.validate({ token: typed, window: 1 }) === null) {
      setBad(true);
      again();
      return;
    }
    setBad(false);
    const { ok } = await act('twostep', () =>
      store({ twoFactorEnable: true, twoFactorToken: secret }),
    );
    if (ok) toSignIn();
    else again();
  };
  return (
    <Detail
      up="/settings/account"
      title={L('开启双重验证', 'Turn on two\u2011step verification')}
      body={
        <>
          <Lede>
            {L(
              `使用验证器扫描二维码，然后输入 6${NB}位验证码`,
              'Scan the code with your authenticator app, then enter the 6-digit code',
            )}
          </Lede>
          <Code busy={busy} bad={bad} onFull={(typed, again) => void check(typed, again)} />
          <Note bad={bad}>
            {bad
              ? L(
                  '验证码错误，请等待新验证码后重试，并检查手机时间是否准确',
                  'Incorrect code. Wait for the next one, and check that the phone’s clock is right.',
                )
              : L('开启后需重新登录', 'You’ll need to sign in again afterwards')}
          </Note>
        </>
      }
      side={
        <aside className="code-side">
          <Qr value={code.toString()} />
        </aside>
      }
    >
      <Spec title={L('无法扫描？', 'Can’t scan it?')}>
        <Note>
          {L(
            '在验证器中选择“手动输入密钥”，并粘贴以下密钥',
            'Choose to enter a key manually in your authenticator app, and paste this one',
          )}
        </Note>
        <p className="mono">{secret.replace(/(.{4})(?=.)/g, '$1 ')}</p>
        <Act onPress={() => void copy(secret, L('已复制密钥', 'Key copied'))}>
          {L('复制密钥', 'Copy key')}
        </Act>
      </Spec>
    </Detail>
  );
}

function TurnOff() {
  const navigate = useNavigate();
  const [refused, setRefused] = useState('');
  const busy = view.use((now) => now.busy === 'twostep');
  const check = (typed: string, again: () => void) =>
    during('twostep', async () => {
      try {
        await store({ twoFactorEnable: false, twoFactorToken: '', twoFactorCode: typed });
        // Once it is off, this page is the one that turns it on.
        await navigate('/settings/account', { replace: true });
        await refreshSettings();
        tell(L('双重验证已关闭', 'Two-step verification is off'));
      } catch (error) {
        setRefused(why(error));
        again();
      }
    });
  return (
    <Detail
      up="/settings/account"
      title={L('双重验证已开启', 'Two-step verification is on')}
      body={
        <>
          <Lede>
            {L('如需关闭，请输入验证器中的当前验证码', 'To turn it off, enter the current code')}
          </Lede>
          <Code
            busy={busy}
            bad={Boolean(refused)}
            onFull={(typed, again) => void check(typed, again)}
          />
          {refused && <Note bad>{refused}</Note>}
        </>
      }
    >
      <Spec title={L('验证器丢失？', 'Lost your authenticator?')}>
        <Note>
          {L('在服务器上运行以下命令可关闭双重验证：', 'Run this on the server to turn it off:')}
        </Note>
        <p className="mono">{RESET}</p>
        <Act onPress={() => void copy(RESET, L('已复制命令', 'Command copied'))}>
          {L('复制命令', 'Copy command')}
        </Act>
        <Note>
          {L(
            '使用 Docker 时，请在容器内运行，并将开头改为 /app/x-ui',
            'With Docker, run it inside the container and start it with /app/x-ui',
          )}
        </Note>
      </Spec>
    </Detail>
  );
}

export function TwoStepPage() {
  const { data } = useSettings();
  if (!data) return <main aria-busy="true" />;
  return data.twoFactorEnable ? <TurnOff /> : <TurnOn />;
}
