import { useQuery } from '@tanstack/react-query';

import { HttpError, httpRequest, withBasePath } from '@/api/http-init';

/** The part of JSON Schema the panel's own description of itself uses. */
export interface Schema {
  $ref?: string;
  type?: string;
  format?: string;
  description?: string;
  enum?: readonly unknown[];
  default?: unknown;
  nullable?: boolean;
  required?: readonly string[];
  properties?: Record<string, Schema>;
  additionalProperties?: Schema | boolean;
  items?: Schema;
  allOf?: readonly Schema[];
  anyOf?: readonly Schema[];
  oneOf?: readonly Schema[];
}
export type Schemas = Record<string, Schema>;

export interface Part {
  name: string;
  where: 'path' | 'query' | 'header' | 'body';
  about: string;
  must: boolean;
  schema: Schema;
}
export interface Answer {
  code: string;
  about: string;
  schema?: Schema;
  example?: unknown;
}
export interface Message {
  type: string;
  summary: string;
  payloadSchema: Schema;
  example: unknown;
}
export interface Call {
  id: string;
  method: string;
  path: string;
  section: string;
  summary: string;
  about: string;
  parts: Part[];
  body?: { kind: 'json' | 'form' | 'file'; example?: unknown; schema?: Schema };
  answers: Answer[];
  messages: Message[];
}
export interface Docs {
  sections: { id: string; name: string; about: string }[];
  calls: Call[];
  schemas: Schemas;
}

interface Media {
  schema?: Schema;
  example?: unknown;
}
interface Operation {
  tags: string[];
  summary: string;
  description?: string;
  operationId: string;
  parameters?: {
    name: string;
    in: 'path' | 'query' | 'header';
    required?: boolean;
    description?: string;
    schema: Schema;
  }[];
  requestBody?: { content: Record<string, Media> };
  responses: Record<string, { description: string; content?: Record<string, Media> }>;
  'x-websocket-events'?: Message[];
}
interface OpenApi {
  tags: { name: string; description?: string }[];
  paths: Record<string, Record<string, Operation>>;
  components: { schemas: Schemas };
}

const KINDS: readonly [type: string, kind: 'json' | 'form' | 'file'][] = [
  ['application/json', 'json'],
  ['application/x-www-form-urlencoded', 'form'],
  ['multipart/form-data', 'file'],
];
const idOf = (tag: string) => tag.toLowerCase().replaceAll(' ', '-');

/** A form is sent field by field. When either of two sets will do, both are offered. */
function fieldsOf(schema: Schema | undefined): Part[] {
  const sets = schema?.anyOf ?? (schema ? [schema] : []);
  const parts = new Map<string, Part>();
  for (const set of sets) {
    for (const [name, one] of Object.entries(set.properties ?? {})) {
      const must = sets.length === 1 && Boolean(set.required?.includes(name));
      parts.set(name, { name, where: 'body', about: one.description ?? '', must, schema: one });
    }
  }
  return [...parts.values()];
}

export function docsOf(api: OpenApi): Docs {
  const calls = Object.entries(api.paths).flatMap(([path, methods]) =>
    Object.entries(methods).map(([method, op]): Call => {
      const [type, kind] = KINDS.find(([t]) => op.requestBody?.content[t]) ?? [];
      const media = type ? op.requestBody?.content[type] : undefined;
      return {
        id: op.operationId,
        method: method.toUpperCase(),
        path,
        section: idOf(op.tags[0]),
        summary: op.summary,
        about: op.description ?? '',
        parts: [
          ...(op.parameters ?? []).map((p) => ({
            name: p.name,
            where: p.in,
            about: p.description ?? '',
            must: Boolean(p.required),
            schema: p.schema,
          })),
          ...(kind && kind !== 'json' ? fieldsOf(media?.schema) : []),
        ],
        body: kind && { kind, example: media?.example, schema: media?.schema },
        answers: Object.entries(op.responses).map(([code, r]) => {
          const [said] = Object.values(r.content ?? {});
          return { code, about: r.description, schema: said?.schema, example: said?.example };
        }),
        messages: op['x-websocket-events'] ?? [],
      };
    }),
  );
  return {
    sections: api.tags.map(({ name, description = '' }) => ({
      id: idOf(name),
      name,
      about: description,
    })),
    calls,
    schemas: api.components.schemas,
  };
}

