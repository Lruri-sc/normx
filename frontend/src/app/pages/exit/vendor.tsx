import { useState } from 'react';
import { useNavigate } from 'react-router';

import { queryClient } from '@/queryClient';

import { act } from '../../api';
import { amend, usePress } from '../../data/core';
import { placeIn } from '../../data/exit/save';
import {
  countryName,
  enterLicense,
  joinWarp,
  leaveWarp,
  makerOf,
  newWarpIp,
  refreshVendor,
  refreshWarp,
  rotateWarp,
  stopRenewal,
  useCountries,
  useMembership,
  useServersIn,
  useWarp,
  useWarpDevice,
  VENDORS,
  warpInto,
  warpOverMasque,
} from '../../data/exit/vendors';
import type { Server, SignIn, VendorId } from '../../data/exit/vendors';
import { docOf, rawOf } from '../../data/exit/model';
import type { ExitDoc } from '../../data/exit/model';
import { outboundsIn } from '../../data/exits';
import type { Exit, Outbound } from '../../data/exits';
import { useSettings } from '../../data/panel';
import { dropExits } from '../../data/reshape';
import { Slot } from '../../ui/choose';
import type { Choice } from '../../ui/choose';
import { copy } from '../../ui/copy';
import { Form } from '../../ui/form';
import type { Rows } from '../../ui/form';
import { amount } from '../../ui/format';
import { count, L, NB } from '../../ui/lang';
import { Act, Acts, breakable, Does, Line, Note, Spec, Toggle, Word } from '../../ui/parts';
import { getIn } from '../../ui/path';
import type { Json } from '../../ui/path';
import { forget, useBlank } from '../../ui/sheet';
import type { Sheet } from '../../ui/sheet';
import { Inset } from '../../ui/unfold';
import { tell, view } from '../../ui/view';
import type { Scene } from './sections';

/* ── WARP ─────────────────────────────────────────── */
const Held = ({ name, value }: { name: string; value?: string }) =>
  value ? (
    <Does name={name} note={breakable(value)}>
      <Act onPress={() => void copy(value)}>{L('复制', 'Copy')}</Act>
    </Does>
  ) : null;

function Account({ x, net }: { x: Exit } & Pick<Scene, 'net'>) {
  const navigate = useNavigate();
  const { data: account } = useWarp();
  const [open, setOpen] = useState(false);
  const { data: device, isFetching, error } = useWarpDevice(open && Boolean(account));
  const plus = ['unlimited', 'limited', 'team'].includes(device?.account?.account_type ?? '');
  const { premium_data: more = 0, quota = 0, usage = 0 } = device?.account ?? {};
  const leave = async () => {
    const { ok } = await act(
      'warp',
      async () => {
        await amend((doc) => dropExits(doc, [{ ...x, at: placeIn(doc, x.id) }], net.outside));
        await leaveWarp();
        await refreshWarp();
      },
      L('WARP 账户已注销', 'WARP account deleted'),
    );
    if (!ok) return;
    forget(`exit:${x.id}`);
    void navigate('/network', { replace: true });
  };
  const upgrade = (license: string) => {
    if (license.length < 26) return L('许可证长度不足', 'The license is too short');
    void act(
      'warp',
      async () => {
        await enterLicense(license);
        await refreshWarp();
      },
      L('已升级到 WARP+', 'Upgraded to WARP+'),
    );
    return undefined;
  };
  if (!account) return null;
  return (
    <>
      <Does name={L('账户', 'Account')} note={device && (plus ? 'WARP+' : L('免费版', 'Free'))}>
        {!plus && <Act opens="plus">{L('升级到 WARP+', 'Upgrade to WARP+')}</Act>}
        <Act onPress={() => setOpen(!open)}>{open ? L('收起', 'Hide') : L('详情', 'Details')}</Act>
      </Does>
      <Slot
        of="plus"
        label={L('升级到 WARP+', 'Upgrade to WARP+')}
        choices={[{ input: 'text', hint: L('WARP+ 许可证', 'WARP+ license'), run: upgrade }]}
      />
      {open && (
        <Inset aria-busy={isFetching}>
          {error && <Note bad>{L('Cloudflare 无响应', 'Cloudflare isn’t responding')}</Note>}
          {device && (
            <>
              <Line
                name={L('设备', 'Device')}
                value={[device.name, device.model].filter(Boolean).join(L('，', ', '))}
              />
              {device.enabled === false && (
                <Note bad>{L('设备已停用', 'This device is disabled')}</Note>
              )}
              {(quota > 0 || more > 0) && (
                <Line
                  name={L('WARP+ 流量', 'WARP+ data')}
                  value={L(
                    `已用 ${amount(usage)}，共 ${amount(quota || more)}`,
                    `${amount(usage)} of ${amount(quota || more)} used`,
                  )}
                />
              )}
            </>
          )}
          <Held name={L('设备 ID', 'Device ID')} value={account.device_id} />
          <Held name={L('许可证', 'License')} value={account.license_key} />
          <Held name={L('访问令牌', 'Access token')} value={account.access_token} />
          <Acts>
            <Act opens="leave" tone="bad">
              {L('注销账户', 'Delete account')}
            </Act>
          </Acts>
          <Slot
            of="leave"
            label={L('注销账户', 'Delete account')}
            choices={[
              {
                label: L('注销并删除出站', 'Delete the account and this outbound'),
                tone: 'bad',
                run: () => void leave(),
              },
              { note: L('此操作无法撤销', 'This can’t be undone') },
            ]}
          />
        </Inset>
      )}
    </>
  );
}

