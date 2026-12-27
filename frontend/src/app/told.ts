/** What the server writes into the head of a page. Only the panel’s own page has all of it. */
const TOLD = ['csrf-token', 'panel-version', 'db-type'] as const;
type Told = (typeof TOLD)[number];
const find = (page: Document, name: Told) => page.head.querySelector(`meta[name="${name}"]`);

export const told = (name: Told) => find(document, name)?.getAttribute('content') ?? '';

/** Takes over what the server wrote into another page. */
export function adopt(page: Document) {
  for (const name of TOLD) {
    const theirs = find(page, name);
    if (!theirs) continue;
    find(document, name)?.remove();
    document.head.append(theirs);
  }
}
