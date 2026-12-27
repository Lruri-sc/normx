import { ClipboardManager } from '@/utils';

import { L } from './lang';
import { tell } from './view';

export async function copy(text: string, said = L('已复制', 'Copied')) {
  const ok = Boolean(text) && (await ClipboardManager.copyText(text));
  tell(
    ok
      ? said
      : L(
          '浏览器不允许自动复制，请手动复制',
          'The browser blocked copying. Copy the selected text yourself.',
        ),
  );
  return ok;
}
/** For text that had to be fetched: by now the browser may no longer count the press. */
export async function copyFetched(text: string, said: string) {
  if (await ClipboardManager.copyText(text)) tell(said);
  else {
    tell(
      L('已就绪，请再次点击', 'Ready. Click again to copy.'),
      L('复制', 'Copy'),
      () => void copy(text, said),
    );
  }
}
export const copyLink = (link: string) => copy(link, L('链接已复制', 'Link copied'));

/** Hands over something made in the page, without a trip to the server. */
export function handOver(href: string, name: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  a.click();
}