export const SPEC = '/panel/api/openapi.json';
export const useDocs = () =>
  useQuery({
    queryKey: ['docs'],
    queryFn: async () => docsOf((await httpRequest('GET', SPEC)).data as OpenApi),
    staleTime: Infinity,
  });

/* ── What a value may be, written the way TypeScript would ── */
const union = (all: readonly string[]) => [...new Set(all)].join(' | ');

export function typeText(schema: Schema | undefined, all: Schemas, pad = '', seen = ''): string {
  if (!schema) return 'any';
  const orNull = (text: string) => (schema.nullable ? union([text, 'null']) : text);
  if (schema.$ref) {
    const name = schema.$ref.split('/').at(-1) ?? '';
    // Some things contain themselves; the name says enough the second time.
    const again = seen.split(' ').includes(name);
    return orNull(again || !all[name] ? name : typeText(all[name], all, pad, `${seen} ${name}`));
  }
  if (schema.enum) return orNull(union(schema.enum.map((v) => JSON.stringify(v))));
  const some = schema.oneOf ?? schema.anyOf;
  if (some && !schema.properties) {
    return orNull(union(some.map((one) => typeText(one, all, pad, seen))));
  }
  if (schema.allOf) {
    return orNull(schema.allOf.map((one) => typeText(one, all, pad, seen)).join(' & '));
  }
  if (schema.type === 'array') {
    const of = typeText(schema.items, all, pad, seen);
    return orNull(/^[\w.]+$|^\{[^]*\}$/.test(of) && !of.includes('} | ') ? `${of}[]` : `(${of})[]`);
  }
  const inner = `${pad}  `;
  if (schema.properties) {
    const lines = Object.entries(schema.properties).map(([key, one]) => {
      const may = schema.required && !schema.required.includes(key) ? '?' : '';
      const about = one.description ? `  // ${one.description.replaceAll(/\s+/g, ' ')}` : '';
      return `${inner}${key}${may}: ${typeText(one, all, inner, seen)}${about}`;
    });
    return orNull(`{\n${lines.join('\n')}\n${pad}}`);
  }
  if (typeof schema.additionalProperties === 'object') {
    return orNull(`{ [key: string]: ${typeText(schema.additionalProperties, all, inner, seen)} }`);
  }
  return orNull(schema.type ?? 'any');
}

/* ── Trying it ────────────────────────────────────── */
export interface Tried {
  /** By name; what was left empty is not sent. */
  values: Record<string, unknown>;
  body: string;
  /** Empty: whoever is signed in here. */
  token: string;
}
export interface Reply {
  status: number;
  ms: number;
  /** Set for text; a file is only offered to be saved. */
  text?: string;
  file?: Blob;
  name?: string;
  size: number;
}

const filled = (value: unknown) => value !== undefined && value !== null && value !== '';
const isList = (part: Part) => part.schema.type === 'array';
const listOf = (value: unknown) =>
  String(value)
    .split(/[,，\n]/)
    .map((one) => one.trim())
    .filter(Boolean);
const sent = (call: Call, tried: Tried, where: Part['where']) =>
  call.parts
    .filter((p) => p.where === where && filled(tried.values[p.name]))
    .flatMap((p): [name: string, value: string][] =>
      isList(p)
        ? listOf(tried.values[p.name]).map((one) => [p.name, one])
        : [[p.name, String(tried.values[p.name])]],
    );