const DAYS = [1, 7, 30];
/** How often the server signs up again for a fresh address, in days. */
function Rotation() {
  const { data } = useSettings();
  const now = Number(data?.warpUpdateInterval ?? 0);
  const every = (n: number) =>
    n
      ? L(n === 1 ? '每天' : `每 ${n}${NB}天`, n === 1 ? 'Every day' : `Every ${n} days`)
      : L('关闭', 'Off');
  const pick = (n: number) =>
    void act(
      'warp',
      async () => {
        await rotateWarp(n);
        await queryClient.invalidateQueries({ queryKey: ['settings', 'all'] });
      },
      n
        ? L(`IP 更换周期：${every(n)}`, `IP rotation: ${every(n).toLowerCase()}`)
        : L('已关闭自动更换 IP', 'IP rotation turned off'),
    );
  if (!data) return null;
  const choices: Choice[] = [
    ...[0, ...new Set([...DAYS, now].filter(Boolean))].map((n) => ({
      label: every(n),
      on: n === now,
      run: () => pick(n),
    })),
    {
      input: 'number',
      hint: L('天数', 'Days'),
      unit: L('天', 'days'),
      run: (text) => {
        const n = Math.round(Number(text));
        if (!(n > 0)) return L('必须大于 0', 'Must be more than 0');
        pick(n);
        return undefined;
      },
    },
  ];
  return (
    <>
      <Does name={L('自动更换 IP', 'Rotate IP automatically')}>
        <Word opens="rotate" dim={!now}>
          {every(now)}
        </Word>
      </Does>
      <Slot of="rotate" label={L('更换周期', 'Rotation interval')} choices={choices} />
    </>
  );
}

