import { describe, expect, it } from 'vitest';

import { plain } from '@/app/reason';

// These arrive from the server word for word; what is not recognised is shown as it came.
describe('what the server says, in words', () => {
  it.each([
    ['smtpErrorAuth', '用户名或密码'],
    ['telegram bot is not running (check token and chat ID)', '机器人未运行'],
    ['discord forbidden (403): bot lacks permissions for channel', '没有在该频道发言的权限'],
    [
      'telegram API test failed: API unreachable: telego: getMe: api: 401 "Unauthorized"',
      '令牌无效',
    ],
    [
      'telegram API test failed: API unreachable: telego: getMe: internal execution: dial tcp: i/o timeout',
      '无法连接 Telegram，连接超时',
    ],
    ['telegram API test failed: something new', '无法连接 Telegram'],
  ])('%s', (said, words) => {
    expect(plain(said)).toContain(words);
  });

  it('names the exit Xray refused, and why', () => {
    const said =
      'xray template config invalid: xray core rejects outbound "tokyo": infra/conf: failed to build > invalid port';
    expect(plain(said)).toBe('Xray 拒绝了出站“tokyo”：invalid port');
  });

  it('tells a wrong token from a wrong path on another server', () => {
    expect(plain('HTTP 401 from remote panel')).toContain('令牌');
    expect(plain('HTTP 404 from remote panel')).toContain('路径');
  });

  it.each([
    'Get "https://o.test:2053/panel/api/server/status": EOF',
    'read tcp 127.0.0.1:60837->127.0.0.1:62812: read: connection reset by peer',
  ])('says a connection was cut: %s', (said) => {
    expect(plain(said)).toBe('对方断开了连接');
  });

  it('leaves alone what it does not know', () => {
    expect(plain('port 443 is taken by CDN')).toBe('port 443 is taken by CDN');
  });
});
