import { act, post } from '../../api';
import { signOut, useSettings } from '../../data/panel';
import { Form } from '../../ui/form';
import { L, NB } from '../../ui/lang';
import { Btn, Lede, Note, Spec } from '../../ui/parts';
import { useBlank } from '../../ui/sheet';
import type { Problems } from '../../ui/sheet';
import { Detail } from '../../ui/shell';
import { view } from '../../ui/view';

const SAME = ['与当前相同', 'Same as the current one'] as const;
const EMPTY = { oldName: '', oldPassword: '', code: '', name: '', password: '' };

function troubles(now: typeof EMPTY, twostep: boolean): Problems {
  const need = L('必填项', 'Required');
  return {
    ...(!now.oldName && { oldName: need }),
    ...(!now.oldPassword && { oldPassword: need }),
    ...(twostep &&
      !/^\d{6}$/.test(now.code.trim()) && { code: L(`请输入 6${NB}位数字`, 'Enter 6 digits') }),
    ...(!now.name.trim() &&
      !now.password && { password: L('请至少修改一项', 'Change at least one') }),
  };
}

export function PasswordPage() {
  const { data } = useSettings();
  const twostep = Boolean(data?.twoFactorEnable);
  const busy = view.use((now) => now.busy === 'password');
  const { sheet, setProblems } = useBlank(EMPTY);
  const { now } = sheet;
  const change = async () => {
    const bad = troubles(now, twostep);
    setProblems(bad);
    if (Object.keys(bad).length) return;
    const { ok } = await act('password', () =>
      post('/setting/updateUser', {
        oldUsername: now.oldName,
        oldPassword: now.oldPassword,
        newUsername: now.name.trim() || now.oldName,
        newPassword: now.password || now.oldPassword,
        twoFactorCode: now.code.trim(),
      }),
    );
    if (ok) await signOut();
  };
  return (
    <Detail
      up="/settings/account"
      title={L('用户名和密码', 'Username and password')}
      body={<Lede>{L('更改后需重新登录', 'You’ll need to sign in again afterwards')}</Lede>}
      acts={
        <Btn main off={busy} onPress={() => void change()}>
          {busy ? L('更改中…', 'Changing…') : L('更改', 'Change')}
        </Btn>
      }
    >
      <Spec title={L('当前账号', 'Current account')}>
        <Form
          sheet={sheet}
          rows={[
            ['oldName', 'text', ['用户名', 'Username'], '', null, ['必填', 'Required']],
            ['oldPassword', 'secret', ['密码', 'Password'], '', null, ['必填', 'Required']],
            twostep && [
              'code',
              'text',
              [`验证器中的 6${NB}位验证码`, '6-digit code from your authenticator app'],
              '',
              null,
              ['000000', '000000'],
            ],
          ]}
        />
      </Spec>
      <Spec title={L('新账号', 'New account')}>
        <Form
          sheet={sheet}
          rows={[
            ['name', 'text', ['用户名', 'Username'], '', null, SAME],
            ['password', 'secret', ['密码', 'Password'], '', null, SAME],
          ]}
        />
        {twostep && (
          <Note>
            {L(
              '更改后双重验证将关闭，请在登录后重新开启',
              'This turns off two-step verification. Turn it on again after signing in.',
            )}
          </Note>
        )}
      </Spec>
    </Detail>
  );
}