export function Warp({ sheet, x, net }: { sheet: Sheet<ExitDoc>; x: Exit } & Pick<Scene, 'net'>) {
  const press = usePress();
  const { data: account, isPending } = useWarp();
  const busy = view.use((now) => now.busy === 'ip');
  const masque = sheet.now.v.protocol === 'masque';
  const swap = (change: (raw: Outbound) => Outbound, text: string) =>
    press(
      'ip',
      (doc) => {
        const all = outboundsIn(doc.xray);
        const i = placeIn(doc, x.id);
        all[i] = change(all[i]);
      },
      text,
    );
  const done = L(
    'IP 已更换，几秒后可通过测试查看',
    'The IP was changed. Run a test in a few seconds to see it.',
  );
  const fresh = async () => {
    if (!masque) {
      const { ok, ...answer } = await act('ip', newWarpIp, done);
      if (ok && 'result' in answer && answer.result) {
        tell(
          L(
            'IP 已更换，但 WARP+ 未能恢复，请稍后重新填写许可证',
            'The IP was changed, but WARP+ couldn’t be restored. Enter the license again later.',
          ),
        );
      }
      return;
    }
    const made = await act('ip', warpOverMasque);
    if (!made.ok) return;
    const { settings, streamSettings } = made.result;
    const warp = getIn(streamSettings, 'masqueSettings.warp');
    await swap(
      (raw) => ({
        ...raw,
        settings: { ...(raw.settings as Json), ...(settings as Json) },
        streamSettings: {
          ...(raw.streamSettings as Json),
          masqueSettings: { ...(getIn(raw, 'streamSettings.masqueSettings') as Json), warp },
        },
      }),
      done,
    );
  };
  const join = async () => {
    const made = await act('ip', joinWarp);
    if (!made.ok) return;
    await swap((raw) => warpInto(raw, made.result), L('已注册新账户', 'New account registered'));
  };
  if (isPending) return null;
  return (
    <Spec title="WARP">
      {!masque && <Account x={x} net={net} />}
      {!masque && !account ? (
        <Does
          name={L('账户', 'Account')}
          note={L(
            '面板中没有该出站的账户，无法更换 IP',
            'The panel has no account for this outbound, so the IP can’t be changed',
          )}
        >
          <Act off={busy} onPress={() => void join()}>
            {busy ? L('注册中…', 'Registering…') : L('注册', 'Register')}
          </Act>
        </Does>
      ) : (
        <Does name="IP" note={L('通过“测试”查看当前 IP', 'Use “Test” to see the current IP')}>
          <Act off={busy} onPress={() => void fresh()}>
            {busy ? L('更换中…', 'Changing…') : L('更换', 'Change')}
          </Act>
        </Does>
      )}
      {!masque && account && <Rotation />}
      <Line name={L('连接方式', 'Connection')} value={masque ? 'MASQUE' : 'WireGuard'} />
    </Spec>
  );
}

/* ── VPNs you subscribe to ────────────────────────── */
const SIGN_IN: Record<VendorId, Rows> = {
  nord: [
    [
      'how',
      'pick',
      ['登录方式', 'Sign-in method'],
      'token',
      null,
      [
        ['token', ['访问令牌', 'Access token']],
        ['key', ['NordLynx 私钥', 'NordLynx private key']],
      ],
    ],
    [
      'token',
      'secret',
      ['访问令牌', 'Access token'],
      '',
      [
        '在 NordVPN 账户页的“手动设置”中生成',
        'Generated under “Set up manually” in your Nord Account',
      ],
      ['必填', 'Required'],
      ['how', (v: string) => v !== 'key'],
    ],
    [
      'key',
      'secret',
      ['NordLynx 私钥', 'NordLynx private key'],
      '',
      null,
      ['必填', 'Required'],
      ['how', (v: string) => v === 'key'],
    ],
  ],
  pia: [
    ['username', 'text', ['用户名', 'Username'], '', null, ['p1234567', 'p1234567']],
    ['password', 'secret', ['密码', 'Password'], '', null, ['必填', 'Required']],
    [
      'remember',
      'sw',
      ['记住密码并自动续期', 'Remember the password and renew automatically'],
      false,
      [
        '登录有效期 24 小时，密码加密保存',
        'Sign-ins last 24 hours. The password is stored encrypted.',
      ],
    ],
  ],
};
export function SignInTo({ id }: { id: VendorId }) {
  const { sheet } = useBlank<SignIn & { how: string }>({ how: 'token' }, `signin-${id}`);
  const busy = view.use((now) => now.busy === 'signin');
  const { how, ...typed } = sheet.now;
  const ready =
    id === 'pia' ? typed.username && typed.password : how === 'key' ? typed.key : typed.token;
  const go = () =>
    act(
      'signin',
      async () => {
        await VENDORS[id].signIn(
          id === 'nord' ? (how === 'key' ? { key: typed.key } : { token: typed.token }) : typed,
        );
        await refreshVendor(id);
      },
      L(`已登录 ${VENDORS[id].name}`, `Signed in to ${VENDORS[id].name}`),
    );
  return (
    <>
      <Form sheet={sheet as Sheet} rows={SIGN_IN[id]} />
      <Acts>
        <Act off={busy || !ready} onPress={() => void go()}>
          {busy ? L('登录中…', 'Signing in…') : L('登录', 'Sign in')}
        </Act>
      </Acts>
    </>
  );
}

