import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import { fetchMixedProxyLinks } from '@/api/mixedLinks';
import { useAmneziawgKernelReadiness } from '@/api/queries/useAmneziawgKernelReadiness';
import { useOutboundTags } from '@/api/queries/useOutboundTags';
import { keys } from '@/api/queryKeys';
import {
  AWG_CLIENT_VERSIONS,
  awgClientVersion,
  effectiveMtu,
  generateAwgObfuscation,
} from '@/lib/xray/amneziawg-obfuscation';
import type { AwgClientVersion } from '@/lib/xray/amneziawg-obfuscation';
import { createDefaultProxyAccount } from '@/lib/xray/inbound-defaults';
import { vlessEncryptionAuthKind } from '@/lib/xray/vless-encryption';
import type { VlessAuthKind } from '@/lib/xray/vless-encryption';
import { RandomUtil, Wireguard } from '@/utils';

import { act } from '../../api';
import { newVless, panelCert, VLESS_KINDS } from '../../data/entry/keys';
import { protocolName } from '../../data/protocols';
import { lacking } from '../../said';
import { Slot } from '../../ui/choose';
import { copy } from '../../ui/copy';
import { Form, Several } from '../../ui/form';
import type { Rows } from '../../ui/form';
import { L, sentence } from '../../ui/lang';
import type { Pair } from '../../ui/lang';
import { Act, Acts, breakable, Does, Label, Note, Spec, Word } from '../../ui/parts';
import type { Json } from '../../ui/path';
import { inside } from '../../ui/sheet';
import { Block } from './block';
import { ACCOUNT, CERT_FROM, MUST, PROTOS } from './rows';
import { loose } from './scene';
import type { Scene } from './scene';

/** Worked out from the private key, so it can only be read and copied. */
export function PublicKey({ value }: { value: unknown }) {
  const key = String(value ?? '');
  if (!key) return null;
  return (
    <Does name={L('公钥', 'Public key')} note={breakable(key)}>
      <Act onPress={() => void copy(key, L('公钥已复制', 'Public key copied'))}>
        {L('复制', 'Copy')}
      </Act>
    </Does>
  );
}

/* ── VLESS ────────────────────────────────────────── */
function VlessEncryption({ sheet }: Scene) {
  const { v } = sheet.now;
  const encryption = String(v.settings.encryption ?? '');
  const decryption = String(v.settings.decryption ?? '');
  const on = [encryption, decryption].some((x) => x && x !== 'none');
  const kind = vlessEncryptionAuthKind(encryption);
  const [enc, dec] = ['v.settings.encryption', 'v.settings.decryption'];
  const take = async (next: VlessAuthKind) => {
    await act('vless', async () => {
      const pair = await newVless(next);
      sheet.putAll(enc, { [enc]: pair.encryption, [dec]: pair.decryption });
    });
  };
  const own = inside(loose(sheet), 'v');
  const rows: Rows = [
    [
      'settings.decryption',
      'text',
      ['服务端', 'Server'],
      '',
      ['更换后，所有用户需更新订阅', 'After a change, every user must refresh their subscription'],
      MUST,
    ],
    ['settings.encryption', 'text', ['客户端', 'Client'], '', null, MUST],
  ];
  return (
    <>
      <div className="row">
        <Label
          name={L('VLESS 加密（Encryption）', 'VLESS Encryption')}
          note={L(
            '无需证书即可加密，启用后不支持回落',
            'Encrypts without a certificate. Fallbacks aren’t available with it.',
          )}
        />
        <Word opens="vless" dim={!on}>
          {!on ? L('关闭', 'Off') : kind ? VLESS_KINDS[kind] : L('自定义', 'Custom')}
        </Word>
      </div>
      <Slot
        of="vless"
        choices={[
          {
            label: L('关闭', 'Off'),
            on: !on,
            run: () => sheet.putAll(enc, { [enc]: 'none', [dec]: 'none' }),
          },
          ...(Object.keys(VLESS_KINDS) as VlessAuthKind[]).map((k) => ({
            label: VLESS_KINDS[k],
            on: on && kind === k,
            run: () => void take(k),
          })),
          {
            note: L(
              'ML-KEM 可抵御量子计算机攻击，密钥更长',
              'ML-KEM resists quantum attacks and uses longer keys',
            ),
          },
        ]}
      />
      {on && (
        <>
          <Form sheet={own} rows={rows} />
          {kind && (
            <Acts>
              <Act onPress={() => void take(kind)}>{L('重新生成密钥', 'Generate new keys')}</Act>
            </Acts>
          )}
        </>
      )}
    </>
  );
}

