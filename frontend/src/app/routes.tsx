import { useEffect, useLayoutEffect } from 'react';
import {
  createBrowserRouter,
  isRouteErrorResponse,
  Navigate,
  Outlet,
  useHref,
  useNavigate,
  useRouteError,
} from 'react-router';
import type { NavigateOptions, RouteObject } from 'react-router';
import { I18nProvider, RouterProvider as AriaRouter } from 'react-aria-components';

import { useWebSocketBridge } from '@/api/websocketBridge';

import { useDefaults } from './data/nodes';
import { isOld } from './data/panel';
import { Config, page as config } from './pages/config';
import { EntryPage } from './pages/entry';
import { ExitPage } from './pages/exit';
import { GroupPage } from './pages/exit/group';
import { NewExit } from './pages/exit/new';
import { FeedsPage } from './pages/network/feeds';
import { MoveEntry } from './pages/entry/move';
import { NewEntry } from './pages/entry/new';
import { Home } from './pages/home';
import { Log } from './pages/log';
import { Metrics } from './pages/metrics';
import { Network } from './pages/network';
import { Dns } from './pages/network/dns';
import { RulePage } from './pages/network/rule';
import { SourcesPage } from './pages/network/sources';
import { Settings } from './pages/settings';
import { HappPage, IncyPage } from './pages/settings/app';
import { ChannelPage } from './pages/settings/channel';
import { MixPage } from './pages/settings/mix';
import { MutualTlsPage } from './pages/settings/mtls';
import { PasswordPage } from './pages/settings/password';
import { RestorePage } from './pages/settings/restore';
import { TokensPage } from './pages/settings/tokens';
import { TwoStepPage } from './pages/settings/twostep';
import { AddPeople } from './pages/people/add';
import { Added } from './pages/people/added';
import { EditPeople } from './pages/people/edit';
import { PersonPage } from './pages/person';
import { DocsPage } from './pages/docs';
import { Search } from './pages/search';
import { NewServerPage, ServerPage } from './pages/server';
import { Users } from './pages/users';
import { SpotProvider } from './ui/spot';
import { taste } from './ui/format';
import { L, useLang } from './ui/lang';
import { Btn, Lede } from './ui/parts';
import { hasChanges } from './ui/sheet';
import { Floats, Hero, NavBar, useTravel, Wrap } from './ui/shell';
import { leaveItem, view } from './ui/view';

const outside = (to: string) => /^[a-z][a-z\d+.-]*:/i.test(to);
/** React Router would read an absolute address as a path of its own. */
const useAnyHref = (to: string) => {
  const inside = useHref(outside(to) ? '/' : to);
  return outside(to) ? to : inside;
};

/** What stays while one goes from page to page, but not when the browser loads one. */
const inHand = () => {
  const { busy, toast } = view.get();
  return hasChanges() || config.get().typed !== undefined || Boolean(busy || toast?.run);
};

function Root() {
  const navigate = useNavigate();
  const now = useLang();
  const calendar = useDefaults().datepicker === 'jalalian' ? 'jalalian' : 'gregorian';
  useLayoutEffect(() => taste.set({ calendar }), [calendar]);
  useWebSocketBridge();
  useTravel();
  const go = (to: string, options?: NavigateOptions) => {
    // After an update the server has a new interface, which comes with the next page.
    if (isOld() && !inHand()) {
      window.location.assign(`${rootPath()}${to}`);
      return;
    }
    const from = window.location.pathname.slice(rootPath().length) || '/';
    void navigate(to, {
      ...options,
      state: { from: `${from}${window.location.search}`, ...(options?.state as object) },
    });
  };
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && e.target.matches('input, textarea');
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        void navigate('/search');
        return;
      }
      if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented) return;
      const { open, item } = view.get();
      if (open) {
        view.set({ open: '', oops: '' });
        document.querySelector<HTMLElement>(`[data-opens="${CSS.escape(open)}"]`)?.focus();
      } else if (item) leaveItem();
    };
    window.addEventListener('keydown', keys);
    return () => window.removeEventListener('keydown', keys);
  }, [navigate]);
  return (
    <I18nProvider locale={now === 'zh' ? 'zh-CN' : 'en-US'}>
      <AriaRouter navigate={go} useHref={useAnyHref}>
        <SpotProvider>
          <NavBar />
          <Outlet key={`${now} ${calendar}`} />
          <Floats />
        </SpotProvider>
      </AriaRouter>
    </I18nProvider>
  );
}

