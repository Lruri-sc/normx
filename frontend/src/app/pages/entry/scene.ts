import type { Entry } from '../../data/entries';
import type { EntryDoc } from '../../data/entry/model';
import type { Sheet } from '../../ui/sheet';

/** What every section of an entrance's page is given. */
export interface Scene {
  sheet: Sheet<EntryDoc>;
  /** Missing while the entrance is still being made. */
  id?: number;
  entries: Entry[];
}
/** The parts of a sheet that take a path do not care whose document it is. */
export const loose = <T>(sheet: Sheet<T>) => sheet as unknown as Sheet<never>;
export const bare = (sheet: Sheet<EntryDoc>) => sheet as unknown as Sheet;
