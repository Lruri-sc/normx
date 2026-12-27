import { useState } from 'react';
import { Button, Link } from 'react-aria-components';
import { Navigate, useParams } from 'react-router';

import { withBasePath } from '@/api/http-init';

import { why } from '../api';
import { curlOf, missing, SPEC, tryOut, typeText, useDocs } from '../data/docs';
import type { Call, Docs, Part, Reply } from '../data/docs';
import { jsonTrouble } from '../data/json';
import { copy, handOver } from '../ui/copy';
import { Form } from '../ui/form';
import type { Option, Row } from '../ui/form';
import { amount } from '../ui/format';
import { count, L, NB, same2, T } from '../ui/lang';
import type { Pair } from '../ui/lang';
import { Act, Acts, Btn, cls, Lede, Note, Void } from '../ui/parts';
import { useBlank } from '../ui/sheet';
import { Hero, nameUp, Wrap } from '../ui/shell';
import { store } from '../ui/store';
import { during, view } from '../ui/view';
import { Address, Inline, Prose, split } from './docs/prose';

nameUp('/api-docs', ['API 文档', 'API reference']);

/** The sections under the names this panel uses; a section without one keeps its own. */
const NAMES: Record<string, Pair> = {
  authentication: ['登录', 'Sign-in'],
  inbounds: ['入站', 'Inbounds'],
  server: ['本机', 'This server'],
  clients: ['用户', 'Users'],
  nodes: ['其他服务器', 'Other servers'],
  hosts: ['对外地址', 'Public addresses'],
  'reality-watch': ['REALITY 备用网站', 'REALITY spares'],
  backup: ['备份', 'Backup'],
  mcp: ['MCP', 'MCP'],
  settings: ['设置', 'Settings'],
  'api-tokens': ['令牌', 'Tokens'],
  'xray-settings': ['路由与出站', 'Routing and outbounds'],
  'subscription-balancers': ['订阅负载均衡', 'Subscription balancers'],
  'subscription-server': ['订阅', 'Subscription'],
  websocket: ['实时消息', 'Real-time messages'],
};
const nameOf = (s: { id: string; name: string }) => (NAMES[s.id] ? T(NAMES[s.id]) : s.name);

/** Kept from one call to the next: whoever tests a token tests several calls with it. */
const as = store({ token: '' });

const BOTH: readonly Option[] = [
  [true, ['true', 'true']],
  [false, ['false', 'false']],
];
const LEFT_OUT: Pair = ['省略', 'Omitted'];
function rowOf({ name, about, must, schema }: Part): Row {
  const note = about ? same2(about.replaceAll('`', '')) : null;
  const key = `values.${name}`;
  const options =
    schema.type === 'boolean'
      ? BOTH
      : schema.enum?.map((v): Option => [String(v), same2(String(v))]);
  if (options) {
    return [key, 'pick', same2(name), '', note, must ? options : [['', LEFT_OUT], ...options]];
  }
  const usual = schema.default;
  const empty: Pair = must
    ? ['必填', 'Required']
    : usual === undefined || usual === ''
      ? LEFT_OUT
      : [`默认 ${String(usual)}`, `${String(usual)} by default`];
  const hint: Pair = schema.type === 'array' ? ['多个用逗号分隔', 'Separate with commas'] : empty;
  return [key, 'text', same2(name), '', note, hint];
}

/** An answer longer than this is cut on screen; copying still takes all of it. */
const LONG = 60_000;
const says = (value: unknown) =>
  typeof value === 'string' ? value : JSON.stringify(value, null, 2);

function Box({ text }: { text: string }) {
  return (
    <>
      <pre className="code list">{text.slice(0, LONG) || L('（空）', '(empty)')}</pre>
      <Acts>
        <Act onPress={() => void copy(text)}>{L('复制', 'Copy')}</Act>
        {text.length > LONG && (
          <span className="dim">
            {L(
              '内容过长，仅显示开头，复制可获取全部内容',
              'Too long to show in full. Copy to get everything.',
            )}
          </span>
        )}
      </Acts>
    </>
  );
}