function Trouble() {
  const error = useRouteError();
  const lost = isRouteErrorResponse(error) && error.status === 404;
  const text = error instanceof Error ? error.message : '';
  return (
    <main>
      <Wrap>
        <Hero
          title={lost ? L('页面不存在', 'Page not found') : L('页面出错', 'Page error')}
          body={
            <>
              <Lede>
                {lost
                  ? L(
                      '地址有误，或内容已被删除',
                      'The address is wrong, or the content was deleted',
                    )
                  : L(
                      '面板仍在运行，请刷新页面重试',
                      'The panel is still running. Refresh the page to try again.',
                    )}
              </Lede>
              {text && !lost && <p className="mono">{text}</p>}
            </>
          }
          acts={
            <Btn main onPress={() => window.location.assign(`${rootPath()}/`)}>
              {L('返回概览', 'Back to overview')}
            </Btn>
          }
        />
      </Wrap>
    </main>
  );
}

/** Bookmarks from the old interface, and addresses cut short, still lead somewhere. */
export const MOVED: Record<string, string> = {
  '/inbounds': '/network',
  '/clients': '/users',
  '/groups': '/users',
  '/nodes': '/settings/servers',
  '/hosts': '/network',
  '/outbound': '/network',
  '/routing': '/network',
  '/xray': '/settings/core',
  '/servers': '/settings/servers',
  '/network/entries': '/network',
  '/network/exits': '/network',
  '/network/groups': '/network',
  '/network/rules': '/network',
};

export const routes: RouteObject[] = [
  {
    path: '/',
    element: <Root />,
    errorElement: <Trouble />,
    children: [
      { index: true, element: <Home /> },
      { path: 'log', element: <Log /> },
      { path: 'metrics', element: <Metrics /> },
      { path: 'users', element: <Users /> },
      { path: 'users/new', element: <AddPeople /> },
      { path: 'users/added', element: <Added /> },
      { path: 'users/edit', element: <EditPeople /> },
      { path: 'users/:id', element: <PersonPage /> },
      { path: 'network', element: <Network /> },
      { path: 'network/dns', element: <Dns /> },
      { path: 'network/rules/:i', element: <RulePage /> },
      { path: 'network/entries/new/:what?', element: <NewEntry /> },
      { path: 'network/entries/:id', element: <EntryPage /> },
      { path: 'network/entries/:id/move', element: <MoveEntry /> },
      { path: 'network/exits/new/:what?', element: <NewExit /> },
      { path: 'network/exits/:id', element: <ExitPage /> },
      { path: 'network/groups/:tag', element: <GroupPage /> },
      { path: 'network/feeds', element: <FeedsPage /> },
      { path: 'network/geo', element: <SourcesPage /> },
      { path: 'network/config', element: <Config /> },
      { path: 'settings/:cat?', element: <Settings /> },
      { path: 'settings/notify/:channel', element: <ChannelPage /> },
      { path: 'settings/sub/happ', element: <HappPage /> },
      { path: 'settings/sub/incy', element: <IncyPage /> },
      { path: 'settings/sub/mix', element: <MixPage /> },
      { path: 'settings/account/password', element: <PasswordPage /> },
      { path: 'settings/account/twostep', element: <TwoStepPage /> },
      { path: 'settings/backup/restore', element: <RestorePage /> },
      { path: 'settings/dev/tokens', element: <TokensPage /> },
      { path: 'settings/servers/mtls', element: <MutualTlsPage /> },
      { path: 'search', element: <Search /> },
      { path: 'api-docs/:section?', element: <DocsPage /> },
      { path: 'servers/new', element: <NewServerPage /> },
      { path: 'servers/:id', element: <ServerPage /> },
      ...Object.entries(MOVED).map(([path, to]) => ({
        path: path.slice(1),
        element: <Navigate to={to} replace />,
      })),
    ],
  },
];

export const rootPath = () => `${(window.X_UI_BASE_PATH || '/').replace(/\/+$/, '')}/panel`;
export const makeRouter = () => createBrowserRouter(routes, { basename: rootPath() });
