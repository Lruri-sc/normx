import { Fragment } from 'react';

const MARKS = /`([^`]+)`|<code>(.*?)<\/code>|\*\*([^*]+)\*\*/g;

/** Code and emphasis inside one line of the API's own description. */
export function Inline({ text }: { text: string }) {
  const out = [];
  let at = 0;
  for (const m of text.matchAll(MARKS)) {
    out.push(text.slice(at, m.index));
    const code = m[1] ?? m[2];
    out.push(code === undefined ? <b key={m.index}>{m[3]}</b> : <code key={m.index}>{code}</code>);
    at = m.index + m[0].length;
  }
  out.push(text.slice(at));
  return out.map((piece, i) => <Fragment key={i}>{piece}</Fragment>);
}

/** The first sentence, and whatever follows it. */
export function split(text: string): [first: string, rest: string] {
  const [first] = text.split(/(?<=[.!?])\s+(?=[A-Z`])/, 1);
  return [first, text.slice(first.length).trim()];
}

/** An address breaks after a slash, never inside a word. */
export function Address({ path }: { path: string }) {
  return path.split(/(?<=\/)/).map((piece, i) => (
    <Fragment key={i}>
      {piece}
      <wbr />
    </Fragment>
  ));
}

const ITEM = /^(?:-|\d+\.)\s+/;
export function Prose({ text }: { text: string }) {
  return text
    .split(/\n{2,}/)
    .filter((block) => block.trim())
    .map((block) => {
      const lines = block.trim().split('\n');
      if (!lines.every((line) => ITEM.test(line))) {
        return (
          <p key={block}>
            <Inline text={block.trim()} />
          </p>
        );
      }
      return (
        <ul key={block}>
          {lines.map((line) => (
            <li key={line}>
              <Inline text={line.replace(ITEM, '')} />
            </li>
          ))}
        </ul>
      );
    });
}
