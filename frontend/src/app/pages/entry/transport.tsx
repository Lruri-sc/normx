import { XMUX_FRESH_DEFAULTS } from '@/schemas/protocols/stream/xhttp';
import { RandomUtil } from '@/utils';

import { carry, networksOf } from '../../data/entry/model';
import { NETWORKS } from '../../data/protocols';
import type { EntryDoc, Stream } from '../../data/entry/model';
import { Chips } from '../../ui/choose';
import { Folds, Form } from '../../ui/form';
import type { Rows } from '../../ui/form';
import { L } from '../../ui/lang';
import { shaped } from '../../ui/lens';
import type { Shapes } from '../../ui/lens';
import { Act, Acts, Spec, Toggle } from '../../ui/parts';
import { getIn, setIn } from '../../ui/path';
import type { Json } from '../../ui/path';
import { inside } from '../../ui/sheet';
import type { Sheet } from '../../ui/sheet';
import { Block, dressed } from './block';
import {
  ALPN,
  ANY,
  AUTO,
  MUST,
  NETS,
  PRINTS,
  PRINTS_TLS,
  XMUX_FUSIONS,
  xdrive,
  xmuxRows,
} from './rows';
import { loose } from './scene';
import type { Scene } from './scene';

/* ── Downloads over a line of their own ───────────── */
const SHARED = [
  'host',
  'headers',
  'sessionIDPlacement',
  'sessionIDKey',
  'sessionIDTable',
  'sessionIDLength',
  'seqPlacement',
  'seqKey',
  'xPaddingBytes',
  'xPaddingObfsMode',
  'xPaddingKey',
  'xPaddingHeader',
  'xPaddingPlacement',
  'xPaddingMethod',
];
/** Both lines have to agree on how a session is marked, so the new one starts from the old one. */
const downlinkFrom = (up: Json): Json => ({
  network: 'xhttp',
  port: 443,
  security: 'tls',
  xhttpSettings: {
    path: up.path || '/',
    ...Object.fromEntries(
      SHARED.filter((k) => up[k] !== undefined).map((k) => [k, structuredClone(up[k])]),
    ),
  },
});
const orNothing: Shapes = Object.fromEntries(
  [
    'tlsSettings.fingerprint',
    'tlsSettings.verifyPeerCertByName',
    'tlsSettings.pinnedPeerCertSha256',
  ].map((k) => [k, { read: (v: unknown) => v, write: (v: unknown) => v || undefined }]),
);
const under = (kind: string) => ['security', (v: string) => v === kind] as const;
const reality = under('reality');
const tls = under('tls');
const FIRST: Rows = [
  ['address', 'text', ['下载地址', 'Download address'], '', null, MUST],
  ['port', 'num', ['端口', 'Port'], 443],
  ['xhttpSettings.path', 'text', ['路径', 'Path'], '/'],
  ['xhttpSettings.host', 'text', ['Host', 'Host'], '', null, ANY],
  [
    'security',
    'pick',
    ['加密', 'Encryption'],
    'none',
    null,
    [
      ['tls', ['TLS', 'TLS']],
      ['reality', ['REALITY', 'REALITY']],
      ['none', ['不加密', 'None']],
    ],
  ],
  ['tlsSettings.serverName', 'text', ['SNI', 'SNI'], '', null, AUTO, tls],
  ['realitySettings.serverName', 'text', ['SNI', 'SNI'], '', null, MUST, reality],
  ['realitySettings.password', 'text', ['公钥', 'Public key'], '', null, MUST, reality],
  ['realitySettings.shortId', 'text', ['Short ID', 'Short ID'], '', null, null, reality],
];
const MORE: Rows = [
  ['tlsSettings.alpn', 'many', ['ALPN', 'ALPN'], [], null, ALPN, tls, AUTO],
  [
    'tlsSettings.fingerprint',
    'pick',
    ['浏览器指纹（uTLS）', 'Browser fingerprint (uTLS)'],
    '',
    null,
    PRINTS_TLS,
    tls,
  ],
  [
    'tlsSettings.verifyPeerCertByName',
    'text',
    ['证书验证名称', 'Certificate name to verify'],
    '',
    null,
    ['与 SNI 相同', 'Same as the SNI'],
    tls,
  ],
  [
    'tlsSettings.pinnedPeerCertSha256',
    'text',
    ['证书指纹（SHA-256）', 'Pinned certificates (SHA-256)'],
    '',
    null,
    ANY,
    tls,
  ],
  [
    'realitySettings.fingerprint',
    'pick',
    ['浏览器指纹（uTLS）', 'Browser fingerprint (uTLS)'],
    'chrome',
    null,
    PRINTS,
    reality,
  ],
  ['realitySettings.spiderX', 'text', ['SpiderX', 'SpiderX'], '/', null, null, reality],
  [
    'realitySettings.mldsa65Verify',
    'text',
    ['ML-DSA-65 验证值', 'ML-DSA-65 verify'],
    '',
    null,
    null,
    reality,
  ],
  ...xmuxRows('3', 'xmux.on'),
];
/** `sheet` stands where `xhttpSettings` is; an exit has the same block. */
export function Downlink({ sheet }: { sheet: Sheet }) {
  const at = 'downloadSettings';
  const down = sheet.get(at) as Json | undefined;
  const single = sheet.get('mode') === 'stream-one';
  const own = inside(sheet, at);
  const plain = dressed(own, {
    shapes: orNothing,
    fusions: {
      ...Object.fromEntries(
        ['xmux.maxConcurrency', 'xmux.maxConnections'].map((k) => [
          k,
          {
            of: [`xhttpSettings.${k}`],
            read: XMUX_FUSIONS[k].read,
            write: (value: never, get) =>
              Object.fromEntries(
                Object.entries(XMUX_FUSIONS[k].write(value, (x) => get(`xhttpSettings.${x}`))).map(
                  ([x, next]) => [`xhttpSettings.${x}`, next],
                ),
              ),
          },
        ]),
      ),
      'xmux.on': {
        of: ['xhttpSettings.xmux'],
        read: Boolean,
        write: (on: boolean) => ({
          'xhttpSettings.xmux': on ? XMUX_FRESH_DEFAULTS : undefined,
        }),
      },
      // Each encryption has its own block, and the other one must not stay behind.
      security: {
        of: ['security'],
        read: (v: unknown) => v,
        write: (security: string) => ({
          security,
          tlsSettings: undefined,
          realitySettings: security === 'reality' ? { fingerprint: 'chrome' } : undefined,
        }),
      },
      // Older configs call the public key by its former name.
      'realitySettings.password': {
        of: ['realitySettings.password', 'realitySettings.publicKey'],
        read: (now: unknown, old: unknown) => now ?? old,
        write: (password: string) => ({
          'realitySettings.password': password,
          'realitySettings.publicKey': undefined,
        }),
      },
    },
  });
  const rest = shaped(
    plain,
    Object.fromEntries(
      ['cMaxReuseTimes', 'hMaxRequestTimes', 'hMaxReusableSecs', 'hKeepAlivePeriod'].map((k) => [
        `xmux.${k}`,
        {
          at: `xhttpSettings.xmux.${k}`,
          read: (v: unknown) => v,
          write: (v: unknown) => (v === '' ? undefined : v),
        },
      ]),
    ),
  );
  const all = [...FIRST, ...MORE];
  const name = L('独立下载线路', 'Separate download connection');
  return (
    <>
      <div className="row">
        <span>
          {name}
          <small>
            {single && !down
              ? L(
                  'stream-one 不支持，请先更换模式',
                  'Not supported by stream-one. Choose another mode first.',
                )
              : L(
                  '上传和下载使用不同线路，如上传经 CDN、下载直连',
                  'Use different connections for upload and download, such as uploading through a CDN and downloading directly',
                )}
          </small>
        </span>
        <Toggle
          label={name}
          on={Boolean(down)}
          off={single && !down}
          onChange={(on) =>
            sheet.put(at, on ? downlinkFrom((sheet.get('') ?? {}) as Json) : undefined)
          }
        />
      </div>
      {down && (
        <div className="inset">
          <Form sheet={rest} rows={FIRST} all={all} />
          <Folds sheet={rest} rows={MORE} all={all} />
        </div>
      )}
    </>
  );
}

