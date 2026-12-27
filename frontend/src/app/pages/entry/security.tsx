import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { supportsTcpTlsCertProbe } from '@/lib/xray/protocol-capabilities';
import { RandomUtil } from '@/utils';

import { act } from '../../api';
import {
  addSpare,
  mergePins,
  newEch,
  newPair,
  newSeal,
  panelCert,
  pinsOf,
  pinsOnline,
  scanSite,
  scanSites,
} from '../../data/entry/keys';
import type { Site } from '../../data/entry/keys';
import {
  domainOf,
  encrypt,
  securitiesOf,
  SECURITIES,
  securityOf,
  siteOf,
} from '../../data/entry/model';
import type { EntryDoc, Stream } from '../../data/entry/model';
import { useSubscribing } from '../../data/people';
import { NETWORKS } from '../../data/protocols';
import { Chips } from '../../ui/choose';
import { Form, Several } from '../../ui/form';
import { join, L, NB } from '../../ui/lang';
import { shaped } from '../../ui/lens';
import { Act, Acts, breakable, Does, Line, Note, Spec, Word } from '../../ui/parts';
import { getIn, setIn } from '../../ui/path';
import type { Json } from '../../ui/path';
import { inside, useBlank } from '../../ui/sheet';
import { Inset } from '../../ui/unfold';
import { tell, view } from '../../ui/view';
import { Block } from './block';
import { PublicKey } from './protocol';
import { CERT, CERT_SHAPES, REALITY, tls } from './rows';
import { loose } from './scene';
import type { Scene } from './scene';

const STREAM = 'v.streamSettings';
const REAL = `${STREAM}.realitySettings`;
const TLS = `${STREAM}.tlsSettings`;
/** Below this the handshake of a post-quantum REALITY fails without a word. */
const LONG_CHAIN = 3500;

/* ── A site to pass for ───────────────────────────── */
/** What keeps a site from being a good disguise; empty when nothing does. */
export function lackOf(site: Site): string {
  if (site.feasible) return '';
  if (!site.tlsVersion) return L('无法连接', 'Unreachable');
  if (!site.tls13) {
    return L(`仅支持 TLS${NB}${site.tlsVersion}`, `Only TLS ${site.tlsVersion}`);
  }
  if (!site.h2) return L('不支持 h2', 'No h2');
  if (!site.x25519) return L('不支持 X25519', 'No X25519');
  return L('证书无效或不受信任', 'Invalid or untrusted certificate');
}
export const traitsOf = (site: Site) =>
  join(
    L(`${site.latencyMs}${NB}ms`, `${site.latencyMs}${NB}ms`),
    `TLS${NB}${site.tlsVersion}`,
    site.h2 && 'h2',
    site.curveID,
  );

function useSite({ sheet }: Scene) {
  const { v } = sheet.now;
  const current = String(getIn(v, 'streamSettings.realitySettings.target') ?? '');
  const signed = Boolean(getIn(v, 'streamSettings.realitySettings.mldsa65Seed'));
  const tooShort = (site: Site) => signed && site.certChainBytes < LONG_CHAIN;
  /** Taking a site whole takes its names too: the old ones would not work with it. */
  const take = (site: Site) =>
    sheet.putAll(`${REAL}.target`, {
      [`${REAL}.target`]: site.target,
      [`${REAL}.serverNames`]: site.serverNames ?? [],
    });
  return { current, tooShort, take };
}

