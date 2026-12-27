import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { apply, discard, forget, isChanged, useBlank, useDraft, useDrafts } from '@/app/ui/sheet';
import type { Saved, Sheet } from '@/app/ui/sheet';

interface Doc {
  name: string;
  links: { value: string; note?: string }[];
  deep?: { er?: { still?: string } };
}
const base: Doc = { name: 'a', links: [{ value: 'one' }, { value: 'two' }] };

const open = (save: (next: Doc, was: Doc) => Promise<Saved> = async () => true) => {
  const view = renderHook(
    ({ doc }: { doc: Doc }) => ({
      sheet: useDraft('doc', doc, { name: 'doc', save }) as Sheet<Doc>,
      count: useDrafts().count,
    }),
    { initialProps: { doc: base } },
  );
  const put = (key: string, value: unknown) => act(() => view.result.current.sheet.put(key, value));
  return { view, put, now: () => view.result.current.sheet.now, sum: () => view.result.current };
};

describe('a draft', () => {
  // A draft still on a page would come straight back.
  afterEach(() => {
    cleanup();
    ['doc', 'other'].forEach(forget);
  });

  it('drops edits inside a list once the whole list is replaced', () => {
    const { put, now } = open();
    put('links', [...base.links, { value: '' }]);
    put('links.2.value', 'three');
    put('links', base.links);
    expect(now().links).toEqual(base.links);
    expect(isChanged('doc')).toBe(false);
  });

  it('keeps an edit on its own item when the list is reordered', () => {
    const { put, now } = open();
    const added = { value: 'three' };
    put('links', [...base.links, added]);
    put('links.0.note', 'mine');
    put('links', [base.links[1], { ...base.links[0], note: 'mine' }, added]);
    expect(now().links).toEqual([{ value: 'two' }, { value: 'one', note: 'mine' }, added]);
  });

  it('lets the last word win over an earlier change of the same place', () => {
    const { put, now, sum } = open();
    put('name', 'b');
    act(() => sum().sheet.edit('rename', (old: Doc) => ({ ...old, name: `${old.name}!` })));
    expect(now().name).toBe('b!');
    put('name', 'c');
    expect(now().name).toBe('c');
  });

  it('counts a change of several places as one, and as none once all are back', () => {
    const { put, now, sum } = open();
    put('links.0.value', 'typed');
    act(() => sum().sheet.putAll('keys', { name: 'b', 'links.0.value': 'made' }));
    expect(now()).toEqual({ name: 'b', links: [{ value: 'made' }, { value: 'two' }] });
    expect(sum().count).toBe(1);
    act(() => sum().sheet.putAll('keys', { name: 'a', 'links.0.value': 'one' }));
    expect(sum().count).toBe(0);
  });

  it('does not count a value put back where it was', () => {
    const { put, sum } = open();
    put('name', 'b');
    expect(sum().count).toBe(1);
    put('name', 'a');
    expect(sum().count).toBe(0);
  });

  it('takes back the places it made for a value along with the value', () => {
    const { put, now, sum } = open();
    put('deep.er.still', 'x');
    expect(sum().count).toBe(1);
    put('deep.er.still', undefined);
    expect(now()).toEqual(base);
    expect(sum().count).toBe(0);
  });

  it('leaves an item in its list when the last value of it is cleared', () => {
    const { put, now } = open();
    put('links', [...base.links, { value: '' }]);
    put('links.2.value', undefined);
    expect(now().links).toEqual([...base.links, {}]);
  });

  it('leaves a place the server has, even with nothing left in it', () => {
    const { view, put, now } = open();
    view.rerender({ doc: { ...base, deep: { er: { still: 'here' } } } });
    put('deep.er.still', undefined);
    expect(now().deep).toEqual({ er: {} });
  });

  it('lays unsaved edits over a refreshed document', () => {
    const { view, put, now } = open();
    put('name', 'b');
    view.rerender({ doc: { ...base, links: [{ value: 'fresh' }] } });
    expect(now()).toEqual({ name: 'b', links: [{ value: 'fresh' }] });
  });

  it('keeps what was typed while the save was on its way', async () => {
    let finish: (answer: Saved) => void = () => {};
    const save = vi.fn(() => new Promise<Saved>((resolve) => (finish = resolve)));
    const { put, now, sum } = open(save);
    put('name', 'b');
    const saving = apply();
    put('links.0.value', 'late');
    await act(async () => {
      finish(true);
      await saving;
    });
    expect(now()).toEqual({ name: 'b', links: [{ value: 'late' }, { value: 'two' }] });
    expect(sum().count).toBe(1);
  });

  it('pins a refused save to the fields it names and clears each as it is edited', async () => {
    const { put, sum } = open(async () => ({ 'links.0.value': 'no', name: 'taken' }));
    put('name', 'b');
    await act(() => apply().then(() => undefined));
    expect(sum().sheet.problem('links.0.value')).toBe('no');
    put('links.0.value', 'x');
    expect(sum().sheet.problem('links.0.value')).toBeUndefined();
    expect(sum().sheet.problem('name')).toBe('taken');
    act(() => discard());
    expect(sum().sheet.problem('name')).toBeUndefined();
  });

  // The next item moves up into its place, and would be blamed for what the gone one did.
  it('drops what was wrong with an item along with the item', async () => {
    const refuse = async () => ({ 'links.0.value': 'no such link' });
    const { put, sum } = open(refuse);
    put('links.0.value', 'bad');
    await act(async () => void (await apply()));
    expect(sum().sheet.problem('links.0.value')).toBe('no such link');
    put('links', [{ value: 'two' }]);
    expect(sum().sheet.problem('links.0.value')).toBeUndefined();
  });

  it('does the same for something that is not saved yet', () => {
    const view = renderHook(() => useBlank<Doc>(base));
    act(() => view.result.current.setProblems({ 'links.0.value': 'required' }));
    act(() => view.result.current.sheet.put('links', []));
    expect(view.result.current.sheet.problem('links.0.value')).toBeUndefined();
  });

  it('goes out on top of what the server has by then, not of what was loaded', async () => {
    const newer: Doc = { ...base, links: [{ value: 'changed elsewhere' }] };
    const save = vi.fn(async (_next: Doc, _was: Doc): Promise<Saved> => true);
    const { result } = renderHook(() =>
      useDraft('doc', base, { name: 'doc', save, fresh: async () => newer }),
    );
    act(() => result.current?.put('name', 'b'));
    await act(() => apply().then(() => undefined));
    expect(save).toHaveBeenCalledWith({ ...newer, name: 'b' }, newer);
  });

  // The settings may restart the panel, and then nobody is there to take the rest.
  it('sends the one that others build on ahead, and the one that may restart the panel last', async () => {
    const sent: string[] = [];
    const save = (name: string) => async (): Promise<Saved> => {
      sent.push(name);
      return true;
    };
    const { result } = renderHook(() => ({
      panel: useDraft('panel', base, { name: 'panel', save: save('panel'), last: true }),
      other: useDraft('other', base, { name: 'other', save: save('other') }),
      doc: useDraft('doc', base, { name: 'doc', save: save('doc'), first: true }),
    }));
    for (const one of ['panel', 'other', 'doc'] as const) {
      act(() => result.current[one]?.put('name', 'b'));
    }
    await act(() => apply().then(() => undefined));
    expect(sent).toEqual(['doc', 'other', 'panel']);
  });
});
