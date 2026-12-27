import type { ReactNode } from 'react';

import type { Option, Rows, When } from '../../ui/form';
import type { Pair } from '../../ui/lang';
import type { Sheet } from '../../ui/sheet';

/** What the rows have to know about the rest of the panel. */
export interface Around {
  /** Settings and core configuration in the form's own words, unsaved changes included. */
  sheet: Sheet;
  /** Every way out the panel's own traffic could take. */
  ways: Option[];
  /** Network interfaces of this server. */
  cards: Option[];
  /** Entrances of this server, by tag. */
  doors: Option[];
}
export interface Group {
  name?: Pair;
  rows: Rows;
  /** When the whole group applies. */
  when?: When;
  /** What the group has besides its rows, before and after them. */
  lead?: ReactNode;
  more?: ReactNode;
}
export interface Category {
  id: string;
  name: Pair;
  groups: (a: Around) => Group[];
}
/** A setting always comes with a value, so a row has no default of its own to fall back on. */
export const SET = null;
