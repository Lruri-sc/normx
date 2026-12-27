import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, expect, it } from 'vitest';

import { JsonBox } from '@/app/ui/json-box';
import { forget, useDraft } from '@/app/ui/sheet';
import { Floats } from '@/app/ui/shell';

const base = { doc: { a: 1 } as object };

function Page() {
  const sheet = useDraft('doc', base, { name: '文档', save: async () => true })!;
  const [typed, setTyped] = useState<string>();
  return (
    <>
      <JsonBox
        label="文档"
        value={sheet.now.doc}
        typed={typed}
        onType={setTyped}
        take={(doc) => sheet.edit('doc', () => ({ doc }))}
      />
      <Floats />
    </>
  );
}

afterEach(() => act(() => forget('doc')));

it('has nothing to apply while the text is broken, and says why once the typing stops', async () => {
  render(<Page />);
  const box = screen.getByLabelText<HTMLTextAreaElement>('文档');
  const type = (value: string) => fireEvent.change(box, { target: { value } });

  type('{"a": 2}');
  expect(screen.getByRole('button', { name: '应用' })).toBeTruthy();

  type('{"a": 3');
  expect(screen.queryByRole('button', { name: '应用' })).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
  expect((await screen.findByRole('alert')).textContent).toBe('末尾缺少“}”');

  fireEvent.click(screen.getByRole('button', { name: '放弃' }));
  expect(JSON.parse(box.value)).toEqual({ a: 2 });
  expect(screen.getByRole('button', { name: '应用' })).toBeTruthy();
});
