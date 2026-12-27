import { describe, it, expect } from 'vitest';

import { REMARK_VARIABLES, hasRemarkTokens, previewRemark } from '@/lib/remark/remarkVariables';

describe('remark variables', () => {
  it('tells a template from plain text', () => {
    expect(hasRemarkTokens('hi {{EMAIL}}')).toBe(true);
    expect(hasRemarkTokens('plain')).toBe(false);
  });

  it('previewRemark substitutes known tokens and drops unknown', () => {
    expect(previewRemark('plain text')).toBe('plain text');
    expect(previewRemark('{{EMAIL}}')).toBe('john');
    expect(previewRemark('{{EMAIL}} · {{TRAFFIC_LEFT}} · {{DAYS_LEFT}}d')).toBe(
      'john · 41.60GB · 12d',
    );
    expect(previewRemark('{{NOT_A_TOKEN}}')).toBe('');
  });

  it('every catalog token previews to its own sample', () => {
    for (const v of REMARK_VARIABLES) {
      expect(v.sample.length).toBeGreaterThan(0);
      expect(previewRemark(`{{${v.token}}}`)).toBe(v.sample);
    }
  });
});
