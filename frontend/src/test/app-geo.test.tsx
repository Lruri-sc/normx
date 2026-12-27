import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { absentFiles } from '@/app/data/geo';

const server = setupServer(
  http.get('*/csrf-token', () => HttpResponse.json({ success: true, msg: '', obj: 't' })),
  http.get('*/xray/geodata/files', () =>
    HttpResponse.json({ success: true, msg: '', obj: [{ name: 'geoip.dat' }] }),
  ),
);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());

const template = (cron: string, ...files: string[]) =>
  ({
    geodata: { cron, assets: files.map((file) => ({ file, url: `https://a.com/${file}` })) },
  }) as never;

// The core quits over such a file, so this has to be caught before anything is saved.
it('points at the file Xray is to keep up to date but would not find', async () => {
  const next = template('0 4 * * *', 'geoip.dat', 'mine.dat');
  const found = await absentFiles(next, template(''));
  expect(Object.keys(found)).toEqual(['xray.geodata.assets.1.file']);
  expect(found['xray.geodata.assets.1.file']).toContain('服务器上没有该文件');
});

it('has nothing to say while the core leaves the files alone, or they were there before', async () => {
  const same = template('0 4 * * *', 'mine.dat');
  expect(await absentFiles(template('', 'mine.dat'), template(''))).toEqual({});
  expect(await absentFiles(same, same)).toEqual({});
});
