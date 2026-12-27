import { Children } from 'react';
import type { ReactNode } from 'react';

import { fused, shaped } from '../../ui/lens';
import type { Fusion, Shapes } from '../../ui/lens';
import { Folds, Form } from '../../ui/form';
import type { Rare, Rows } from '../../ui/form';
import { inside } from '../../ui/sheet';
import type { Sheet } from '../../ui/sheet';

/** One block of settings: where it is, how its rows map onto it, and which rows are rare. */
export interface Part {
  at: string;
  first: Rows;
  more?: Rows;
  shapes?: Shapes;
  fusions?: Record<string, Fusion>;
  quiet?: readonly string[];
  /** Rows whose new value has to come from the server first. `true` means it was taken care of. */
  asks?: Record<string, (value: never) => boolean>;
}

export function dressed(
  sheet: Sheet,
  { shapes, fusions, asks }: Pick<Part, 'shapes' | 'fusions' | 'asks'>,
): Sheet {
  const plain = shapes ? shaped(sheet, shapes) : sheet;
  const own = fusions ? fused(plain, fusions, sheet) : plain;
  if (!asks) return own;
  return {
    ...own,
    put(key, value) {
      if (!asks[key]?.(value as never)) own.put(key, value);
    },
  };
}
export const partOf = (sheet: Sheet<never>, part: Part) =>
  dressed(part.at ? inside(sheet, part.at) : (sheet as unknown as Sheet), part);

/** The rows everyone needs, whatever belongs right below them, and the rest folded. */
export function Block({
  sheet,
  part,
  rare,
  below = false,
  children,
}: {
  sheet: Sheet<never>;
  part: Part;
  /** Folded together with the rare rows. */
  rare?: readonly Rare[];
  /** Its section already shows something above it. */
  below?: boolean;
  children?: ReactNode;
}) {
  const own = partOf(sheet, part);
  const more = part.more ?? [];
  const all = [...part.first, ...more];
  return (
    <>
      <Form sheet={own} rows={part.first} all={all} />
      {children}
      {(more.length > 0 || rare) && (
        <Folds
          sheet={own}
          rows={more}
          all={all}
          quiet={part.quiet}
          rare={rare}
          below={below || Children.toArray(children).length > 0}
        />
      )}
    </>
  );
}
