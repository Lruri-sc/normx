import { fetchMixedProxyLinks } from '@/api/mixedLinks';
import { fetchInboundLinks } from '@/api/shareLinks';
import type { InboundMoveBlock, InboundMovePreview, InboundMoveStatus } from '@/generated/types';
import { hostLinksClosed, withHostEndpoints } from '@/lib/hosts/host-link';
import { buildClonePayload, pickClonePort } from '@/lib/xray/inbound-clone';
import { inboundFromDb } from '@/lib/xray/inbound-from-db';
import type { DbInboundLike } from '@/lib/xray/inbound-from-db';
import { genAmneziaWGLinks, genWireguardLinks, preferPublicHost } from '@/lib/xray/inbound-link';
import { queryClient } from '@/queryClient';

import { get, json, post, Refused } from '../../api';
import { L } from '../../ui/lang';
import { entriesQuery } from '../entries';
import type { Entry } from '../entries';
import type { Person } from '../people';
import { entryName } from '../protocols';
import type { EntryRow } from './load';
import type { Address } from './model';
import { refreshAll } from './save';

const once = async <T>(run: Promise<T>) => {
  try {
    return await run;
  } finally {
    await refreshAll();
  }
};
export const setOpen = (id: number, enable: boolean) =>
  once(json(`/inbounds/setEnable/${id}`, { enable }));
export const removeEntry = (id: number) => once(post(`/inbounds/del/${id}`));
export const zeroEntry = (id: number) => once(post(`/inbounds/${id}/resetTraffic`));
export const zeroEntries = () => once(post('/inbounds/resetAllTraffics'));

/** They keep every other way in. */
export const showOut = (id: number, people: Person[]) =>
  once(json('/clients/bulkDetach', { emails: people.map((p) => p.email), inboundIds: [id] }));
export const removeUsers = (id: number) => once(post(`/inbounds/${id}/delAllClients`));

export async function removeEntries(ids: number[]) {
  const { skipped } = await once(
    json<{ deleted: number; skipped?: { id: number; reason: string }[] | null }>(
      '/inbounds/bulkDel',
      { ids },
    ),
  );
  if (skipped?.length) throw new Refused(skipped[0].reason);
}

const copyName = (name: string, all: string[]) => {
  const stem = name.replace(/ \d+$/, '');
  let n = 2;
  while (all.includes(`${stem} ${n}`)) n += 1;
  return `${stem} ${n}`;
};
/** The same settings under new keys and on a free port, closed and with nobody in it yet. */
export async function copyEntry(row: EntryRow, nodeId: number | null) {
  // Read afresh: several copies in a row must not all take the same port.
  const entries = await queryClient.fetchQuery(entriesQuery);
  const there = entries.filter((e) => (e.nodeId || null) === nodeId);
  const source = row as unknown as DbInboundLike;
  const payload = buildClonePayload(
    source,
    pickClonePort(new Set(there.map((e) => e.port))),
    nodeId,
  );
  const name = entryName({ ...(row as Entry), port: 0 });
  const made = await once(
    json<{ id: number }>('/inbounds/add', {
      ...payload,
      remark: copyName(name, entries.map(entryName)),
    }),
  );
  return made.id;
}
export async function importEntry(text: string) {
  return once(post<{ id: number }>('/inbounds/import', { data: text }));
}

/* ── What users are given ─────────────────────────── */
const TUNNELS: Record<string, typeof genWireguardLinks> = {
  wireguard: genWireguardLinks,
  amneziawg: genAmneziaWGLinks as typeof genWireguardLinks,
};
export interface Place {
  hosts: Address[];
  /** The address of the server it lives on, when that is another one. */
  nodeAddress?: string;
  publicHost?: string;
}
function tunnel(row: EntryRow, { hosts, nodeAddress = '', publicHost }: Place) {
  const inbound = inboundFromDb(row as unknown as DbInboundLike);
  if (hostLinksClosed(inbound, row.id, hosts)) return '';
  const fallbackHostname = preferPublicHost(window.location.hostname, publicHost ?? '');
  return TUNNELS[row.protocol ?? '']({
    inbound: withHostEndpoints(inbound, row.id, hosts, nodeAddress, fallbackHostname),
    remark: row.remark ?? '',
    hostOverride: nodeAddress,
    fallbackHostname,
  });
}
/** Every user's link to this entrance, one per line. */
export async function linksTo(row: EntryRow, place: Place): Promise<string[]> {
  if (row.protocol === 'http' || row.protocol === 'mixed') {
    const { endpoints } = await fetchMixedProxyLinks(row.id);
    return endpoints.flatMap((e) =>
      e.links.map((l) => (row.protocol === 'http' ? l.http : l.socks5)),
    );
  }
  const links =
    (row.protocol ?? '') in TUNNELS
      ? tunnel(row, place).split(/\r?\n/)
      : await fetchInboundLinks(row.id);
  const all = links.filter(Boolean);
  if (!all.length)
    throw new Error(L('暂无可用用户，没有链接', 'No enabled users, so there are no links'));
  return all;
}
/** One file per user, zipped. The zip code is large, so it is fetched when it is wanted. */
export async function configFiles(id: number, { hosts, nodeAddress, publicHost }: Place) {
  const { buildInboundPeerArchive } = await import('@/lib/inbounds/peer-export');
  return buildInboundPeerArchive(
    id,
    { hosts, nodeAddress, publicHost },
    new AbortController().signal,
  );
}
export const hasConfigs = (protocol = '') => protocol in TUNNELS;
export const allLinks = async () => (await get<string[] | null>('/inbounds/allLinks')) ?? [];

/* ── Moving to another server ─────────────────────── */
export const moveStatus = (id: number) =>
  get<InboundMoveStatus | null>(`/inbounds/move/${id}/status`);
export const movePreview = (id: number, destinationId: number) =>
  json<InboundMovePreview>(`/inbounds/move/${id}/preview`, { destinationId });
export const reserveMove = (id: number, destinationId: number, snapshotDigest: string) =>
  json<InboundMoveStatus>(`/inbounds/move/${id}/reserve`, { destinationId, snapshotDigest });
export const stepMove = (operation: string, step: 'start' | 'cancel' | 'recover') =>
  post<InboundMoveStatus>(`/inbounds/move/operation/${operation}/${step}`);
/** What a server still lacks before anything can move there, if that is why it was refused. */
export const heldBy = (error: unknown) =>
  error instanceof Refused ? (error.about as InboundMoveBlock | null) : null;
/** Checks a move, after introducing this panel to a server that does not know it. Either of them
 *  forgets the other when it restarts, so that belongs to every move. */
export async function readyToMove(id: number, to: number, tries = 2): Promise<InboundMovePreview> {
  try {
    return await movePreview(id, to);
  } catch (error) {
    const held = heldBy(error);
    if (held?.needs !== 'enroll' || !tries) throw error;
    await post(`/inbounds/move/enroll/${held.nodeId}`);
    return readyToMove(id, to, tries - 1);
  }
}