/* ── AmneziaWG ────────────────────────────────────── */
const AWG = 'v.settings.server';
function Amnezia({ sheet, id }: Scene) {
  const { v } = sheet.now;
  const server = (v.settings.server ?? {}) as Json;
  const version = awgClientVersion(server);
  const here = !v.nodeId;
  const { data: ready } = useAmneziawgKernelReadiness(here);
  const was = Boolean(sheet.was(`${AWG}.kernelMode`));
  const kernel = here && (ready?.ready || was || Boolean(server.kernelMode));
  const mix = (next: AwgClientVersion) => {
    const all = generateAwgObfuscation(next);
    sheet.putAll(
      `${AWG}.version`,
      Object.fromEntries(Object.entries(all).map(([k, value]) => [`${AWG}.${k}`, value])),
    );
  };
  const warn = id
    ? L(
        '更换后，所有用户需重新导入配置',
        'After a change, every user must import the configuration again',
      )
    : '';
  const lost = sentence(lacking((ready?.blockers ?? []).map((b) => b.detail || b.code)));
  return (
    <>
      <div className="row">
        <Label
          name={L('客户端版本', 'Client version')}
          note={L('版本越新，流量特征越不明显', 'Newer versions are harder to detect')}
        />
        <Word opens="awg">{`AmneziaWG ${version}`}</Word>
      </div>
      <Slot
        of="awg"
        choices={[
          ...[...AWG_CLIENT_VERSIONS].reverse().map((x) => ({
            label: `AmneziaWG ${x}`,
            on: x === version,
            run: () => x !== version && mix(x),
          })),
          ...(warn ? [{ note: warn }] : []),
        ]}
      />
      {here && kernel && (
        <Form
          sheet={inside(loose(sheet), AWG)}
          rows={[
            [
              'kernelMode',
              'sw',
              ['系统内核模式', 'System kernel mode'],
              false,
              ready?.ready
                ? [
                    '性能更高，但不支持路由规则、流量嗅探、IPv6 和端口转发',
                    'Faster, but routing rules, sniffing, IPv6 and port forwarding aren’t supported',
                  ]
                : [lost, lost],
            ],
          ]}
        />
      )}
      {here && !kernel && ready && (
        <Does name={L('系统内核模式', 'System kernel mode')} note={lost}>
          {ready.installCommand ? (
            <Act
              onPress={() =>
                void copy(ready.installCommand ?? '', L('安装命令已复制', 'Install command copied'))
              }
            >
              {L('复制安装命令', 'Copy install command')}
            </Act>
          ) : (
            <span className="dim">{L('不可用', 'Unavailable')}</span>
          )}
        </Does>
      )}
    </>
  );
}

/* ── Proxies ──────────────────────────────────────── */
/** What goes into a system's proxy settings; these protocols have no link to scan. */
function ProxyAddress({ id, protocol, saved }: { id: number; protocol: string; saved: unknown }) {
  const { data } = useQuery({
    queryKey: keys.mixedLinks.byInbound(id, JSON.stringify(saved)),
    queryFn: () => fetchMixedProxyLinks(id),
  });
  return (data?.endpoints ?? []).map((e) => {
    const full = `${protocol === 'http' ? 'http' : 'socks5h'}://${e.address}`;
    return (
      <Does key={e.address} name={L('代理地址', 'Proxy address')} note={breakable(full)}>
        <Act onPress={() => void copy(full, L('代理地址已复制', 'Proxy address copied'))}>
          {L('复制', 'Copy')}
        </Act>
      </Does>
    );
  });
}

/* ── MTProto ──────────────────────────────────────── */
function Telegram({ sheet }: Scene) {
  const { data: tags = [] } = useOutboundTags({ excludeBlackhole: true });
  const now = String(sheet.get('v.settings.outboundTag') ?? '');
  const all = [...new Set([...tags, now].filter(Boolean))];
  return (
    <Form
      sheet={inside(loose(sheet), 'v.settings')}
      rows={[
        [
          'routeThroughXray',
          'sw',
          ['通过 Xray 路由', 'Route through Xray'],
          false,
          ['启用后适用路由规则', 'Routing rules apply when enabled'],
        ],
        [
          'outboundTag',
          'pick',
          ['指定出站', 'Outbound'],
          '',
          null,
          [['', ['按路由规则', 'By routing rules']], ...all.map((t) => [t, [t, t]] as const)],
          'routeThroughXray',
        ],
      ]}
    />
  );
}

export const publicOf = (secret: unknown) => {
  try {
    return secret ? Wireguard.generateKeypair(String(secret)).publicKey : '';
  } catch {
    return '';
  }
};

