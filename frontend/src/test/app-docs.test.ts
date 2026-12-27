import { describe, expect, it } from 'vitest';

import { curlOf, docsOf, missing, pathOf, typeText } from '@/app/data/docs';
import type { Tried } from '@/app/data/docs';
import spec from '../../public/openapi.json';

const { calls, schemas, sections } = docsOf(spec as never);
const call = (method: string, path: string) => {
  const found = calls.find((c) => c.method === method && c.path === path);
  if (!found) throw new Error(`${method} ${path}`);
  return found;
};
const tried = (more: Partial<Tried> = {}): Tried => ({ values: {}, body: '', token: '', ...more });

describe('the documentation made from the description of the API', () => {
  it('files every call under a section the list has', () => {
    const known = new Set(sections.map((s) => s.id));
    expect(calls.filter((c) => !known.has(c.section))).toEqual([]);
    expect(new Set(calls.map((c) => c.id)).size).toBe(calls.length);
  });

  it('can write out the type of every answer and every body', () => {
    const all = calls.flatMap((c) => [c.body?.schema, ...c.answers.map((a) => a.schema)]);
    const odd = all.filter(Boolean).filter((s) => /undefined|\[object/.test(typeText(s, schemas)));
    expect(odd).toEqual([]);
  });

  it('names something that contains itself instead of writing it out for ever', () => {
    const to = (name: string) => ({ $ref: `#/components/schemas/${name}` });
    const all = { Tree: { type: 'object', properties: { inner: to('Tree') } } };
    expect(typeText(to('Tree') as never, all as never)).toBe('{\n  inner: Tree\n}');
  });

  it('writes types the way TypeScript would', () => {
    const of = (schema: object) => typeText(schema as never, schemas);
    expect(of({ type: 'array', items: { enum: ['a', 'b'] } })).toBe('("a" | "b")[]');
    expect(of({ type: 'string', nullable: true })).toBe('string | null');
    const thing = { required: ['id'], properties: { id: { type: 'integer' }, at: {} } };
    expect(of({ type: 'object', ...thing })).toBe('{\n  id: integer\n  at?: any\n}');
  });
});

describe('trying a call', () => {
  const one = call('GET', '/panel/api/clients/get/{email}');

  it('names what is still missing, and leaves the gap in sight', () => {
    expect(missing(one, {})).toEqual(['email']);
    expect(pathOf(one, tried())).toBe('/panel/api/clients/get/{email}');
    expect(missing(one, { email: 'a' })).toEqual([]);
  });

  it('keeps a name with odd characters in one piece', () => {
    expect(pathOf(one, tried({ values: { email: 'a/b 林' } }))).toBe(
      '/panel/api/clients/get/a%2Fb%20%E6%9E%97',
    );
  });

  // The command is pasted into a shell: a quote inside must not end the argument.
  it('survives a quote in the body, and never writes the token out', () => {
    const add = call('POST', '/panel/api/clients/add');
    const text = curlOf(add, tried({ body: `{"a":"it's"}`, token: 'secret' }), 'https://x');
    expect(text).toContain(`-d '{"a":"it'\\''s"}'`);
    expect(text).toContain('Bearer $TOKEN');
    expect(text).not.toContain('secret');
  });
});
