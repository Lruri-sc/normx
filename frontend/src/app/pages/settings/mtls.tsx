import { act, post } from '../../api';
import { restartPanel } from '../../data/panel';
import { copyFetched } from '../../ui/copy';
import { Form } from '../../ui/form';
import { L } from '../../ui/lang';
import { Act, Acts, Btn, Does, Lede, Spec, Word } from '../../ui/parts';
import { useBlank } from '../../ui/sheet';
import { Detail } from '../../ui/shell';
import { tell, view } from '../../ui/view';

const trust = (caCert: string) => post('/nodes/mtls/trustCA', { caCert });
const restart = () => void act('restart', () => restartPanel());
const saved = (text: string) => tell(text, L('立即重启', 'Restart now'), restart);

export function MutualTlsPage() {
  const { sheet, setNow, setProblems } = useBlank({ trust: '' });
  const busy = view.use((now) => now.busy);
  const pem = sheet.now.trust.trim();
  const copyMine = () =>
    act('ca', async () => {
      const { caCert } = await post<{ caCert: string }>('/nodes/mtls/ca');
      await copyFetched(
        caCert,
        L(
          '已复制证书，请粘贴到被管理的服务器',
          'Certificate copied. Paste it on the managed server.',
        ),
      );
    });
  const accept = async () => {
    const bad = !/^-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----$/.test(pem);
    setProblems(
      bad
        ? {
            trust: L(
              '请粘贴完整证书，包括首尾两行',
              'Paste the whole certificate, including the first and last lines',
            ),
          }
        : {},
    );
    if (bad) return;
    const { ok } = await act('trust', () => trust(pem));
    if (!ok) return;
    setNow({ trust: '' });
    saved(L('已保存，重启面板后生效', 'Saved. Takes effect after the panel restarts.'));
  };
  const drop = async () => {
    const { ok } = await act('trust', () => trust(''));
    if (ok)
      saved(
        L(
          '已取消证书要求，重启面板后生效',
          'Certificate requirement removed. Takes effect after the panel restarts.',
        ),
      );
  };
  return (
    <Detail
      up="/settings/servers"
      title={L('双向 TLS（mTLS）', 'Mutual TLS (mTLS)')}
      body={
        <Lede>
          {L(
            '服务器之间互相验证证书，仅凭令牌无法连接',
            'Servers verify each other’s certificates. A token alone isn’t enough.',
          )}
        </Lede>
      }
    >
      <Spec title={L('管理其他服务器', 'Managing other servers')}>
        <Does
          name={L('本机证书', 'This server’s certificate')}
          note={L(
            '粘贴到被管理的服务器，并将其证书验证方式改为“双向 TLS”',
            'Paste it on the managed server, then set that server’s certificate check to mutual TLS',
          )}
        >
          <Act off={busy === 'ca'} onPress={() => void copyMine()}>
            {L('复制', 'Copy')}
          </Act>
        </Does>
      </Spec>
      <Spec title={L('由其他服务器管理', 'Managed by another server')}>
        <Form
          sheet={sheet}
          rows={[
            [
              'trust',
              'long',
              ['受信任的证书', 'Trusted certificate'],
              '',
              [
                '从管理端服务器复制，重启面板后生效',
                'Copy it from the managing server. Takes effect after the panel restarts.',
              ],
              [
                '-----BEGIN CERTIFICATE-----\n…\n-----END CERTIFICATE-----',
                '-----BEGIN CERTIFICATE-----\n…\n-----END CERTIFICATE-----',
              ],
            ],
          ]}
        />
        <Acts>
          <Btn off={!pem || busy === 'trust'} onPress={() => void accept()}>
            {L('保存', 'Save')}
          </Btn>
          <Word dim onPress={() => void drop()}>
            {L('取消证书要求', 'Stop requiring a certificate')}
          </Word>
        </Acts>
      </Spec>
    </Detail>
  );
}