/** What still has to be filled in, by name. */
export const missing = (call: Call, values: Tried['values']) =>
  call.parts.filter((p) => p.must && !filled(values[p.name])).map((p) => p.name);

export function pathOf(call: Call, tried: Tried): string {
  const path = call.path.replaceAll(/\{(\w+)\}/g, (hole, name: string) => {
    const value = tried.values[name];
    return filled(value) ? encodeURIComponent(String(value)) : hole;
  });
  const query = new URLSearchParams(sent(call, tried, 'query')).toString();
  return query ? `${path}?${query}` : path;
}

const quoted = (text: string) => `'${text.replaceAll("'", `'\\''`)}'`;
/** The same request for a terminal. The token is left for its owner to put in. */
export function curlOf(call: Call, tried: Tried, origin: string): string {
  const open = !call.path.startsWith('/panel/');
  return [
    `curl${call.method === 'GET' ? '' : ` -X ${call.method}`} ${quoted(origin + pathOf(call, tried))}`,
    !open && `-H "Authorization: Bearer $TOKEN"`,
    ...sent(call, tried, 'header').map(([name, value]) => `-H ${quoted(`${name}: ${value}`)}`),
    call.body?.kind === 'json' && `-H 'Content-Type: application/json'`,
    call.body?.kind === 'json' && tried.body.trim() && `-d ${quoted(tried.body.trim())}`,
    ...sent(call, tried, 'body').map(([name, value]) =>
      call.body?.kind === 'file'
        ? `-F ${quoted(`${name}=${value}`)}`
        : `--data-urlencode ${quoted(`${name}=${value}`)}`,
    ),
  ]
    .filter(Boolean)
    .join(' \\\n  ');
}

const pretty = (data: unknown) => (typeof data === 'string' ? data : JSON.stringify(data, null, 2));
const nameIn = (header: string | null) => /filename="?([^";]+)"?/.exec(header ?? '')?.[1];

async function read(res: Response, ms: number): Promise<Reply> {
  const type = res.headers.get('Content-Type') ?? '';
  const blob = await res.blob();
  const base = { status: res.status, ms, size: blob.size };
  if (blob.size && !/json|text|xml/.test(type)) {
    return { ...base, file: blob, name: nameIn(res.headers.get('Content-Disposition')) };
  }
  const text = await blob.text();
  try {
    return { ...base, text: pretty(JSON.parse(text)) };
  } catch {
    return { ...base, text };
  }
}

/** Sends it for real, as the token given or else as whoever is signed in. */
export async function tryOut(call: Call, tried: Tried): Promise<Reply> {
  const path = pathOf(call, tried);
  const headers: Record<string, string> = Object.fromEntries(sent(call, tried, 'header'));
  const form = new URLSearchParams(sent(call, tried, 'body'));
  const json = call.body?.kind === 'json' && tried.body.trim() ? tried.body : undefined;
  if (json) headers['Content-Type'] = 'application/json';
  const began = performance.now();
  const took = () => Math.round(performance.now() - began);
  const token = tried.token.trim().replace(/^bearer\s+/i, '');
  if (token || call.method === 'GET' || call.method === 'HEAD') {
    const res = await fetch(withBasePath(path), {
      method: call.method,
      credentials: token ? 'omit' : 'same-origin',
      headers: { ...headers, ...(token && { Authorization: `Bearer ${token}` }) },
      body: json ?? (call.body?.kind === 'form' ? form : undefined),
    });
    return read(res, took());
  }
  const fields = Object.fromEntries([...form.keys()].map((key) => [key, form.getAll(key)]));
  const answer = await httpRequest(call.method, path, json ? JSON.parse(json) : fields, {
    headers,
  }).catch((error: unknown) => {
    if (error instanceof HttpError) return error.response;
    throw error;
  });
  const text = answer.data === undefined ? '' : pretty(answer.data);
  return { status: answer.status, ms: took(), text, size: new Blob([text]).size };
}
