import { useQueries } from '@tanstack/react-query';

import { linksOf, personPath, useChosen, useSubscribing } from '../../data/people';
import type { Person } from '../../data/people';
import { copy } from '../../ui/copy';
import { count, L, NB } from '../../ui/lang';
import { Act, Btn, Lede, Spec } from '../../ui/parts';
import { Detail } from '../../ui/shell';
import { CodeRow, Direct } from '../../ui/code-row';

/** Without a subscription the first line of each person stands in for it. */
function useOneEach(people: Person[]): string[] {
  const { on, link } = useSubscribing();
  const direct = useQueries({
    queries: people.map((p) => ({ ...linksOf(p.email), enabled: !on })),
  });
  return people.map((p, i) => link(p.subId) || direct[i].data?.[0] || '');
}

/** An address goes without its https://, a share link is shown in full; one still loading is ''. */
const shown = (link: string) =>
  /^(https?:|$)/.test(link) ? link.replace(/^https?:\/\//, '') : <Direct link={link} />;

/** What is left to do after adding several: hand each of them their link. */
export function Added() {
  const people = useChosen();
  const links = useOneEach(people);
  const ready = links.filter(Boolean);
  return (
    <Detail
      up="/users"
      title={L(`已添加 ${people.length}${NB}个用户`, `Added ${count(people.length, 'user')}`)}
      body={<Lede>{L('每个用户一条链接', 'One link per user')}</Lede>}
      acts={
        <>
          <Btn
            main
            off={!ready.length}
            onPress={() =>
              void copy(
                ready.join('\n'),
                L(`已复制 ${ready.length}${NB}条链接`, `Copied ${count(ready.length, 'link')}`),
              )
            }
          >
            {L('复制全部链接', 'Copy all links')}
          </Btn>
          <Act to="/users/new">{L('继续添加', 'Add more')}</Act>
        </>
      }
    >
      <Spec title={L('链接', 'Links')}>
        {people.map((p, i) => (
          <CodeRow
            key={p.id}
            id={`added-${p.id}`}
            name={p.email}
            note={shown(links[i])}
            value={links[i]}
          >
            <Act to={personPath(p)}>{L('查看', 'View')}</Act>
          </CodeRow>
        ))}
      </Spec>
    </Detail>
  );
}
