import { describe, expect, it } from 'vitest';

import { pull } from '@/app/ui/unfold';

const clear = { top: 50, bottom: 750 };
describe('how far the page moves for what has just opened', () => {
  it('stays when all of it is in sight', () => {
    expect(pull({ top: 100, bottom: 750 }, clear)).toBe(0);
  });
  it('comes up by what is missing', () => {
    expect(pull({ top: 600, bottom: 900 }, clear)).toBe(150);
  });
  it('stops at its first line when there is more than fits', () => {
    expect(pull({ top: 600, bottom: 1900 }, clear)).toBe(550);
  });
  it('shows as much as was asked for of something long', () => {
    expect(pull({ top: 600, bottom: 1900 }, clear, 240)).toBe(90);
  });
  it('goes back up to what changed above', () => {
    expect(pull({ top: -400, bottom: -100 }, clear)).toBe(-450);
  });
});
