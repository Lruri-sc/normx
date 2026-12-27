import { useQuery } from '@tanstack/react-query';

import { queryClient } from '@/queryClient';

import { get, post } from '../api';
import type { Pair } from '../ui/lang';

export type Scope = 'admin' | 'monitor' | 'node-sync' | 'node-admin';
export const SCOPES: readonly (readonly [Scope, Pair, note: Pair])[] = [
  [
    'admin',
    ['完全访问', 'Full access'],
    ['可执行面板的全部操作', 'Can do everything the panel can'],
  ],
  [
    'monitor',
    ['只读', 'Read only'],
    ['仅可查看状态，不可修改', 'Can view the status, but not change anything'],
  ],
  [
    'node-sync',
    ['同步服务器', 'Sync server'],
    ['供其他面板同步本机的入站和用户', 'Lets another panel sync this server’s inbounds and users'],
  ],
  [
    'node-admin',
    ['同步并管理服务器', 'Sync and manage server'],
    ['除同步外，还可更新面板、下发规则', 'Can also update this panel and send rules'],
  ],
];
export interface Token {
  id: number;
  name: string;
  scope: Scope;
  enabled: boolean;
  /** Seconds. */
  createdAt: number;
  /** Milliseconds, 0 for never. */
  expiresAt: number;
}

const KEY = ['settings', 'tokens'];
export const useTokens = (enabled = true) =>
  useQuery({
    enabled,
    queryKey: KEY,
    queryFn: async () => (await get<Token[] | null>('/setting/apiTokens')) ?? [],
  });
const refresh = () => queryClient.invalidateQueries({ queryKey: KEY });

/** The token itself is in this answer only; the server keeps nothing it could be read from. */
export async function mintToken(name: string, scope: Scope, expiresAt: number) {
  const { token } = await post<{ token: string }>('/setting/apiTokens/create', {
    name,
    scope,
    expiresAt,
  });
  await refresh();
  return token;
}
export async function switchToken(t: Token, enabled: boolean) {
  await post(`/setting/apiTokens/setEnabled/${t.id}`, { enabled, expectedScope: t.scope });
  await refresh();
}
export async function revokeToken(t: Token) {
  await post(`/setting/apiTokens/delete/${t.id}`, { expectedScope: t.scope });
  await refresh();
}
