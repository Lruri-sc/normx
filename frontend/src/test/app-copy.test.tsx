import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';

import { copyFetched } from '@/app/ui/copy';
import { Toast } from '@/app/ui/toast';

it('offers one more press when the text came too late for the browser to allow it', async () => {
  const taken: string[] = [];
  let pressed = false;
  document.execCommand = () => pressed && taken.push(String(window.getSelection())) > 0;
  render(<Toast />);

  await act(() => copyFetched('vless://a\nvless://b', '2 条链接复制好了。'));
  expect(taken).toEqual([]);

  pressed = true;
  await act(async () => void fireEvent.click(screen.getByRole('button', { name: '复制' })));
  expect(taken).toEqual(['vless://a\nvless://b']);
  expect(screen.getByRole('status').textContent).toBe('2 条链接复制好了。');
});
