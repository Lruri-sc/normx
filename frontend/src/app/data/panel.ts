import { useQueries, useQuery } from '@tanstack/react-query';

import { withBasePath } from '@/api/http-init';
import { liveStatus } from '@/api/queries/useStatusQuery';
import { keys } from '@/api/queryKeys';
import type { Status } from '@/models/status';
import { queryClient } from '@/queryClient';
import { PromiseUtil } from '@/utils';

import { act, endSession, get, post } from '../api';
import { told } from '../told';
import { discard } from '../ui/sheet';

/** The version that runs now. The page itself was only told the one it was loaded from. */
export const useVersion = () =>
  useQuery({ ...liveStatus, select: (status) => status.panelVersion }).data ||
  told('panel-version');
/** The panel was updated under the page that is open, which goes on as the old interface. */
export function isOld() {
  const now = queryClient.getQueryData<Status>(liveStatus.queryKey)?.panelVersion;
  return Boolean(now) && now !== told('panel-version');
}

export interface UpdateInfo {
  channel: string;
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  dockerImage: boolean;
}
export const checkUpdate = (channel?: 'stable' | 'dev') =>
  get<UpdateInfo>('/server/getPanelUpdateInfo', channel && { channel }, { timeout: 2e4 });
/** The newest version of each channel. Asks GitHub, so only when somebody is about to choose. */
export function useLatest(on: boolean) {
  const ask = (channel: 'stable' | 'dev') => ({
    queryKey: ['server', 'latest', channel],
    queryFn: () => checkUpdate(channel),
    enabled: on,
    staleTime: 6e5,
    retry: false,
  });
  const [stable, dev] = useQueries({ queries: [ask('stable'), ask('dev')] });
  return { stable: stable.data?.latestVersion, dev: dev.data?.latestVersion };
}

/** Follows the updater until it reports back; the panel itself is away for part of that time. */
export async function updatePanel(): Promise<'success' | 'failed' | 'timeout'> {
  const { runId } = await post<{ runId: string }>('/server/updatePanel');
  await PromiseUtil.sleep(5000);
  const deadline = Date.now() + 9e4;
  while (Date.now() < deadline) {
    const now = await get<{ runId: string; state: string }>('/server/getUpdateStatus', undefined, {
      timeout: 2000,
    }).catch(() => null);
    if (now?.runId === runId && now.state === 'success') return 'success';
    if (now?.runId === runId && now.state === 'failed') return 'failed';
    await PromiseUtil.sleep(2000);
  }
  return 'timeout';
}

/** Restarts the panel and comes back to `url` once it answers again. The core keeps running. */
export async function restartPanel(url = window.location.href) {
  await post('/setting/restartPanel');
  await PromiseUtil.waitForPanel(url, { delay: 3000, interval: 1000 });
  window.location.assign(url);
  if (url === window.location.href) window.location.reload();
}

/** The way back in: whatever this page still held belongs to a session that is over. */
export function toSignIn() {
  discard();
  window.location.replace(withBasePath('/'));
}
/** If the panel could not end the session, it runs on, and so does this page. */
export async function signOut() {
  const { ok } = await act('signout', endSession);
  if (ok) toSignIn();
}
/** Puts a backup in place of everything here, and says whether the panel came back where it was. */
export async function restoreFrom(file: File, keepHostSettings: boolean) {
  const form = new FormData();
  form.append('db', file);
  form.append('keepHostSettings', String(keepHostSettings));
  await post('/server/importDB', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 0,
  });
  const back = await PromiseUtil.waitForPanel(window.location.href, {
    delay: 4000,
    interval: 1000,
  });
  if (!back || keepHostSettings) return back;
  // It answers, but perhaps under the path it had in the backup.
  const door = await fetch(withBasePath('/'), { cache: 'no-store' }).catch(() => null);
  return Boolean(door?.ok);
}

export const download = (path: string) => {
  window.location.href = withBasePath(`/panel/api${path}`);
};
export const backup = () => download('/server/getDb');
export const backupForSqlite = () => download('/server/getMigration');
export const onPostgres = () => told('db-type') === 'postgres';

export interface AllSettings extends Record<string, unknown> {
  tgBotEnable?: boolean;
  tgBotBackup?: boolean;
  tgRunTime?: string;
  discordBotEnable?: boolean;
  discordBotBackup?: boolean;
  discordRunTime?: string;
}
export const useSettings = () =>
  useQuery({
    queryKey: keys.settings.all(),
    queryFn: () => post<AllSettings>('/setting/all'),
    staleTime: Infinity,
  });

/** Ports of this machine the panel itself listens on. */
export function usePanelPorts(): number[] {
  const { data } = useSettings();
  return [data?.webPort, data?.subEnable !== false && data?.subPort].map(Number).filter(Boolean);
}