function Finder(scene: Scene) {
  const { sheet } = scene;
  const { current, tooShort, take } = useSite(scene);
  const own = useBlank({ where: '' }, 'finder');
  const [found, setFound] = useState<Site[]>();
  const busy = view.use((now) => now.busy === 'finder');
  const look = () =>
    act('finder', async () => {
      setFound(undefined);
      setFound(await scanSites(own.sheet.now.where.trim()));
    });
  return (
    <Inset>
      <Form
        sheet={own.sheet}
        rows={[
          [
            'where',
            'text',
            ['扫描范围', 'Where to scan'],
            '',
            [
              'IP、网段或域名，建议选择服务器附近的地址',
              'An IP, a range or a domain. Addresses near the server work best.',
            ],
            ['常用网站', 'Common sites'],
          ],
        ]}
      />
      <Acts>
        <Act off={busy} onPress={() => void look()}>
          {busy ? L('扫描中…', 'Scanning…') : L('开始扫描', 'Start')}
        </Act>
      </Acts>
      {found?.map((site) => {
        const name = site.host || site.target;
        const lack =
          lackOf(site) ||
          (tooShort(site)
            ? L(
                '证书链过短，不支持后量子签名',
                'Certificate chain too short for post-quantum signatures',
              )
            : '');
        if (lack) return <Line key={site.target} name={breakable(name)} value={lack} />;
        const spares = sheet.now.watch.spares;
        const more = addSpare(spares, site.target, current);
        return (
          <Does key={site.target} name={breakable(name)} note={traitsOf(site)}>
            {more !== spares && site.target !== current && (
              <Act onPress={() => sheet.put('watch.spares', more)}>
                {L('设为备用', 'Add as backup')}
              </Act>
            )}
            {site.target === current ? (
              <span className="dim">{L('使用中', 'In use')}</span>
            ) : (
              <Act onPress={() => take(site)}>{L('使用', 'Use')}</Act>
            )}
          </Does>
        );
      })}
      {found && !found.length && <Note>{L('未找到可用的网站', 'No usable site found')}</Note>}
    </Inset>
  );
}

function Reality(scene: Scene) {
  const { sheet } = scene;
  const own = loose(sheet);
  const { v } = sheet.now;
  const reality = (v.streamSettings?.realitySettings ?? {}) as Json;
  const { current, tooShort } = useSite(scene);
  const [finding, setFinding] = useState(false);
  const [seen, setSeen] = useState<Site>();
  const busy = view.use((now) => now.busy === 'site');
  const mine = seen?.target === current || seen?.host === siteOf(v) ? seen : undefined;

  const check = (allowPrivate = false) =>
    act('site', async () => {
      const names = (reality.serverNames as string[] | undefined) ?? [];
      const site = await scanSite(current, names[0] ?? '', Number(reality.xver) || 0, allowPrivate);
      setSeen({ ...site, target: site.target || current });
      // Names from a certificate nobody vouches for are of no use to a client.
      if ((site.certValid || site.certChainValid) && site.serverNames?.length) {
        const better = !names.some((n) => site.serverNames.includes(n));
        if (better) sheet.put(`${REAL}.serverNames`, site.serverNames);
      }
    });
  const rekey = () =>
    act('pair', async () => {
      const pair = await newPair();
      sheet.putAll(`${REAL}.privateKey`, {
        [`${REAL}.privateKey`]: pair.privateKey,
        [`${REAL}.settings.publicKey`]: pair.publicKey,
      });
    });
  const seal = (on: boolean) => {
    if (!on) return false;
    void act('seal', async () => {
      const { seed, verify } = await newSeal();
      sheet.putAll(`${REAL}.mldsa65Seed`, {
        [`${REAL}.mldsa65Seed`]: seed,
        [`${REAL}.settings.mldsa65Verify`]: verify,
      });
    });
    return true;
  };
  const verdict =
    mine &&
    (lackOf(mine) ||
      (tooShort(mine)
        ? L(
            `证书链仅 ${mine.certChainBytes}${NB}字节，不支持后量子签名，将无法连接`,
            `The certificate chain is only ${mine.certChainBytes} bytes, too short for post-quantum signatures. Connections will fail.`,
          )
        : ''));
  return (
    <Block sheet={own} part={{ ...REALITY, asks: { mldsa: seal } }}>
      <PublicKey value={getIn(reality, 'settings.publicKey')} />
      {mine?.privateTarget && !mine.tlsVersion ? (
        <Does
          name={L('该地址为内网地址', 'This is a private address')}
          note={L('请确认该地址可信后再连接', 'Connect only if you trust this address')}
        >
          <Act onPress={() => void check(true)}>{L('继续测试', 'Test anyway')}</Act>
        </Does>
      ) : (
        mine && (
          <Line
            name={breakable(siteOf(v))}
            value={
              verdict ? (
                <span className="bad">{verdict}</span>
              ) : (
                L(`可用，${traitsOf(mine)}`, `Available, ${traitsOf(mine)}`)
              )
            }
          />
        )
      )}
      <Acts>
        {current && (
          <Act off={busy} onPress={() => void check()}>
            {busy ? L('测试中…', 'Testing…') : L('测试该网站', 'Test this site')}
          </Act>
        )}
        <Act onPress={() => setFinding(!finding)}>
          {finding ? L('停止扫描', 'Stop') : L('扫描可用网站', 'Find sites')}
        </Act>
        <Act onPress={() => void rekey()}>{L('重新生成密钥', 'Generate new keys')}</Act>
        <Act onPress={() => sheet.put(`${REAL}.shortIds`, RandomUtil.randomShortIds())}>
          {L('重新生成 Short ID', 'Generate new short IDs')}
        </Act>
      </Acts>
      {finding && <Finder {...scene} />}
    </Block>
  );
}

