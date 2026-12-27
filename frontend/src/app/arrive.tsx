import { flushSync } from 'react-dom';
import type { Root } from 'react-dom/client';

import { setupHttp, withBasePath } from '@/api/http-init';

import { adopt } from './told';
import { calm } from './ui/pens';

/** The page the browser would load now, or an error when it is not the panel this page belongs to:
 *  nobody is signed in after all, or an update has come in between. */
async function panelPage(at: string) {
  const answer = await fetch(at, { credentials: 'same-origin', cache: 'no-store' });
  const page = new DOMParser().parseFromString(await answer.text(), 'text/html');
  const file = page.querySelector('script[type="module"]')?.getAttribute('src');
  const ahead = [...document.querySelectorAll('link[rel="prefetch"]')];
  if (!file || !ahead.some((link) => link.getAttribute('href') === file)) {
    throw new Error(`Not the panel of this page: ${file}`);
  }
  return page;
}

/** Everything stays where it is, and only what it says changes. */
async function change(to: () => Promise<void>) {
  if (calm.matches || !document.startViewTransition) {
    await to();
    return;
  }
  const { classList } = document.documentElement;
  classList.add('arriving');
  const going = document.startViewTransition(to);
  // In a tab nobody looks at there is no such picture, and that is all right.
  going.ready.catch(() => undefined);
  going.finished.catch(() => undefined).finally(() => classList.remove('arriving'));
  await going.updateCallbackDone;
}

/** Signed in: the login page turns into the panel. The browser loads the page only if that fails. */
export async function arrive(root: Root) {
  // A phone puts its keyboard away meanwhile.
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  const asked = window.location.pathname.startsWith(withBasePath('/panel'));
  const at = asked ? window.location.href : withBasePath('/panel/');
  try {
    const [page, { Panel, headline, quiet }] = await Promise.all([
      panelPage(at),
      import('./panel').then(async (panel) => {
        if (!asked || window.location.pathname.endsWith('/panel/')) await panel.lookAhead();
        return panel;
      }),
    ]);
    adopt(page);
    setupHttp();
    window.history.replaceState(null, '', at);
    await change(async () => {
      flushSync(() => root.render(<Panel />));
      await quiet();
      headline()?.focus({ preventScroll: true });
    });
  } catch {
    window.location.reload();
  }
}