/** What came back just now. */
function Came({ reply }: { reply: Reply }) {
  const { status, ms, size, text, file, name } = reply;
  return (
    <div role="status">
      <p className={cls('sub', status >= 400 && 'bad')}>
        {[status, `${ms}${NB}ms`, amount(size)].join(' · ')}
      </p>
      {file ? (
        <Acts>
          <Act
            onPress={() => {
              const href = URL.createObjectURL(file);
              handOver(href, name ?? 'download');
              window.setTimeout(() => URL.revokeObjectURL(href), 1000);
            }}
          >
            {L('保存文件', 'Save file')}
          </Act>
        </Acts>
      ) : (
        <Box text={text ?? ''} />
      )}
    </div>
  );
}

/** What it answers with: an example, and what each field may be. */
function Returns({ call, docs }: { call: Call; docs: Docs }) {
  return call.answers.map((a) => {
    const example = a.example === undefined ? '' : says(a.example);
    return (
      <Shown
        key={a.code}
        title={`${a.code} · ${a.about}`}
        example={example}
        type={a.schema && typeText(a.schema, docs.schemas)}
      />
    );
  });
}
function Shown({ title, example, type }: { title: string; example: string; type?: string }) {
  const [types, setTypes] = useState(!example);
  if (!example && !type) return <p className="sub">{title}</p>;
  return (
    <div>
      <p className="sub">{title}</p>
      <pre className="code list">{types ? type : example}</pre>
      {example && type && (
        <Acts>
          <Act onPress={() => setTypes(!types)}>
            {types ? L('查看示例', 'Show example') : L('查看字段', 'Show fields')}
          </Act>
        </Acts>
      )}
    </div>
  );
}

function Inside({ call, docs }: { call: Call; docs: Docs }) {
  const token = as.use((now) => now.token);
  const { sheet, setProblems } = useBlank(
    {
      values: Object.fromEntries(
        call.parts.filter((p) => p.must && p.schema.enum).map((p) => [p.name, p.schema.enum?.[0]]),
      ) as Record<string, unknown>,
      body: call.body?.kind === 'json' ? says(call.body.example ?? {}) : '',
    },
    `call-${call.id}`,
  );
  const [reply, setReply] = useState<Reply>();
  const [failed, setFailed] = useState('');
  const busy = view.use((now) => now.busy === call.id);
  const { values, body } = sheet.now;
  const tried = { values, body, token };
  const elsewhere = call.section === 'subscription-server';
  const live = call.messages.length > 0;
  const upload = call.body?.kind === 'file';
  const canTry = !elsewhere && !live && !upload;
  const json = call.body?.kind === 'json';

  const send = async () => {
    const bad: Record<string, string> = Object.fromEntries(
      missing(call, values).map((name) => [`values.${name}`, L('必填项', 'Required')]),
    );
    const broken = json && body.trim() && jsonTrouble(body);
    if (broken) bad.body = broken;
    setProblems(bad);
    if (Object.keys(bad).length) return;
    setFailed('');
    await during(call.id, async () => {
      try {
        setReply(await tryOut(call, tried));
      } catch (error) {
        setReply(undefined);
        setFailed(why(error));
      }
    });
  };
  const curl = () =>
    void copy(
      curlOf(call, tried, window.location.origin + withBasePath('')),
      L('已复制，请将 $TOKEN 替换为实际令牌', 'Copied. Replace $TOKEN with your token.'),
    );
  const rows: Row[] = [
    ...call.parts.map(rowOf),
    ...(json ? [['body', 'long', ['请求体', 'Body'], ''] as Row] : []),
  ];
  return (
    <div className="inside-call">
      <Prose text={[split(call.summary)[1], call.about].filter(Boolean).join('\n\n')} />
      <Form sheet={sheet} rows={rows} />
      {canTry && <As />}
      {elsewhere && (
        <Note>
          {L(
            '该接口由订阅端口提供，无法在此测试',
            'This endpoint is served on the subscription port and can’t be tested here',
          )}
        </Note>
      )}
      <Acts>
        {canTry && (
          <Btn main off={busy} onPress={() => void send()}>
            {busy ? L('等待响应…', 'Waiting…') : L('测试', 'Try it')}
          </Btn>
        )}
        {upload && <Act to="/settings/backup/restore">{L('前往恢复备份', 'Go to restore')}</Act>}
        {!live && <Act onPress={curl}>{L('复制为 curl', 'Copy as curl')}</Act>}
        {canTry && call.method !== 'GET' && (
          <span className="dim">{L('将实际执行', 'This is executed for real')}</span>
        )}
      </Acts>
      {failed && <Note bad>{failed}</Note>}
      {reply && <Came key={reply.ms} reply={reply} />}
      <Returns call={call} docs={docs} />
      {call.messages.map((m) => (
        <Shown
          key={m.type}
          title={`${m.type} · ${m.summary}`}
          example={says(m.example)}
          type={typeText(m.payloadSchema, docs.schemas)}
        />
      ))}
    </div>
  );
}