/* ── TLS ──────────────────────────────────────────── */
interface Certificate {
  useFile: boolean;
  certificateFile?: string;
  keyFile?: string;
  certificate?: string[];
  usage?: string;
}
const blankCert = () => ({
  useFile: true,
  certificateFile: '',
  keyFile: '',
  certificate: [],
  key: [],
  ocspStapling: 0,
  oneTimeLoading: false,
  usage: 'encipherment',
  buildChain: false,
});
export const usePanelCert = (nodeId?: number | null) =>
  useQuery({
    queryKey: ['server', 'panelCert', nodeId ?? 0],
    queryFn: () => panelCert(nodeId),
    staleTime: Infinity,
  });

function Certificates({ sheet }: Scene) {
  const { v } = sheet.now;
  const at = `${TLS}.certificates`;
  const { data: panel } = usePanelCert(v.nodeId);
  const pins = `${TLS}.settings.pinnedPeerCertSha256`;
  const pin = (all: string[]) =>
    sheet.put(pins, mergePins((sheet.get(pins) as string[] | undefined) ?? [], all));
  const trust = (c: Certificate) =>
    act('pins', async () => {
      const text = (c.certificate ?? []).join('\n');
      pin(await pinsOf(c.useFile ? (c.certificateFile ?? '') : '', c.useFile ? '' : text));
    });
  return (
    <Several<Certificate>
      sheet={inside(loose(sheet), TLS)}
      at="certificates"
      dress={(own) => shaped(own, CERT_SHAPES)}
      rows={() => CERT.first}
      rest={() => CERT.more}
      name={(c) =>
        c.useFile
          ? (c.certificateFile ?? '')
          : c.certificate?.length
            ? L('粘贴的证书', 'Pasted certificate')
            : ''
      }
      note={(c) =>
        c.useFile && c.certificateFile && c.certificateFile === panel?.cert
          ? L('面板也在使用', 'Also used by the panel')
          : ''
      }
      below={(c, i) => (
        <Acts>
          {panel?.cert && c.useFile && c.certificateFile !== panel.cert && (
            <Act
              onPress={() =>
                sheet.putAll(`${at}.${i}.certificateFile`, {
                  [`${at}.${i}.certificateFile`]: panel.cert,
                  [`${at}.${i}.keyFile`]: panel.key,
                })
              }
            >
              {L('使用面板证书', 'Use the panel’s certificate')}
            </Act>
          )}
          {!v.nodeId && (c.useFile ? c.certificateFile : c.certificate?.length) && (
            <Act onPress={() => void trust(c)}>{L('固定证书指纹', 'Pin this certificate')}</Act>
          )}
        </Acts>
      )}
      make={blankCert}
      add={L('添加证书', 'Add certificate')}
      empty={
        <Note bad>
          {L('未设置证书，客户端无法连接', 'Without a certificate, clients can’t connect')}
        </Note>
      }
    />
  );
}

