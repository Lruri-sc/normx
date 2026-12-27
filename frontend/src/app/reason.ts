import { UNREACHED } from '@/api/http-init';

import { SAID } from './said';
import { L, T } from './ui/lang';
import type { Pair } from './ui/lang';

/** Why something could not be reached, in words where the reason has any. */
export function network(error: string): string {
  if (/timeout|timed out|deadline/i.test(error)) return L('连接超时', 'connection timed out');
  if (/connection refused/i.test(error)) return L('连接被拒绝', 'connection refused');
  if (/no such host|server misbehaving/i.test(error)) {
    return L('域名解析失败', 'the domain couldn’t be resolved');
  }
  if (/unreachable|no route/i.test(error)) return L('网络不可达', 'network unreachable');
  if (/\bEOF\b|reset by peer|broken pipe/.test(error)) {
    return L('对方断开了连接', 'the other side closed the connection');
  }
  return '';
}

const unreached = () =>
  L('面板无响应，请确认面板正在运行', 'the panel isn’t responding. Make sure it’s running.');
/** What a proxy in front of the panel says in its place, and the panel to a page kept too long. */
function inFront(error: string): string {
  const code = /^Request failed with status (\d{3})$/.exec(error)?.[1];
  if (!code) return '';
  if (['502', '503', '504'].includes(code)) return unreached();
  if (code === '413') {
    return L('文件过大，超出反向代理的限制', 'the file is too large for the reverse proxy');
  }
  if (code === '403') {
    return L('页面已过期，请刷新后重试', 'this page has expired. Reload it and try again.');
  }
  return L(`面板返回 HTTP ${code}`, `the panel returned HTTP ${code}`);
}

/** What another server said, or what its certificate said about it. */
function farAway(error: string): string {
  const code = /HTTP (\d{3}) from remote panel/.exec(error)?.[1];
  if (code === '401') return L('令牌无效或已吊销', 'the token is invalid or revoked');
  if (code === '403') return L('令牌权限不足', 'the token doesn’t have permission');
  if (code === '404') {
    return L('该地址上没有面板，请检查路径', 'no panel at this address. Check the path.');
  }
  if (code) return L(`对方返回 HTTP ${code}`, `the server returned HTTP ${code}`);
  if (/remote panel reported no status yet/.test(error)) {
    return L(
      '服务器尚未就绪，可能正在启动',
      'the server isn’t ready yet and may still be starting',
    );
  }
  if (/HTTP response to HTTPS client|the server speaks HTTP, not HTTPS/.test(error)) {
    return L('对方使用 HTTP，不是 HTTPS', 'the server uses HTTP, not HTTPS');
  }
  if (/does not match pinned SHA-256/.test(error)) {
    return L('证书与已信任的指纹不一致', 'the certificate doesn’t match the trusted fingerprint');
  }
  if (/x509: certificate has expired/.test(error)) {
    return L('证书已过期', 'the certificate has expired');
  }
  if (/x509: (certificate is valid for|cannot validate certificate for)/.test(error)) {
    return L('证书与地址不匹配', 'the certificate doesn’t match the address');
  }
  if (/x509: /.test(error)) return L('证书不受信任', 'the certificate isn’t trusted');
  if (/tls: certificate required|tls: bad certificate|tls: unknown certificate/.test(error)) {
    return L('对方不信任本面板的证书', 'the server doesn’t trust this panel’s certificate');
  }
  if (/blocked private\/internal address/.test(error)) {
    return L(
      '该地址为内网地址，请先允许内网地址',
      'this is a private address. Allow private addresses first.',
    );
  }
  return '';
}

const NO_BOT: Pair = ['机器人未运行，请检查令牌', 'the bot isn’t running. Check the token.'];
/** What trying out a channel runs into: the server answers with a code or a fixed line. */
const TRIED: Record<string, Pair> = {
  smtpHostNotConfigured: ['未设置邮件服务器', 'no mail server is set'],
  smtpFromNotConfigured: ['未设置发件人', 'no sender is set'],
  smtpNoRecipients: ['未设置收件人', 'no recipient is set'],
  smtpErrorAuth: ['邮件服务器的用户名或密码错误', 'wrong username or password for the mail server'],
  smtpErrorStarttls: [
    '邮件服务器要求使用 STARTTLS 加密',
    'the mail server requires STARTTLS encryption',
  ],
  smtpErrorTls: ['邮件服务器要求使用 TLS 加密', 'the mail server requires TLS encryption'],
  smtpErrorRefused: [
    '无法连接邮件服务器，请检查地址和端口',
    'can’t connect to the mail server. Check the address and port.',
  ],
  smtpErrorTimeout: ['邮件服务器无响应', 'the mail server isn’t responding'],
  smtpErrorRelay: ['邮件服务器拒绝了该发件人', 'the mail server rejected this sender'],
  smtpErrorEof: ['邮件服务器断开了连接', 'the mail server closed the connection'],
  smtpErrorUnknown: [
    '邮件发送失败，详情见面板日志',
    'the email couldn’t be sent. See the panel log.',
  ],
  'telegram bot is not running (check token and chat ID)': NO_BOT,
  'bot not started': NO_BOT,
  'discord bot token is not configured': ['未设置机器人令牌', 'no bot token is set'],
  'discord channel id is not configured': ['未设置频道 ID', 'no channel ID is set'],
  'discord unauthorized (401): invalid bot token': [
    'Discord 令牌无效',
    'the Discord token is invalid',
  ],
  'discord forbidden (403): bot lacks permissions for channel': [
    '机器人没有在该频道发言的权限',
    'the bot doesn’t have permission to post in this channel',
  ],
  'discord not found (404): channel not found': [
    '频道不存在，请检查频道 ID',
    'channel not found. Check the channel ID.',
  ],
  'wechat notification configuration is invalid': ['部分设置无效', 'some settings are invalid'],
  'wechat notification delivery failed': ['微信发送失败', 'WeChat didn’t accept the message'],
};
function tried(error: string): string {
  if (Object.hasOwn(TRIED, error)) return T(TRIED[error]);
  if (!/^telegram API test failed: /.test(error)) return '';
  if (/unauthorized|not found/i.test(error)) {
    return L('Telegram 令牌无效', 'the Telegram token is invalid');
  }
  const cause = network(error);
  return L(
    `无法连接 Telegram${cause && `，${cause}`}`,
    `can’t connect to Telegram${cause && `: ${cause}`}`,
  );
}

function said(error: string): string {
  const cause = network(error);
  for (const [pattern, words] of SAID) {
    const found = pattern.exec(error);
    if (found) return words(found.slice(1), cause && L(`，${cause}`, `: ${cause}`));
  }
  return '';
}

/** The panel's reasons are written for its log. The ones people meet are said in words. */
export function plain(message: string): string {
  const text = message.trim();
  if (text === UNREACHED) return unreached();
  return tried(text) || said(text) || inFront(text) || farAway(text) || network(text) || text;
}
