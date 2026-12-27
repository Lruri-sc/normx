import { readFileSync, readdirSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { listFiles } from './list-files';

// The words of 3x-ui, in 14 languages, kept just as they come so that a merge meets no change of
// ours. The pages bring their own along; the server still answers and notifies with these.

const repoRoot = resolve(process.cwd(), '..');
const translationDir = join(repoRoot, 'internal', 'web', 'translation');

function flattenKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const key = `${prefix}${k}`;
    if (v !== null && typeof v === 'object') {
      keys.push(...flattenKeys(v as Record<string, unknown>, `${key}.`));
    } else {
      keys.push(key);
    }
  }
  return keys;
}

describe('the words of the server', () => {
  const enUS = JSON.parse(readFileSync(join(translationDir, 'en-US.json'), 'utf8'));
  const enKeys = flattenKeys(enUS);

  const blob = listFiles(join(repoRoot, 'internal'), {
    extensions: ['.go'],
    skipDir: (path) => basename(path) === 'dist',
  })
    .filter((file) => !file.endsWith('_test.go'))
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');

  const asked = new Set(
    Array.from(
      blob.matchAll(/\b(?:I18n\w*|i18n|tr)\((?:[\w.]+,\s*)*"([A-Za-z][\w.]*)"(?=\s*[,)])/g),
      (m) => m[1],
    ),
  );

  it('every key the server asks for is there', () => {
    const known = new Set(enKeys);
    expect([...asked].filter((key) => !known.has(key))).toEqual([]);
  });

  it('every locale carries exactly the en-US key set', () => {
    const enSet = new Set(enKeys);
    for (const file of readdirSync(translationDir)) {
      if (!file.endsWith('.json') || file === 'en-US.json') continue;
      const keys = new Set(
        flattenKeys(JSON.parse(readFileSync(join(translationDir, file), 'utf8'))),
      );
      const missing = enKeys.filter((k) => !keys.has(k));
      const orphans = [...keys].filter((k) => !enSet.has(k));
      expect(missing, `${file} is missing keys:\n  ${missing.join('\n  ')}`).toEqual([]);
      expect(orphans, `${file} has keys absent from en-US:\n  ${orphans.join('\n  ')}`).toEqual([]);
    }
  });

  it('every {placeholder} is a name that can be filled in, not text that would be printed raw', () => {
    const raw = readdirSync(translationDir)
      .filter((file) => file.endsWith('.json'))
      .flatMap((file) =>
        Array.from(
          readFileSync(join(translationDir, file), 'utf8').matchAll(/(?<!\{)\{([^{}\n]*)\}(?!\})/g),
          (m) => m[1],
        )
          .filter((name) => !/^\w+$/.test(name))
          .map((name) => `${file}: {${name}}`),
      );
    expect(raw).toEqual([]);
  });
});