/** Behind a CDN or a relay, what clients see is that one's certificate, not ours. */
function Online({ sheet }: Scene) {
  const { v } = sheet.now;
  const [inner, setInner] = useState(false);
  const domain = domainOf(v);
  const network = v.streamSettings?.network;
  const alpn = (getIn(v, 'streamSettings.tlsSettings.alpn') as string[] | undefined) ?? [];
  if (!domain || !supportsTcpTlsCertProbe(v.protocol, network, alpn)) return null;
  const pins = `${TLS}.settings.pinnedPeerCertSha256`;
  const read = (allow = false) =>
    act('pins', async () => {
      const found = await pinsOnline(`${domain}:${v.port}`, domain, allow);
      if ('inside' in found) {
        setInner(true);
        return;
      }
      setInner(false);
      sheet.put(pins, mergePins((sheet.get(pins) as string[] | undefined) ?? [], found.pins));
      tell(L('已获取证书指纹', 'Certificate fingerprint fetched'));
    });
  return inner ? (
    <Does
      name={L(`${domain} 解析到内网地址`, `${domain} resolves to a private address`)}
      note={L('请确认该地址可信后再连接', 'Connect only if you trust this address')}
    >
      <Act onPress={() => void read(true)}>{L('继续连接', 'Connect anyway')}</Act>
    </Does>
  ) : (
    <Acts>
      <Act onPress={() => void read()}>
        {L(`从 ${domain} 获取证书指纹`, `Fetch the certificate fingerprint from ${domain}`)}
      </Act>
    </Acts>
  );
}

function Tls(scene: Scene) {
  const { sheet } = scene;
  const { v } = sheet.now;
  const quic = v.protocol === 'hysteria' || v.protocol === 'masque';
  const print = String(getIn(v, 'streamSettings.tlsSettings.settings.fingerprint') ?? '');
  const ech = (how: string) => {
    if (how !== 'own') return false;
    void act('ech', async () => {
      const made = await newEch(domainOf(v));
      sheet.putAll(`${TLS}.echServerKeys`, {
        [`${TLS}.echServerKeys`]: made.echServerKeys,
        [`${TLS}.settings.echConfigList`]: made.echConfigList,
      });
    });
    return true;
  };
  const part = tls(quic, !['', 'unsafe'].includes(print));
  return (
    <Block sheet={loose(sheet)} part={{ ...part, asks: { ech } }}>
      <Certificates {...scene} />
      <Online {...scene} />
    </Block>
  );
}

/** An ss:// link has no room for REALITY, so only one kind of subscription carries this pair. */
function OnlyInJson() {
  const { json } = useSubscribing();
  return (
    <Note>
      {L(
        '分享链接、二维码和 Clash 不支持该组合，仅 JSON 订阅支持',
        'Share links, QR codes and Clash don’t support this combination. Only the JSON subscription does.',
      )}
      {!json('any') && (
        <>
          {L('。JSON 订阅未开启，', ' The JSON subscription is off, ')}
          <Word to="/settings/sub?at=subJsonEnable">{L('前往开启', 'turn it on')}</Word>
          {L('。', '.')}
        </>
      )}
    </Note>
  );
}

/** How the traffic is encrypted, when the protocol leaves that open. */
export function Security(scene: Scene) {
  const { sheet } = scene;
  const { v } = sheet.now;
  const can = securitiesOf(v);
  if (!can.length) return null;
  const title = L('加密', 'Encryption');
  const now = securityOf(v);
  if (can.length === 1 && can[0] === 'none') {
    const net = NETWORKS[v.streamSettings?.network ?? 'tcp'];
    return (
      <Spec title={title}>
        <Note>{L(`${net} 不支持 TLS 和 REALITY`, `${net} doesn’t support TLS or REALITY`)}</Note>
      </Spec>
    );
  }
  const pick = async (next: string) => {
    if (next === now) return;
    const was = sheet.was(STREAM) as Stream | undefined;
    const back = was?.network === v.streamSettings?.network && (was?.security || 'none') === next;
    await act('encrypt', async () => {
      const pair = next === 'reality' && !back ? await newPair() : undefined;
      sheet.edit(
        `${STREAM}.security`,
        (doc: EntryDoc) => setIn(doc, STREAM, encrypt(doc.v, next, was, pair)),
        [TLS, REAL],
      );
    });
  };
  return (
    <Spec title={title}>
      {can.length > 1 && (
        <Chips
          label={title}
          now={now}
          options={can.map((k) => [k, SECURITIES[k]])}
          pick={(next) => void pick(next)}
        />
      )}
      {now === 'reality' && v.protocol === 'shadowsocks' && <OnlyInJson />}
      {now === 'reality' && <Reality {...scene} />}
      {now === 'tls' && <Tls {...scene} />}
    </Spec>
  );
}
