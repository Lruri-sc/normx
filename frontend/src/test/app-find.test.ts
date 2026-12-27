import { globSync, readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { find } from '@/app/pages/search/find';
import type { Found } from '@/app/pages/search/find';

const pool: Found[] = [
  { title: '添加用户', where: '动作', also: 'client 客户端 新建', to: '/users/new' },
  { title: 'CDN', where: '入口', also: '24431 inbound 入站', to: '/network/entries/2' },
  {
    title: '端口',
    where: '设置 · 访问',
    id: 'webPort',
    was: ['面板监听端口'],
    to: '/a?at=webPort',
  },
  { title: '标题', where: '设置 · 订阅', id: 'subTitle', to: '/b?at=subTitle' },
  { title: '时区', where: '设置 · 访问', id: 'timeLocation', to: '/a?at=timeLocation' },
  { title: 'Telegram', where: '设置 · 通知', to: '/tg' },
  { title: '服务器', where: '设置 · 通知 · Telegram', to: '/tg?at=server' },
  { title: '点一个入口', where: '旧名：入站', was: ['入站', 'Inbound'], old: true, to: '/network' },
  { title: '点一个入口', where: '旧名：入站标签', was: ['入站标签'], old: true, to: '/network' },
  { title: '网络', where: '页面', was: ['入站', '出站'], to: '/network' },
];
const titles = (query: string) => find(pool, query).map((f) => f.title);

describe('find', () => {
  it('puts the thing itself before a section or a setting that mentions it', () => {
    expect(titles('telegram')).toEqual(['Telegram', '服务器']);
  });
  it('finds a setting by its key only once enough of it is typed', () => {
    expect(titles('subt')).toEqual(['标题']);
    expect(titles('ti')).toEqual([]);
  });
  it('finds what a setting used to be called', () => {
    expect(titles('面板监听端口')).toEqual(['端口']);
  });
  it('goes from the page that took a name over, to what is of that kind, to where else it was', () => {
    expect(find(pool, '入站').map((f) => f.where)).toEqual(['页面', '入口', '旧名：入站']);
  });
  it('lists a thing once, unless only its old name was typed', () => {
    const version: Found[] = [
      { title: '概览 · 版本', where: '旧名', was: ['切换版本'], old: true, to: '/?at=version' },
      { title: '换版本', where: '动作', to: '/?at=version' },
    ];
    expect(find(version, '版本').map((f) => f.where)).toEqual(['动作']);
    expect(find(version, '切换版本').map((f) => f.where)).toEqual(['旧名']);
  });
  it('falls back to the letters in order, for Chinese only', () => {
    expect(titles('加用户')).toEqual(['添加用户']);
    expect(titles('添户')).toEqual(['添加用户']);
    expect(titles('tgm')).toEqual([]);
  });
  it('reads words in any order', () => {
    expect(titles('通知 telegram')).toEqual(['Telegram', '服务器']);
  });
});

// Renaming a set of choices would leave the links that open it pointing at nothing.
describe('a link that opens choices', () => {
  const read = (path: string) => readFileSync(path, 'utf8');
  const linked = ['src/app/pages/search/pool.ts', 'src/app/data/was.json'].flatMap((path) =>
    [...read(path).matchAll(/\?at=([\w-]+)/g)].map(([, name]) => name),
  );
  const pages = globSync('src/app/pages/**/*.tsx').map(read).join('\n');
  it.each([...new Set(linked)])('finds them: %s', (name) => {
    const opens = [`of="${name}"`, `useSpot('${name}')`];
    expect(opens.some((code) => pages.includes(code))).toBe(true);
  });
});
