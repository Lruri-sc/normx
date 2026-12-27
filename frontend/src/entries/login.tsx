import { createRoot } from 'react-dom/client';

import { setupHttp } from '@/api/http-init';
import { arrive } from '@/app/arrive';
import { Login } from '@/app/pages/login';
import { recoverFromUpdates } from '@/app/recover';
import '@/app/ui/css/index.css';
import { startLang } from '@/app/ui/lang';
import { startTheme } from '@/app/ui/theme';

recoverFromUpdates(import.meta.url);
setupHttp();
startLang();
startTheme();

const app = document.getElementById('app');
if (app) {
  const root = createRoot(app);
  root.render(<Login onIn={() => arrive(root)} />);
}

// Safari leaves the files of the panel for later; asked for by hand, they are in its cache.
if (!document.createElement('link').relList.supports('prefetch')) {
  window.addEventListener('load', () => {
    for (const { href } of document.querySelectorAll<HTMLLinkElement>('link[rel="prefetch"]')) {
      fetch(href).catch(() => undefined);
    }
  });
}
