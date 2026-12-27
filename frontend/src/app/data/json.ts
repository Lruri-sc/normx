import { L, NB } from '../ui/lang';

const CLOSER: Record<string, string> = { '{': '}', '[': ']' };
const WORD = /^(true|false|null|-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?)$/;
const PIECE = /^"[^"\n]{0,24}|^[{[]|^[^\s,:{}[\]"，：；｛｝［］【】“”‘’]+/;
const ESCAPE = /^\\(["\\/bfnrt]|u[\da-fA-F]{4})/;
type Slip = [at: number, said: string];

const hidden = () => L('包含不可见字符', 'Contains an invisible character');
const quotes = () => L('引号必须使用英文双引号', 'Use straight double quotes');
const endsLine = (s: string, at: number) => !/\S/.test(s.slice(at).split('\n')[0]);

/** Where the string that opens here ends, or what is wrong inside it. */
function stringFrom(s: string, from: number): number | Slip {
  for (let i = from + 1; ;) {
    const c = s[i];
    if (c === undefined || c === '\n') {
      return [from, L('引号未闭合', 'A quote isn’t closed')];
    }
    if (c === '"') return i + 1;
    if (c < ' ') return [i, hidden()];
    if (c === '\\' && !/^(\n|$)/.test(s.slice(i + 1, i + 2))) {
      const escape = ESCAPE.exec(s.slice(i, i + 6));
      const two = s.slice(i, i + 2);
      if (!escape) return [i, L(`“${two}”应写为“\\${two}”`, `“${two}” should be “\\${two}”`)];
      i += escape[0].length;
    } else i += 1;
  }
}

/** The first slip, told by what could have come next. */
function slipIn(s: string): Slip | undefined {
  const open: string[] = [];
  let want: 'first' | 'key' | 'colon' | 'value' | 'next' = 'value';
  let i = 0;
  let last = 0;
  let comma = -1;
  let key = '';
  const spare = (at: number, before: string): Slip => [
    at,
    endsLine(s, at + 1)
      ? L('末尾有多余的逗号', 'Extra comma at the end')
      : L(`“${before}”前有多余的逗号`, `Extra comma before “${before}”`),
  ];
  const noValue = (): Slip => [last - 1, L(`“${key}”缺少值`, `“${key}” has no value`)];
  for (;;) {
    while (' \t\n\r'.includes(s[i] ?? 'x')) i += 1;
    const c = s[i];
    const within = open.at(-1);
    const closer = CLOSER[within ?? ''];
    const naming: boolean = within === '{' && (want === 'first' || want === 'key');
    if (c === undefined) {
      if (want === 'next' && !within) return undefined;
      if (within === '{' && want === 'value') return noValue();
      const rest = open.map((o) => CLOSER[o]).reverse();
      if (want !== 'colon') {
        return [-1, L(`末尾缺少“${rest.join('')}”`, `“${rest.join('')}” is missing at the end`)];
      }
    }
    if (want === 'colon') {
      if (c !== ':' && c !== '：') {
        return [last - 1, L(`“${key}”后缺少冒号`, `A colon is missing after “${key}”`)];
      }
      if (c === ':') {
        want = 'value';
        i += 1;
        continue;
      }
    }
    if ("'“”‘’".includes(c)) return [i, quotes()];
    if ('，：；｛｝［］【】'.includes(c)) {
      return [
        i,
        L(
          `“${c}”是中文标点，请使用英文标点`,
          `“${c}” is a full-width character. Use the half-width one.`,
        ),
      ];
    }
    if (/\s/.test(c)) return [i, hidden()];
    if (c === '#' || /^\/[/*]/.test(s.slice(i, i + 2))) {
      return [i, L('JSON 不支持注释', 'JSON doesn’t support comments')];
    }
    if (c === closer) {
      if (want === 'key' || (want === 'value' && within === '[')) return spare(comma, c);
      if (want === 'value') return noValue();
      open.pop();
      i += 1;
      last = i;
      want = 'next';
      continue;
    }
    if (closer && '}]'.includes(c)) {
      return [i, L(`“${c}”不匹配，应为“${closer}”`, `“${c}” doesn’t match. Expected “${closer}”.`)];
    }
    if (want === 'next' && within && c === ',') {
      comma = i;
      want = within === '{' ? 'key' : 'value';
      i += 1;
      continue;
    }
    if (c === ',' && within === '{' && want === 'value') return noValue();
    if ('}],:'.includes(c) || (want === 'next' && !within)) {
      return [i, L(`多余的“${c}”`, `Extra “${c}”`)];
    }
    const word = (PIECE.exec(s.slice(i)) ?? [c])[0].replace(/^"/, '');
    if (want === 'next') {
      return [
        last - 1,
        endsLine(s, last)
          ? L('末尾缺少逗号', 'Missing comma at the end')
          : L(`“${word}”前缺少逗号`, `Missing comma before “${word}”`),
      ];
    }
    if (c === '"') {
      const end = stringFrom(s, i);
      if (typeof end !== 'number') return end;
      if (naming) key = word;
      i = end;
      last = end;
      want = naming ? 'colon' : 'next';
      continue;
    }
    if (naming && c in CLOSER) {
      return [i, L(`“${c}”前缺少键名`, `Missing key before “${c}”`)];
    }
    if (c in CLOSER) {
      open.push(c);
      i += 1;
      want = 'first';
      continue;
    }
    if (naming || !WORD.test(word)) {
      if (!naming && WORD.test(word.toLowerCase())) {
        return [i, L(`${word} 必须小写`, `${word} must be lowercase`)];
      }
      if (!naming && /^[-+.\d]+$/.test(word)) {
        return [i, L(`${word} 不是有效的数字`, `${word} isn’t a valid number`)];
      }
      return [
        i,
        naming
          ? L(`${word} 必须加双引号`, `${word} must be in double quotes`)
          : L(
              `无法识别 ${word}，文本必须加双引号`,
              `Unrecognized: ${word}. Text must be in double quotes.`,
            ),
      ];
    }
    i += word.length;
    last = i;
    want = 'next';
  }
}

export interface Trouble {
  said: string;
  /** The line it is on. */
  from: number;
  to: number;
}
/** What keeps a text from being JSON, and on which line. Browsers mostly leave the place out. */
export function troubleIn(text: string, object = false): Trouble | undefined {
  if (!text.trim()) return { said: L('内容为空', 'Empty'), from: 0, to: 0 };
  try {
    const value: unknown = JSON.parse(text);
    if (!object || (typeof value === 'object' && value !== null && !Array.isArray(value))) {
      return undefined;
    }
    const said = L('最外层必须是一对花括号', 'The outermost level must be a pair of braces');
    return { said, from: 0, to: 1 };
  } catch {
    const [at, said] = slipIn(text) ?? [-1, L('JSON 不完整', 'Incomplete JSON')];
    if (at < 0) return { said, from: text.length, to: text.length };
    const before = text.slice(0, at).split('\n');
    const from = at - before[before.length - 1].length;
    const where = L(`第 ${before.length}${NB}行：`, `Line ${before.length}: `);
    return {
      said: text.trim().includes('\n') ? where + said : said,
      from,
      to: from + text.slice(from).split('\n')[0].length,
    };
  }
}
export const jsonTrouble = (text: string, object = false) => troubleIn(text, object)?.said ?? '';
