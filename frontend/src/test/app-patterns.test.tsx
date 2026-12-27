import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { patternsIn, patternTroubles } from '@/app/data/patterns';

/** A panel that reads patterns the way Go does, as far as these need it. */
const asked: string[] = [];
const server = setupServer(
  http.get('*/csrf-token', () => HttpResponse.json({ success: true, msg: '', obj: 't' })),
  http.post('*/panel/api/setting/validateRegex', async ({ request }) => {
    const regex = new URLSearchParams(await request.text()).get('regex') ?? '';
    asked.push(regex);
    if (regex === 'offline') return new HttpResponse('', { status: 502 });
    const slip = { '*.a.com': 'missing argument to repetition operator: `*`' }[regex];
    const reason = `Regular expression is invalid: error parsing regexp: ${slip}\n`;
    return HttpResponse.json({ success: !slip, msg: '', obj: null, ...(slip && { reason }) });
  }),
);
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterAll(() => server.close());
afterEach(() => void asked.splice(0));

const xray = (rules: object[], dns = {}) => patternsIn({ routing: { rules }, dns } as never);
const rule = (more: object) => ({ type: 'field', outboundTag: 'direct', ...more });

describe('patterns only the server can read', () => {
  it('are asked about where they are written, and named when they are wrong', async () => {
    const next = xray(
      [
        rule({ domain: ['regexp:^a$', 'domain:b.com', 'regexp:*.a.com'] }),
        rule({ attrs: { ':path': '*.a.com' } }),
      ],
      {
        servers: ['1.1.1.1', { address: '8.8.8.8', domains: ['regexp:*.a.com'] }],
        hosts: { 'regexp:*.a.com': '10.0.0.1' },
      },
    );
    const said = '“*.a.com”不是有效的正则表达式：* 前缺少内容，如 .*';
    expect(await patternTroubles(next)).toEqual({
      'xray.dns.hosts': said,
      'xray.dns.servers.1.domains': said,
      'xray.routing.rules.0.domain': said,
      'xray.routing.rules.1.attrs': said,
    });
    expect(asked).not.toContain('b.com');
  });

  it('are left alone where they already were, or where the core never sees them', async () => {
    const old = rule({ domain: ['regexp:*.a.com'] });
    const off = rule({ enabled: false, attrs: { host: '*.off.com' } });
    const next = xray([rule({ domain: ['regexp:^new$'] }), old, off]);
    expect(await patternTroubles(next, xray([old]))).toEqual({});
    expect(asked).toEqual(['^new$']);
  });

  it('are not called wrong when nobody could be asked', async () => {
    const next = xray([rule({ domain: ['regexp:offline'] })]);
    await expect(patternTroubles(next)).rejects.toThrow('面板无响应');
  });
});
