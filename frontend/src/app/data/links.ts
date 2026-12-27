import { parseLinkParts } from '@/lib/xray/link-parts';

import { L, NB } from '../ui/lang';
import { NETWORKS } from './protocols';

/** Links are named after the entrance and the person; on their own page the first is enough. */
export function linkName(remark: string, person: string): string {
  const rest = remark.endsWith(person)
    ? remark.slice(0, -person.length)
    : remark.startsWith(person)
      ? remark.slice(person.length)
      : remark;
  const name = rest.replace(/^[-_|· ]+|[-_|· ]+$/g, '');
  // “Canada” does not belong to someone called “da”: only a whole word is theirs.
  return rest === remark || name.length < rest.length || !rest ? name : remark;
}

/** What a link is called on the page of the person it belongs to, and how it connects. */
export function describeLink(link: string, person: string, i: number, spare = '') {
  const parts = parseLinkParts(link);
  const name =
    linkName(parts?.remark ?? '', person) ||
    spare ||
    parts?.protocol ||
    L(`第 ${i + 1}${NB}条`, `Link ${i + 1}`);
  const kind = parts && name !== parts.protocol && parts.protocol;
  const network = parts?.network ?? '';
  const how = !['TCP', 'RAW'].includes(network) && (NETWORKS[network.toLowerCase()] ?? network);
  return { name, note: [kind, how, parts?.security].filter(Boolean).join(' · ') };
}
