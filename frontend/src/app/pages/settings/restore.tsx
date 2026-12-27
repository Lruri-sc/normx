import { useRef, useState } from 'react';

import { act } from '../../api';
import { backup, onPostgres, restoreFrom, toSignIn } from '../../data/panel';
import { Form } from '../../ui/form';
import { ago, amount } from '../../ui/format';
import { L } from '../../ui/lang';
import { Act, breakable, Btn, Does, Fact, Facts, Lede, Line, Spec } from '../../ui/parts';
import { useBlank } from '../../ui/sheet';
import { Detail } from '../../ui/shell';
import { view } from '../../ui/view';

/** What each kind of server can take in: the panel converts neither way by itself. */
const TAKES = onPostgres() ? '.dump,.db' : '.db,.dump';

export function RestorePage() {
  const box = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [stuck, setStuck] = useState(false);
  const { sheet } = useBlank({ keep: true });
  const busy = view.use((now) => now.busy === 'restore');
  const { keep } = sheet.now;
  const restore = async () => {
    if (!file) return;
    const answer = await act('restore', () => restoreFrom(file, keep));
    if (!answer.ok) return;
    // Without its own settings kept, this server may now be on another port or path.
    if (answer.result) toSignIn();
    else setStuck(true);
  };
  const choose = () => box.current?.click();
  return (
    <Detail
      up="/settings/backup"
      title={
        stuck
          ? L('恢复完成，访问地址已更改', 'Restored. The address has changed.')
          : L('从备份恢复', 'Restore from backup')
      }
      body={
        <Lede>
          {stuck
            ? L(
                '面板未在当前地址恢复，其端口或路径已改为备份中的设置',
                'The panel isn’t back at this address. Its port or path is now the one in the backup.',
              )
            : L(
                '当前的用户、入站和设置将全部替换为备份中的内容',
                'All current users, inbounds and settings will be replaced by the backup',
              )}
        </Lede>
      }
      acts={
        !stuck && (
          <>
            {file ? (
              <>
                <Btn main off={busy} onPress={() => void restore()}>
                  {busy ? L('恢复中…', 'Restoring…') : L('恢复', 'Restore')}
                </Btn>
                {!busy && <Act onPress={choose}>{L('重新选择文件', 'Choose another file')}</Act>}
              </>
            ) : (
              <Btn main onPress={choose}>
                {L('选择备份文件', 'Choose a backup file')}
              </Btn>
            )}
            <input
              ref={box}
              type="file"
              accept={TAKES}
              hidden
              aria-label={L('备份文件', 'Backup file')}
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                e.target.value = '';
              }}
            />
          </>
        )
      }
    >
      {file && !stuck && (
        <Spec title={L('已选择的文件', 'Selected file')}>
          <Facts>
            <Fact name={L('文件', 'File')} wide>
              {breakable(file.name)}
            </Fact>
            <Fact name={L('大小', 'Size')}>{amount(file.size)}</Fact>
            <Fact name={L('修改时间', 'Modified')}>{ago(file.lastModified)}</Fact>
          </Facts>
        </Spec>
      )}
      {!stuck && (
        <Spec title={L('恢复选项', 'Options')}>
          <Form
            sheet={sheet}
            rows={[
              [
                'keep',
                'sw',
                ['保留本机设置', 'Keep this server’s settings'],
                true,
                keep
                  ? [
                      '端口、路径、证书和网卡保持不变',
                      'Keeps the port, path, certificate and interface',
                    ]
                  : [
                      '端口、路径和证书将使用备份中的设置，面板地址可能改变',
                      'The port, path and certificate come from the backup, so the panel address may change',
                    ],
              ],
            ]}
          />
          <Does
            name={L('备份当前数据', 'Back up current data')}
            note={L('恢复后如有问题，可用于还原', 'So you can go back if something goes wrong')}
          >
            <Act onPress={backup}>{L('下载', 'Download')}</Act>
          </Does>
        </Spec>
      )}
      {!stuck && (
        <Spec title={L('支持的文件', 'Supported files')}>
          {onPostgres() ? (
            <>
              <Line name=".dump" value={L('PostgreSQL 备份', 'PostgreSQL backup')} />
              <Line
                name=".db"
                note={L('数据将转换为 PostgreSQL 格式', 'Its data is converted to PostgreSQL')}
                value={L('SQLite 备份', 'SQLite backup')}
              />
            </>
          ) : (
            <>
              <Line
                name=".db"
                value={L('从面板下载的备份', 'A backup downloaded from the panel')}
              />
              <Line
                name=".dump"
                note={L(
                  '不支持 PostgreSQL 备份，该备份只能在使用 PostgreSQL 的面板上恢复',
                  'PostgreSQL backups only restore on a PostgreSQL panel',
                )}
                value={L('迁移文件', 'Migration file')}
              />
            </>
          )}
        </Spec>
      )}
    </Detail>
  );
}
