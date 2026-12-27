import { useNavigate } from 'react-router';

import { exitKind, exitName } from '../../data/exits';
import type { Exit, Net } from '../../data/exits';
import { Slot } from '../../ui/choose';
import type { Choice } from '../../ui/choose';
import { L } from '../../ui/lang';
import { Word } from '../../ui/parts';

/** “Outbound Tokyo”, with the exit as the word that can be changed. */
export function goes(net: Net, tag: string, { of = 'to', after = false } = {}) {
  const x = net.byTag(tag);
  return (
    <>
      {L('出站', after ? 'outbound' : 'Outbound')}{' '}
      <Word opens={of} dim={!tag}>
        {x ? exitName(x) : tag || L('未选择', 'not selected')}
      </Word>
    </>
  );
}

/** Every exit there is, and the way to a new one. */
export function Exits({
  of = 'to',
  net,
  now,
  pick,
  which = () => true,
  first,
}: {
  of?: string;
  net: Net;
  now: string;
  pick: (x: Exit) => void;
  which?: (x: Exit) => boolean;
  /** Offered ahead of the exits. */
  first?: Choice[];
}) {
  const navigate = useNavigate();
  const all = net.exits.filter((x) => x.tag && which(x));
  const choices = (): Choice[] => [
    ...(all.length > 12 ? [{ filter: L('搜索出站', 'Search outbounds') }] : []),
    ...(first ?? []),
    ...all.map((x) => ({
      label: exitName(x),
      find: `${exitName(x)} ${x.tag} ${exitKind(x)}`,
      on: x.tag === now,
      run: () => pick(x),
    })),
    {
      label: L('添加出站 ›', 'Add outbound ›'),
      run: () => void navigate('/network/exits/new', { state: { from: window.location.pathname } }),
    },
  ];
  return <Slot of={of} label={L('出站', 'Outbound')} choices={choices} />;
}
