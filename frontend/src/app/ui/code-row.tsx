import type { ReactNode } from 'react';

import { FileManager } from '@/utils';

import { cutLink } from '../data/links';
import { copy, copyLink } from './copy';
import { L } from './lang';
import { Act, Does } from './parts';
import { Qr } from './qr';
import { Unfold } from './unfold';
import { view } from './view';

/** The code appears right below its line, like any other choice. */
export function QrSlot({ of, value }: { of: string; value: string }) {
  const open = view.use((now) => now.open === of);
  return open ? (
    <Unfold>
      <div>
        <Qr value={value} />
      </div>
    </Unfold>
  ) : null;
}

/** A share link in full: nothing in it is a word, so any character may end a line. */
export function Direct({ link }: { link: string }) {
  const [body, end] = cutLink(link);
  return (
    <span className="direct">
      {body}
      <span className="tail">{end}</span>
    </span>
  );
}

/** One thing that can be scanned, copied, and sometimes saved as a file. */
export function CodeRow({
  id,
  name,
  note,
  value,
  file,
  plain,
  children,
}: {
  id: string;
  name: ReactNode;
  note?: ReactNode;
  value: string;
  file?: string;
  plain?: boolean;
  children?: ReactNode;
}) {
  return (
    <>
      <Does name={name} note={note}>
        {!plain && <Act opens={`qr-${id}`}>{L('二维码', 'QR code')}</Act>}
        <Act onPress={() => void (file ? copy(value) : copyLink(value))}>{L('复制', 'Copy')}</Act>
        {file && (
          <Act onPress={() => FileManager.downloadTextFile(value, file)}>
            {L('下载', 'Download')}
          </Act>
        )}
        {children}
      </Does>
      {!plain && <QrSlot of={`qr-${id}`} value={value} />}
    </>
  );
}