const short = (name: string) => name.replace(/\.nordvpn\.com$/, '');
const saying = (s: Server) =>
  s.load === undefined
    ? short(s.name)
    : L(`${short(s.name)}，负载 ${s.load}%`, `${short(s.name)}, ${s.load}% load`);
/** A country, a city where there are several, and the machine itself. */
export function Servers({
  id,
  now,
  pick,
}: {
  id: VendorId;
  /** The tag of the one in use or chosen. */
  now?: string;
  pick: (server: Server) => void;
}) {
  const [country, setCountry] = useState('');
  const [area, setArea] = useState('');
  const { data: lands = [], isPending, error } = useCountries(id, true);
  const { data: all = [], isFetching, error: lost } = useServersIn(id, country);
  const areas = [...new Map(all.filter((s) => s.area).map((s) => [s.area, s.areaName])).entries()];
  const here = all.filter((s) => !area || s.area === area);
  const chosen = all.find((s) => s.tag === now);
  if (error) {
    return (
      <Note bad>{L(`${VENDORS[id].name} 无响应`, `${VENDORS[id].name} isn’t responding`)}</Note>
    );
  }
  const servers = (): Choice[] => [
    ...(here.length > 12 ? [{ filter: L('搜索服务器', 'Search servers') }] : []),
    ...(here[0]?.load === undefined
      ? []
      : [{ label: L('负载最低', 'Lowest load'), run: () => pick(here[0]) }]),
    ...here.map((s) => ({ label: saying(s), on: s.tag === now, run: () => pick(s) })),
  ];
  const landed = lands.find((c) => c.id === country);
  return (
    <>
      <Does name={L('国家', 'Country')}>
        <Word opens="land" dim={!landed}>
          {landed
            ? countryName(landed.code)
            : isPending
              ? L('加载中…', 'Loading…')
              : L('请选择', 'Select')}
        </Word>
      </Does>
      <Slot
        of="land"
        label={L('国家', 'Country')}
        choices={() => [
          { filter: L('搜索国家', 'Search countries') },
          ...lands.map((c) => ({
            label: c.name,
            find: `${c.name} ${c.code}`,
            on: c.id === country,
            run: () => {
              setCountry(c.id);
              setArea('');
              // Where it says how busy each one is, the emptiest is the one to start with.
              view.set({ open: '' });
            },
          })),
        ]}
      />
      {country && areas.length > 1 && (
        <>
          <Does name={L('城市', 'City')}>
            <Word opens="area" dim={!area}>
              {area ? new Map(areas).get(area) : L('不限', 'Any')}
            </Word>
          </Does>
          <Slot
            of="area"
            label={L('城市', 'City')}
            choices={[
              { label: L('不限', 'Any'), on: !area, run: () => setArea('') },
              ...areas.map(([key, name]) => ({
                label: name,
                on: key === area,
                run: () => setArea(key),
              })),
            ]}
          />
        </>
      )}
      {country && (
        <>
          <Does
            name={L('服务器', 'Server')}
            note={
              isFetching
                ? L('加载中…', 'Loading…')
                : L(`共 ${here.length}${NB}台`, count(here.length, 'server'))
            }
          >
            {here.length > 0 && (
              <Word opens="spot" dim={!chosen}>
                {chosen ? short(chosen.name) : L('请选择', 'Select')}
              </Word>
            )}
          </Does>
          {lost && <Note bad>{L('服务器列表加载失败', 'Couldn’t load the servers')}</Note>}
          <Slot of="spot" label={L('服务器', 'Server')} choices={servers} />
        </>
      )}
    </>
  );
}

