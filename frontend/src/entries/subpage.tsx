import { createRoot } from 'react-dom/client';

import { deviceOf, guestOf } from '@/app/data/guest';
import { Guest } from '@/app/pages/guest';
import { recoverFromUpdates } from '@/app/recover';
import '@/app/ui/css/index.css';
import { taste } from '@/app/ui/format';
import { startLang } from '@/app/ui/lang';
import { startTheme } from '@/app/ui/theme';

recoverFromUpdates(import.meta.url);
startLang('subLang');
startTheme();

const data = window.__SUB_PAGE_DATA__ ?? {};
taste.set({ calendar: data.datepicker ?? 'gregorian' });
const root = document.getElementById('app');
if (root) {
  createRoot(root).render(
    <Guest
      mine={guestOf(data, Date.now())}
      device={deviceOf(navigator.userAgent, navigator.maxTouchPoints)}
    />,
  );
}
