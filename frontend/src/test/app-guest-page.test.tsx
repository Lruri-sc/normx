import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';

import { guestOf } from '@/app/data/guest';
import { Guest } from '@/app/pages/guest';

const NOW = Date.UTC(2026, 5, 15);
const open = (more: Partial<SubPageData>) => {
  const data: SubPageData = {
    sId: 'abc',
    enabled: true,
    downloadByte: '5',
    uploadByte: '5',
    totalByte: '100',
    expire: '0',
    subUrl: 'https://a.example/sub/abc',
    links: [],
    emails: [],
    ...more,
  };
  render(<Guest mine={guestOf(data, NOW)} device="ios" />);
  return screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
};

it('says when the subscription can be used', () => {
  expect(open({})).toContain('导入订阅');
});

// The lines can be added all the same, and work again without a change once it is renewed.
it.each([
  ['that has ended', { expire: String(NOW / 1000 - 1) }],
  ['with nothing left', { downloadByte: '95' }],
  ['that is paused', { enabled: false }],
])('does not promise a connection to a plan %s', (_, more) => {
  const steps = open(more);
  expect(steps).not.toContain('导入订阅');
  expect(steps).toContain('导入订阅（恢复后可用）');
});

// “停用了，长期有效” argues with itself, and in English it reads as paused for good.
it('says who can bring back what is paused, not how long it would last', () => {
  open({ enabled: false, totalByte: '0' });
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('已停用');
  expect(document.body.textContent).toContain('请联系管理员恢复使用');
  expect(document.body.textContent).not.toContain('永久有效');
});
