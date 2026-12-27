import { useQuery } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';

import { keys } from '@/api/queryKeys';
import type { RealityWatchStatus } from '@/generated/types';
import type { RawInboundRow } from '@/lib/xray/inbound-form-adapter';

import { get } from '../../api';
import { useDraft } from '../../ui/sheet';
import type { Sheet } from '../../ui/sheet';
import { useEntries } from '../entries';
import { usePeople } from '../people';
import type { Person } from '../people';
import { usePanelPorts } from '../panel';
import { entryName } from '../protocols';
import { NOT_WATCHED, securityOf, valuesOf } from './model';
import type { Address, EntryDoc, Fall } from './model';
import { saveEntry } from './save';

export type EntryRow = RawInboundRow & { id: number; up: number; down: number };

// Under `inbounds`, so that refreshing the list of entrances refreshes these as well.
const part = (id: number, name: string) => ['inbounds', name, id];

export const useEntryRow = (id: number) =>
  useQuery({
    queryKey: part(id, 'one'),
    queryFn: () => get<EntryRow>(`/inbounds/get/${id}`),
    enabled: id > 0,
  });

type StoredFall = Fall & { childId: number };
const fallOf = (f: StoredFall): Fall => ({
  childId: f.childId > 0 ? f.childId : null,
  name: f.name ?? '',
  alpn: f.alpn ?? '',
  path: f.path ?? '',
  dest: f.dest ?? '',
  xver: f.xver ?? 0,
});
const useFalls = (id: number, on: boolean) =>
  useQuery({
    queryKey: part(id, 'falls'),
    queryFn: async () =>
      ((await get<StoredFall[] | null>(`/inbounds/${id}/fallbacks`)) ?? []).map(fallOf),
    enabled: on,
  });

const useAddresses = (id: number) =>
  useQuery({
    queryKey: keys.hosts.byInbound(id),
    queryFn: async () => (await get<Address[] | null>(`/hosts/byInbound/${id}`)) ?? [],
    enabled: id > 0,
  });

/** What the panel saw when it last visited the site this entrance passes for. */
export const useWatchStatus = (id: number, on: boolean) =>
  useQuery({
    queryKey: part(id, 'watch'),
    queryFn: () => get<RealityWatchStatus>(`/realityWatch/status/${id}`),
    enabled: on,
    refetchInterval: 60e3,
  });

export const usersOf = (people: Person[], id: number) =>
  people.filter((p) => p.inboundIds?.includes(id));

/** Everything one entrance is made of, from the four places the server keeps it in. */
export function useEntryDoc(id: number) {
  const row = useEntryRow(id);
  const people = usePeople();
  const v = useMemo(() => row.data && valuesOf(row.data), [row.data]);
  const fallible = v?.protocol === 'vless' || v?.protocol === 'trojan';
  const falls = useFalls(id, fallible);
  const hosts = useAddresses(id);
  const watched = Boolean(v) && securityOf(v!) === 'reality';
  const status = useWatchStatus(id, watched);

  const auto = status.data?.auto ?? false;
  const spares = status.data?.spares;
  const watch = useMemo(() => (spares ? { auto, spares } : NOT_WATCHED), [auto, spares]);
  // The list of people moves with every byte they use; who may use this entrance rarely does.
  const ids = usersOf(people.data ?? [], id)
    .map((p) => p.id)
    .join();
  const who = useMemo(() => (ids ? ids.split(',').map(Number) : []), [ids]);

  const ready =
    v && people.data && hosts.data && (!fallible || falls.data) && (!watched || !status.isPending);
  const base = useMemo<EntryDoc | undefined>(
    () => (ready ? { v, who, falls: falls.data ?? [], hosts: hosts.data ?? [], watch } : undefined),
    [ready, v, who, falls.data, hosts.data, watch],
  );
  return { base, row: row.data, status: status.data, isError: row.isError };
}

export function useEntrySheet(id: number, base: EntryDoc | undefined): Sheet<EntryDoc> | null {
  const { data: entries = [] } = useEntries();
  const { data: people = [] } = usePeople();
  const own = usePanelPorts().join();
  const save = useCallback(
    (next: EntryDoc, was: EntryDoc) =>
      saveEntry(next, was, { id, entries, people, own: own.split(',').map(Number) }),
    [id, entries, people, own],
  );
  return useDraft(`entry:${id}`, base, { name: base ? entryName(base.v) : '', save });
}