/** Signed in or not, the exit itself goes on working; only changing it needs the account. */
export function Vpn({ sheet, id }: { sheet: Sheet<ExitDoc>; id: VendorId }) {
  const { data: who, isPending } = useMembership(id);
  const busy = view.use((now) => now.busy === 'vendor');
  const vendor = VENDORS[id];
  const { v, beside } = sheet.now;
  const host = String(beside.piaHostname ?? v.tag.replace(/^(nord|pia)-/, ''));
  /** Lands in the draft like anything typed, so it is applied, or let go, with the rest. */
  const take = (find: () => Promise<Outbound>) =>
    act('vendor', async () => {
      const raw = await find();
      const { v: next, beside: more } = docOf(raw);
      sheet.edit('vendor', (doc: ExitDoc) => ({
        beside: { ...doc.beside, ...more },
        v: {
          ...doc.v,
          tag: makerOf(rawOf(doc)) === id && raw.tag ? String(raw.tag) : doc.v.tag,
          settings: next.settings,
        },
      }));
    });
  const leave = () =>
    act(
      'signoff',
      async () => {
        await vendor.signOut();
        await refreshVendor(id);
      },
      L(
        `已退出 ${vendor.name}，出站仍可使用`,
        `Signed out of ${vendor.name}. The outbound still works.`,
      ),
    );
  if (isPending) return null;
  if (!who) {
    return (
      <Spec title={vendor.name}>
        <Note>
          {L(
            '未登录，登录后才能更换服务器或密钥',
            'Not signed in. Sign in to change the server or key.',
          )}
        </Note>
        <SignInTo id={id} />
      </Spec>
    );
  }
  return (
    <Spec title={vendor.name}>
      <Line name={L('当前服务器', 'Current server')} value={breakable(short(host))} />
      <Servers id={id} now={v.tag} pick={(server) => void take(() => vendor.exit(server))} />
      <Does name={L('登录状态', 'Sign-in')} note={who.name || L('已登录', 'Signed in')}>
        <Act opens="signoff">{L('退出登录', 'Sign out')}</Act>
      </Does>
      <Slot
        of="signoff"
        label={L('退出登录', 'Sign out')}
        choices={[
          { label: L('退出', 'Sign out'), tone: 'bad', run: () => void leave() },
          {
            note: L(
              '出站不受影响，更换服务器或密钥时需重新登录',
              'The outbound keeps working. Changing its server or key requires signing in again.',
            ),
          },
        ]}
      />
      {who.renews !== undefined && (
        <div className="row">
          <span>
            {L('自动续期', 'Renew automatically')}
            <small>
              {who.renews
                ? L('关闭后需重新登录才能开启', 'Turning it back on requires a new sign-in')
                : L('可在重新登录时开启', 'Can be turned on when signing in')}
            </small>
          </span>
          <Toggle
            label={L('自动续期', 'Renew automatically')}
            on={who.renews}
            off={!who.renews}
            onChange={() =>
              void act(
                'signoff',
                async () => {
                  await stopRenewal();
                  await refreshVendor(id);
                },
                L(
                  '已关闭自动续期，并删除保存的密码',
                  'Automatic renewal is off, and the saved password was deleted',
                ),
              )
            }
          />
        </div>
      )}
      <Acts>
        <Act off={busy} onPress={() => void take(() => vendor.rekey(rawOf(sheet.now)))}>
          {busy ? L('更换中…', 'Changing…') : L('重新生成密钥', 'Generate new key')}
        </Act>
      </Acts>
    </Spec>
  );
}
