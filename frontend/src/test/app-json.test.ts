import { describe, expect, it } from 'vitest';

import { jsonTrouble } from '@/app/data/json';

const said = (text: string) => jsonTrouble(text).replaceAll('\u00a0', ' ');

describe('what keeps a text from being JSON', () => {
  it.each([
    ['{\n  "a": 1,\n}', '第 2 行：末尾有多余的逗号'],
    ['{"a": [1, 2,], "b": 3}', '“]”前有多余的逗号'],
    ['{\n  "a": 1\n  "b": 2\n}', '第 2 行：末尾缺少逗号'],
    ['{"a": 1 "b": 2}', '“b”前缺少逗号'],
    ['{\n  "a": "x,\n  "b": 2\n}', '第 2 行：引号未闭合'],
    ['{\n  "a": [1, {"b": 2', '末尾缺少“}]}”'],
    ['{\n  "a": 1\n}\n}', '第 4 行：多余的“}”'],
    ['{\n  "a": [1, 2}\n}', '第 2 行：“}”不匹配，应为“]”'],
    ['{\n  "a": 1，\n  "b": 2\n}', '第 2 行：“，”是中文标点，请使用英文标点'],
    ['{\n  “a”: 1\n}', '第 2 行：引号必须使用英文双引号'],
    ['{\n  // 说明\n  "a": 1\n}', '第 2 行：JSON 不支持注释'],
    ['{\n  "a": yes\n}', '第 2 行：无法识别 yes，文本必须加双引号'],
    ['{\n  a: 1\n}', '第 2 行：a 必须加双引号'],
    ["{\n  'a': 1\n}", '第 2 行：引号必须使用英文双引号'],
    ['{\n  "a": True\n}', '第 2 行：True 必须小写'],
    ['{\n  "a" 1\n}', '第 2 行：“a”后缺少冒号'],
    ['{\n  "a":\n}', '第 2 行：“a”缺少值'],
    ['{\n  "a": ["regexp:\\.cn$"]\n}', '第 2 行：“\\.”应写为“\\\\.”'],
    ['', '内容为空'],
  ])('says where and why: %j', (text, reason) => {
    expect(said(text)).toBe(reason);
  });

  it('wants an object where only an object will do', () => {
    expect(jsonTrouble('[1]')).toBe('');
    expect(jsonTrouble('[1]', true)).toBe('最外层必须是一对花括号');
    expect(jsonTrouble('{}', true)).toBe('');
  });

  it('has an answer for every way one keystroke can break a file, and none for a sound one', () => {
    const sound = JSON.stringify(
      { a: [1, -2.5e3, true, null, 'x\\"y\n'], b: { c: [], d: {} }, 'e:,': 'f' },
      null,
      2,
    );
    const puzzled: string[] = [];
    for (let i = 0; i <= sound.length; i += 1) {
      const cut = sound.slice(0, i) + sound.slice(i + 1);
      const typed = [...',:"\'{}[]\\1x '].map((key) => sound.slice(0, i) + key + sound.slice(i));
      for (const text of [cut, ...typed]) {
        let fine = true;
        try {
          JSON.parse(text);
        } catch {
          fine = false;
        }
        const reason = said(text);
        if (fine ? reason : !reason || /JSON 不完整/.test(reason)) puzzled.push(text);
      }
    }
    expect(puzzled).toEqual([]);
  });
});
