import { useState } from 'react';

import { act, undoable } from '../../api';
import { mintToken, revokeToken, SCOPES, switchToken, useTokens } from '../../data/tokens';
import type { Scope, Token } from '../../data/tokens';
import { copy } from '../../ui/copy';
import { Form } from '../../ui/form';
import { DAY, day, daysAgo } from '../../ui/format';
import { join, L, NB, T } from '../../ui/lang';
import { Act, Acts, Btn, Does, Lede, Note, Spec } from '../../ui/parts';
import { useBlank } from '../../ui/sheet';
import { Detail } from '../../ui/shell';
import { view } from '../../ui/view';
import { Slot } from '../../ui/choose';

const fresh = { name: '', scope: 'monitor' as Scope, days: 0 };

/** What it may do, when it was made and when it stops working. */
function about(t: Token) {
  const made = t.createdAt * 1000;
  const [, scope] = SCOPES.find(([id]) => id === t.scope) ?? ['', [t.scope, t.scope] as const];
  const over = t.expiresAt > 0 && t.expiresAt < new Date().getTime();
  return join(
    T(scope),
    daysAgo(made) === 0
      ? L('今天生成', 'created today')
      : L(`${day(made)} 生成`, `created ${day(made)}`),
    over
      ? L(`已于 ${day(t.expiresAt)} 过期`, `expired ${day(t.expiresAt)}`)
      : t.expiresAt > 0 && L(`有效期至 ${day(t.expiresAt)}`, `expires ${day(t.expiresAt)}`),
    !t.enabled && L('已停用', 'disabled'),
  );
}

function Mint({ taken }: { taken: string[] }) {
  const { sheet, setNow, setProblems } = useBlank(fresh);
  const [made, setMade] = useState('');
  const busy = view.use((now) => now.busy === 'mint');
  const { name, scope, days } = sheet.now;
  const mint = async () => {
    const called = name.trim();
    const bad = !called
      ? L('请输入名称', 'Enter a name')
      : [...called].length > 64
        ? L(`最多 64${NB}个字符`, 'Max 64 characters')
        : taken.includes(called)
          ? L('名称已存在', 'Name already in use')
          : '';
    setProblems(bad ? { name: bad } : {});
    if (bad) return;
    const answer = await act('mint', () =>
      mintToken(called, scope, days ? new Date().getTime() + days * DAY : 0),
    );
    if (!answer.ok) return;
    setMade(answer.result);
    setNow(fresh);
  };
  const may = SCOPES.find(([id]) => id === scope);
  return (
    <Spec title={L('生成令牌', 'New token')}>
      <Form
        sheet={sheet}
        rows={[
          ['name', 'text', ['名称', 'Name'], '', null, ['如：备份脚本', 'Such as backup script']],
          [
            'scope',
            'pick',
            ['权限', 'Scope'],
            'monitor',
            may?.[2],
            SCOPES.map(([id, label]) => [id, label]),
          ],
          [
            'days',
            'pick',
            ['有效期', 'Expires'],
            0,
            null,
            [
              [0, ['永久', 'Never']],
              [30, [`30${NB}天`, '30 days']],
              [90, [`90${NB}天`, '90 days']],
              [365, [`1${NB}年`, '1 year']],
            ],
          ],
        ]}
      />
      <Acts>
        <Btn main off={busy} onPress={() => void mint()}>
          {busy ? L('生成中…', 'Generating…') : L('生成令牌', 'Generate token')}
        </Btn>
      </Acts>
      {made && (
        <div className="minted" role="status">
          <p className="mono">{made}</p>
          <Note>{L('仅显示一次，请立即复制', 'Shown only once. Copy it now.')}</Note>
          <Act onPress={() => void copy(made, L('已复制令牌', 'Token copied'))}>
            {L('复制', 'Copy')}
          </Act>
        </div>
      )}
    </Spec>
  );
}

export function TokensPage() {
  const { data: tokens = [], isError } = useTokens();
  const sure = (t: Token) => `revoke:${t.id}`;
  return (
    <Detail
      up="/settings/dev"
      title={L('API 令牌', 'API tokens')}
      body={<Lede>{L('用于第三方程序访问面板 API', 'Lets other programs use the panel API')}</Lede>}
    >
      <Mint taken={tokens.map((t) => t.name)} />
      {isError && (
        <Spec title={L('已有令牌', 'Existing tokens')}>
          <Note bad>{L('加载失败，请稍后重试', 'Loading failed. Try again in a moment.')}</Note>
        </Spec>
      )}
      {tokens.length > 0 && (
        <Spec title={L('已有令牌', 'Existing tokens')}>
          {tokens.map((t) => (
            <div key={t.id}>
              <Does name={t.name} note={about(t)}>
                <Act
                  onPress={() =>
                    void undoable(
                      `token${t.id}`,
                      () => switchToken(t, !t.enabled),
                      t.enabled
                        ? L(`已停用“${t.name}”`, `Disabled “${t.name}”`)
                        : L(`已启用“${t.name}”`, `Enabled “${t.name}”`),
                      () => switchToken(t, t.enabled),
                    )
                  }
                >
                  {t.enabled ? L('停用', 'Disable') : L('启用', 'Enable')}
                </Act>
                <Act tone="bad" opens={sure(t)}>
                  {L('吊销', 'Revoke')}
                </Act>
              </Does>
              <Slot
                of={sure(t)}
                label={L('吊销', 'Revoke')}
                choices={[
                  {
                    note: L(
                      '使用该令牌的程序将立即无法访问，此操作无法撤销',
                      'Programs using it lose access immediately. This can’t be undone.',
                    ),
                  },
                  {
                    label: L('吊销', 'Revoke'),
                    tone: 'bad',
                    run: () =>
                      void act(
                        `token${t.id}`,
                        () => revokeToken(t),
                        L(`已吊销“${t.name}”`, `Revoked “${t.name}”`),
                      ),
                  },
                  { label: L('取消', 'Cancel'), run: () => {} },
                ]}
              />
            </div>
          ))}
        </Spec>
      )}
    </Detail>
  );
}