/** A token given here is kept for every call, so one token can be tried on several. */
function As() {
  const token = as.use((now) => now.token);
  const { sheet } = useBlank({ token }, 'docs-as');
  const kept = {
    ...sheet,
    get: () => token,
    put: (_: string, value: unknown) => as.set({ token: String(value ?? '') }),
  };
  return (
    <Form
      sheet={kept}
      rows={[
        [
          'token',
          'secret',
          ['测试令牌', 'Token to test with'],
          '',
          ['粘贴令牌，以该令牌的权限测试', 'Paste a token to test with its permissions'],
          ['使用当前登录', 'Current sign-in'],
        ],
      ]}
    />
  );
}

const ROOT = /^\/panel\/api(?=\/)/;
function Section({ id, docs }: { id: string; docs: Docs }) {
  const [open, setOpen] = useState('');
  const section = docs.sections.find((s) => s.id === id);
  const calls = docs.calls.filter((c) => c.section === id);
  if (!section) return null;
  return (
    <>
      <section className="group lead">
        <h2>{nameOf(section)}</h2>
        <div className="prose">
          <Prose text={section.about} />
        </div>
      </section>
      <section className="group calls">
        {calls.map((call) => {
          const on = open === call.id;
          return (
            <div key={call.id} className={cls('call', on && 'on')}>
              <Button className="row" aria-expanded={on} onPress={() => setOpen(on ? '' : call.id)}>
                <span>
                  <span className="path">
                    <span className="verb">{call.method}</span>
                    <span>
                      <span className="dim">{ROOT.exec(call.path)?.[0]}</span>
                      <Address path={call.path.replace(ROOT, '')} />
                    </span>
                  </span>
                  <small>
                    <Inline text={split(call.summary)[0]} />
                  </small>
                </span>
              </Button>
              {on && <Inside call={call} docs={docs} />}
            </div>
          );
        })}
      </section>
    </>
  );
}

export function DocsPage() {
  const { section } = useParams();
  const { data: docs, isError, error } = useDocs();
  const at = section ?? 'authentication';
  const known = docs?.sections.find((s) => s.id === at);
  if (docs && !known) return <Navigate to="/api-docs" replace />;
  return (
    <main className={cls('settings', section ? 'inside' : 'outside')} aria-busy={!docs && !isError}>
      <Wrap>
        <Hero
          className="over"
          back={
            <Link className="back" href="/settings/dev" routerOptions={{ state: { back: true } }}>
              ‹{NB}
              {L('开发者', 'Developer')}
            </Link>
          }
          title={L('API 文档', 'API reference')}
          body={
            <Lede>
              {docs
                ? L(
                    `共 ${docs.calls.length}${NB}个接口，请求时需携带令牌`,
                    `${count(docs.calls.length, 'endpoint')}. Send a token with each request.`,
                  )
                : L('加载中…', 'Loading…')}
            </Lede>
          }
          acts={
            <>
              <Act to="/settings/dev/tokens">{L('令牌', 'Tokens')}</Act>
              <Act href={withBasePath(SPEC)} download="openapi.json">
                {L('下载 openapi.json', 'Download openapi.json')}
              </Act>
            </>
          }
        />
        <section className="hero under">
          <div>
            <Link className="back" href="/api-docs" routerOptions={{ state: { back: true } }}>
              ‹{NB}
              {L('API 文档', 'API reference')}
            </Link>
            <h1 tabIndex={-1}>{known ? nameOf(known) : ''}</h1>
          </div>
        </section>
        {isError && <Void>{why(error)}</Void>}
        {docs && (
          <div className="prefs">
            <nav className="cats" aria-label={L('接口分类', 'Sections')}>
              {docs.sections.map((s) => (
                <Link
                  key={s.id}
                  className="tab"
                  href={`/api-docs/${s.id}`}
                  data-t={nameOf(s)}
                  aria-current={s.id === at ? 'page' : undefined}
                >
                  <span>{nameOf(s)}</span>
                </Link>
              ))}
            </nav>
            <div>
              <Section key={at} id={at} docs={docs} />
            </div>
          </div>
        )}
      </Wrap>
    </main>
  );
}
