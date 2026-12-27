import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { Folds, Form, Several } from '@/app/ui/form';
import type { Rows } from '@/app/ui/form';
import { setLang } from '@/app/ui/lang';
import { forget, useBlank, useDraft } from '@/app/ui/sheet';
import type { Sheet } from '@/app/ui/sheet';
import { leaveItem, view } from '@/app/ui/view';

interface Item {
  name: string;
  port: number;
  quiet?: boolean;
}
const ROWS: Rows = [
  ['name', 'text', ['名字', 'Name'], ''],
  ['port', 'num', ['端口', 'Port'], 53],
  ['quiet', 'sw', ['安静', 'Quiet'], false],
];
const made: Item = { name: 'fresh', port: 7 };

const type = (label: string, text: string) => {
  const box = screen.getByLabelText(label);
  fireEvent.focus(box);
  fireEvent.change(box, { target: { value: text } });
  fireEvent.blur(box);
};
const flip = (label: string) => act(() => screen.getByRole('switch', { name: label }).click());

beforeEach(() => setLang('en'));
afterEach(() => {
  cleanup();
  forget('doc');
  view.set({ open: '', item: '' });
});

describe('an item that was just added to a list', () => {
  const open = (items: Item[]) => {
    let sheet: Sheet<{ items: Item[] }> | null = null;
    const doc = { items };
    function Page() {
      sheet = useDraft('doc', doc, { name: 'doc', save: async () => true });
      return sheet ? (
        <Several<Item>
          sheet={sheet as unknown as Sheet}
          at="items"
          rows={() => ROWS}
          name={(item) => item.name}
          make={() => ({ ...made })}
          add="Add"
        />
      ) : null;
    }
    render(<Page />);
    act(() => screen.getByRole('button', { name: 'Add' }).click());
    return () => sheet?.now.items.at(-1);
  };

  // Whoever reads the list counts on every value an item is made with.
  it.each([
    ['the first', []],
    ['one after others', [{ name: 'old', port: 1 }]],
  ])('still has a value that is put back to its default: %s', (_, items) => {
    const last = open(items);
    type('Name', '');
    type('Port', '53');
    expect(last()).toEqual({ name: '', port: 53 });
  });

  it('lets go of what it was made without', () => {
    const last = open([]);
    flip('Quiet');
    expect(last()).toEqual({ ...made, quiet: true });
    flip('Quiet');
    expect(last()).toEqual(made);
  });
});

describe('where the keyboard is', () => {
  interface Box extends Item {
    inner: Item[];
  }
  const NAMES = ROWS.slice(0, 1);
  const names = { rows: () => NAMES, name: (item: Item) => item.name };
  const press = (name: string, i = 0) =>
    act(() => screen.getAllByRole('button', { name })[i].click());
  const show = (...boxes: Box[]) => {
    const doc = { boxes };
    function Page() {
      const sheet = useDraft('doc', doc, { name: 'doc', save: async () => true });
      const all = sheet as unknown as Sheet;
      return sheet ? (
        <Several<Box>
          {...{ ...names, sheet: all, at: 'boxes', add: 'Add a box' }}
          make={() => ({ name: '', port: 1, inner: [] })}
          below={(_, i) => (
            <Several<Item>
              {...{ ...names, sheet: all, at: `boxes.${i}.inner`, add: 'Add a thing' }}
              make={() => ({ name: '', port: 1 })}
            />
          )}
        />
      ) : null;
    }
    render(<Page />);
  };
  const box = (name: string, ...inner: Item[]): Box => ({ name, port: 1, inner });

  it('goes back to the line of what is closed, one level at a time', () => {
    show(box('a', { name: 'b', port: 1 }));
    press('Edit');
    press('Edit');
    const [outer, inner] = screen.getAllByRole('button', { name: 'Close' });
    act(() => screen.getAllByLabelText('Name')[1].focus());
    act(leaveItem);
    expect([outer.textContent, inner.textContent]).toEqual(['Close', 'Edit']);
    expect(document.activeElement).toBe(inner);
    act(leaveItem);
    expect(outer.textContent).toBe('Edit');
    expect(document.activeElement).toBe(outer);
  });

  it('is in the first empty field of what was just added', async () => {
    show(box('a'));
    press('Add a box');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Name')));
  });

  it('is not lost along with the last one of a list', async () => {
    show(box('a'));
    act(() => screen.getByRole('button', { name: 'Remove' }).focus());
    press('Remove');
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add a box' })),
    );
  });
});

// A list that jumps to the top of its section takes what was just added out of sight.
it('a folded list stays where it is once something is in it, folded or not', () => {
  const doc = { speed: 1, items: [] as Item[] };
  function Page() {
    const sheet = useDraft('doc', doc, { name: 'doc', save: async () => true });
    if (!sheet) return null;
    const list = (
      <Several<Item>
        sheet={sheet as unknown as Sheet}
        at="items"
        rows={() => ROWS}
        name={(item) => item.name}
        make={() => ({ ...made })}
        add="Add"
      />
    );
    return (
      <Folds
        sheet={sheet as unknown as Sheet}
        rows={[['speed', 'num', ['速度', 'Speed'], 1]]}
        rare={[{ count: 1, on: sheet.now.items.length > 0, body: list }]}
      />
    );
  }
  render(<Page />);
  const press = (name: RegExp | string) => act(() => screen.getByRole('button', { name }).click());
  const lines = () => [...document.querySelectorAll('.row')].map((row) => row.textContent);
  // Nothing is in sight yet that “more” could be more than.
  press(/^Show 2.settings$/);
  press('Add');
  press('Close');
  expect(lines()).toEqual([expect.stringContaining('Speed'), expect.stringContaining('fresh')]);
  press('Show fewer');
  expect(lines()).toEqual([expect.stringContaining('fresh')]);
  expect(screen.getByRole('button', { name: /1.more/ })).toBeTruthy();
});

it('something new keeps the values it started with too, and only those', () => {
  let sheet: Sheet<Item> | undefined;
  function Page() {
    ({ sheet } = useBlank<Item>(made));
    return <Form sheet={sheet as Sheet<never>} rows={ROWS} />;
  }
  render(<Page />);
  type('Name', '');
  flip('Quiet');
  flip('Quiet');
  expect(sheet?.now).toEqual({ name: '', port: 7 });
});