/** Everything that belongs to the protocol itself. */
export function Protocol(scene: Scene) {
  const { sheet, id } = scene;
  const { v } = sheet.now;
  const { protocol } = v;
  const part = PROTOS[protocol];
  if (!part) return null;
  const own = loose(sheet);
  const rekey = (key: string, pub?: string) => {
    const pair = Wireguard.generateKeypair();
    sheet.putAll(key, { [key]: pair.privateKey, ...(pub ? { [pub]: pair.publicKey } : {}) });
  };
  const server = (v.settings.server ?? {}) as Json;
  const accounts = protocol === 'http' || (protocol === 'mixed' && v.settings.auth !== 'noauth');
  const method = String(v.settings.method ?? '');
  const after = {
    vless: () => <VlessEncryption {...scene} />,
    shadowsocks: () =>
      method.startsWith('2022') && (
        <Acts>
          <Act
            onPress={() =>
              sheet.put('v.settings.password', RandomUtil.randomShadowsocksPassword(method))
            }
          >
            {L('重新生成密码', 'Generate new password')}
          </Act>
        </Acts>
      ),
    wireguard: () => (
      <>
        <PublicKey value={publicOf(v.settings.secretKey)} />
        <Acts>
          <Act onPress={() => rekey('v.settings.secretKey')}>
            {L('重新生成密钥', 'Generate new keys')}
          </Act>
        </Acts>
      </>
    ),
    amneziawg: () => (
      <>
        <PublicKey value={server.publicKey} />
        <Acts>
          <Act onPress={() => rekey(`${AWG}.privateKey`, `${AWG}.publicKey`)}>
            {L('重新生成密钥', 'Generate new keys')}
          </Act>
        </Acts>
        <Amnezia {...scene} />
      </>
    ),
    tuic: () => <TuicCertificate {...scene} />,
    mtproto: () => <Telegram {...scene} />,
  }[protocol];
  const mtu =
    protocol === 'amneziawg' && !server.mtu
      ? effectiveMtu(undefined, Number(server.s4) || 0)
      : undefined;
  const more = part.more?.map((r) =>
    r && r[0] === 'mtu' && mtu
      ? ([r[0], r[1], r[2], r[3], r[4], [`自动（${mtu}）`, `Automatic (${mtu})`]] as const)
      : r,
  );
  return (
    <Spec title={protocolName(protocol)}>
      {id !== undefined && ['http', 'mixed'].includes(protocol) && (
        <ProxyAddress id={id} protocol={protocol} saved={sheet.was('v')} />
      )}
      <Block sheet={own} part={{ ...part, more }}>
        {after?.()}
        {accounts && (
          <Several<{ user: string; pass: string }>
            sheet={inside(own, 'v.settings')}
            at="accounts"
            rows={() => ACCOUNT}
            name={(a) => a.user}
            make={createDefaultProxyAccount}
            add={L('添加账号', 'Add account')}
            empty={
              <Note>
                {L('未添加账号时无需认证', 'Without an account, no authentication is required')}
              </Note>
            }
          />
        )}
      </Block>
    </Spec>
  );
}

const PEM = /-----BEGIN/;
/** TUIC keeps a path or the text itself in the same field. Usually one of two paths will do. */
function TuicCertificate({ sheet }: Scene) {
  const { v } = sheet.now;
  const own = inside(loose(sheet), AWG);
  const pasted = (value: unknown) => PEM.test(String(value ?? ''));
  const [text, setText] = useState(() => pasted(own.get('certificate')));
  const sni = String(((v.settings.server ?? {}) as Json).sni ?? '').trim();
  const put = (certificate: string, key: string) => {
    setText(pasted(certificate));
    own.putAll('certificate', { certificate, private_key: key });
  };
  const change = (next: boolean) => {
    const [cert, key] = ['certificate', 'private_key'].map((k) => String(own.was(k) ?? ''));
    if (pasted(cert) === next) put(cert, key);
    else put('', '');
    setText(next);
  };
  const panel = () =>
    act('cert', async () => {
      const { cert, key } = await panelCert(v.nodeId);
      if (!cert || !key) {
        throw new Error(L('面板未设置证书', 'The panel has no certificate'));
      }
      put(cert, key);
    });
  const hint = (label: string): Pair => [`-----BEGIN ${label}-----`, `-----BEGIN ${label}-----`];
  const path = (name: string): Pair => [`/root/cert/${name}`, `/root/cert/${name}`];
  return (
    <>
      <Form
        sheet={{
          ...own,
          get: (key) => (key === 'from' ? (text ? 'text' : 'file') : own.get(key)),
          put: (key, value) => (key === 'from' ? change(value === 'text') : own.put(key, value)),
        }}
        rows={[
          ['from', 'pick', ['证书来源', 'Certificate source'], 'file', null, CERT_FROM],
          text
            ? ['certificate', 'long', ['证书', 'Certificate'], '', null, hint('CERTIFICATE')]
            : [
                'certificate',
                'text',
                ['证书文件', 'Certificate file'],
                '',
                null,
                path('fullchain.pem'),
              ],
          text
            ? ['private_key', 'long', ['私钥', 'Private key'], '', null, hint('PRIVATE KEY')]
            : [
                'private_key',
                'text',
                ['私钥文件', 'Private key file'],
                '',
                null,
                path('privkey.pem'),
              ],
        ]}
      />
      {!text && (
        <Acts>
          <Act onPress={() => void panel()}>{L('使用面板证书', 'Use the panel’s certificate')}</Act>
          {sni && (
            <Act
              onPress={() =>
                put(`/root/cert/${sni}/fullchain.pem`, `/root/cert/${sni}/privkey.pem`)
              }
            >
              {L(`使用 ${sni} 的证书`, `Use the certificate of ${sni}`)}
            </Act>
          )}
        </Acts>
      )}
    </>
  );
}
