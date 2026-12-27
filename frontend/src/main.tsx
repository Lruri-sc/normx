import { createRoot } from 'react-dom/client';

import { setupHttp } from '@/api/http-init';
import { Panel } from '@/app/panel';
import { recoverFromUpdates } from '@/app/recover';
import '@/app/ui/css/index.css';
import { startLang } from '@/app/ui/lang';
import { startTheme } from '@/app/ui/theme';

recoverFromUpdates(import.meta.url);
setupHttp();
startLang();
startTheme();

const root = document.getElementById('app');
if (root) createRoot(root).render(<Panel />);