/* ── The transport itself ─────────────────────────── */
export function Transport({ sheet }: Scene) {
  const { v } = sheet.now;
  const all = networksOf(v.protocol);
  if (!all.length) return null;
  const network = v.streamSettings?.network ?? 'tcp';
  const stream = 'v.streamSettings';
  const pick = (next: string) => {
    if (next === network) return;
    const was = sheet.was(stream) as Stream | undefined;
    sheet.edit(
      `${stream}.network`,
      (doc: EntryDoc) => setIn(doc, stream, carry(doc.v, next, was)),
      [stream],
    );
  };
  const part =
    network === 'xdrive'
      ? xdrive(String(getIn(v, 'streamSettings.xdriveSettings.service') ?? 'google-drive'))
      : NETS[network];
  const own = loose(sheet);
  return (
    <Spec title={L('传输', 'Transport')}>
      <Chips
        label={L('传输', 'Transport')}
        now={network}
        options={all.map((n) => [n, [NETWORKS[n], NETWORKS[n]]])}
        pick={pick}
      />
      {part && (
        <Block key={network} sheet={own} part={part}>
          {network === 'xhttp' && (
            <>
              <Acts>
                <Act
                  onPress={() =>
                    sheet.put(`${stream}.xhttpSettings.path`, RandomUtil.randomURLPath())
                  }
                >
                  {L('随机生成路径', 'Random path')}
                </Act>
              </Acts>
              <Downlink sheet={inside(own, `${stream}.xhttpSettings`)} />
            </>
          )}
        </Block>
      )}
    </Spec>
  );
}
