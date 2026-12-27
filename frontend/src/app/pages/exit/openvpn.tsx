import { useRef } from 'react';
import { useQuery } from '@tanstack/react-query';

import { MAX_OPENVPN_PROFILE_BYTES } from '@/schemas/protocols/outbound/openvpn';

import { act, why } from '../../api';
import { useCore } from '../../data/core';
import { inspect, reconnect, useTunnel } from '../../data/exit/load';
import type { Profile, TunnelState } from '../../data/exit/load';
import type { ExitDoc } from '../../data/exit/model';
import { placeOf, profileTrouble, tunnelTrouble } from '../../data/exit/tunnel';
import type { Exit } from '../../data/exits';
import { Folds, Form } from '../../ui/form';
import { count, join, L, NB } from '../../ui/lang';
import type { Pair } from '../../ui/lang';
import { T } from '../../ui/lang';
import { Act, Acts, Does, Note, Spec } from '../../ui/parts';
import { inside } from '../../ui/sheet';
import type { Sheet } from '../../ui/sheet';
import { useSettled } from '../../ui/settled';
import { tell, view } from '../../ui/view';
import { loose } from '../entry/scene';
import { OPENVPN, OPENVPN_MORE } from './rows';

const STATES: Record<TunnelState, Pair> = {
  disabled: ['已停用', 'Disabled'],
  notApplied: ['未应用', 'Not applied'],
  connecting: ['连接中', 'Connecting'],
  connected: ['已连接', 'Connected'],
  reconnecting: ['重新连接中', 'Reconnecting'],
  error: ['连接失败', 'Connection failed'],
};

function Verdict({ profile }: { profile: Profile }) {
  const text = useSettled(profile.profile, 400);
  const username = useSettled(profile.username, 400);
  const password = useSettled(profile.password, 400);
  const serverName = useSettled(profile.serverName ?? '', 400);
  const asked = { profile: text, username, password, serverName: serverName || undefined };
  const { data, error, isFetching } = useQuery({
    queryKey: ['openvpn', 'inspect', asked],
    queryFn: () => inspect(asked),
    enabled: Boolean(text.trim()),
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  if (!text.trim()) return null;
  if (error) return <Note bad>{why(error)}</Note>;
  if (!data) return <Note>{isFetching ? L('检查中…', 'Checking…') : ''}</Note>;
  if (!data.validated) return <Note bad>{profileTrouble(data, text)}</Note>;
  const idle = data.entries.filter((e) => e.capability !== 'supported');
  return (
    <Note>
      {join(
        L('配置有效', 'The profile is valid'),
        idle.length > 0 &&
          L(
            `将忽略 ${idle.length}${NB}行不支持的内容：${idle.map(placeOf).join('、')}`,
            `${count(idle.length, 'unsupported line')} ignored: ${idle.map(placeOf).join(', ')}`,
          ),
      )}
    </Note>
  );
}

/** The profile and what goes with it. */
export function ProfileRows({ sheet }: { sheet: Sheet<ExitDoc> }) {
  const file = useRef<HTMLInputElement>(null);
  const own = inside(loose(sheet), 'v.settings') as unknown as Sheet;
  const read = async (picked: File) => {
    if (picked.size > MAX_OPENVPN_PROFILE_BYTES) {
      tell(L('文件过大，最大 128 KB', 'The file is too large. 128 KB at most.'));
      return;
    }
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await picked.arrayBuffer());
      own.put('profile', text);
    } catch {
      tell(L('不是文本文件', 'Not a text file'));
    }
  };
  return (
    <>
      <Form
        sheet={own}
        rows={[
          [
            'profile',
            'long',
            ['配置', 'Profile'],
            '',
            ['粘贴 .ovpn 文件的内容', 'Paste the contents of the .ovpn file'],
            ['client\nremote vpn.example.com 1194', 'client\nremote vpn.example.com 1194'],
          ],
        ]}
      />
      <Verdict profile={sheet.now.v.settings as unknown as Profile} />
      <Acts>
        <Act onPress={() => file.current?.click()}>
          {L('选择 .ovpn 文件', 'Choose an .ovpn file')}
        </Act>
      </Acts>
      <input
        ref={file}
        type="file"
        accept=".ovpn,.conf,text/plain,application/x-openvpn-profile"
        hidden
        onChange={(e) => {
          const [picked] = e.target.files ?? [];
          e.target.value = '';
          if (picked) void read(picked);
        }}
      />
      <Form sheet={own} rows={OPENVPN} />
      <Folds sheet={own} rows={OPENVPN_MORE} all={[...OPENVPN, ...OPENVPN_MORE]} />
    </>
  );
}

export function OpenVpn({ sheet, x }: { sheet: Sheet<ExitDoc>; x: Exit }) {
  const { data: core } = useCore();
  const tunnel = useTunnel(x.tag);
  const busy = view.use((now) => now.busy === 'tunnel');
  const off = Boolean(sheet.now.v.settings.disabled);
  const paused = x.raw.enabled === false || off;
  const state = paused ? 'disabled' : (tunnel?.state ?? 'connecting');
  const again = () => act('tunnel', () => reconnect(x.tag), L('重新连接中', 'Reconnecting'));
  return (
    <Spec title="OpenVPN">
      <Does
        name={L('状态', 'Status')}
        note={
          <>
            {T(STATES[state])}
            {!paused && tunnel?.error && L('：', ': ') + tunnelTrouble(tunnel.error)}
          </>
        }
      >
        {off ? (
          <Act onPress={() => sheet.put('v.settings.disabled', false)}>{L('启用', 'Enable')}</Act>
        ) : (
          !paused &&
          state !== 'notApplied' && (
            <Act off={busy} onPress={() => void again()}>
              {L('重新连接', 'Reconnect')}
            </Act>
          )
        )}
      </Does>
      {core?.openvpnEnabled === false && (
        <Note bad>
          {L(
            '本机未启用 OpenVPN，请移除环境变量 XUI_EXPERIMENTAL_OPENVPN 并重启面板',
            'OpenVPN is disabled on this server. Remove XUI_EXPERIMENTAL_OPENVPN and restart the panel.',
          )}
        </Note>
      )}
      <ProfileRows sheet={sheet} />
    </Spec>
  );
}
