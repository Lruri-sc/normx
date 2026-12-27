import { buildSubApps, resolveSubStatus } from '@/lib/sub/sub-page-model';
import type { SubApp, SubStatus } from '@/lib/sub/sub-page-model';
import { sanitizeSupportUrl } from '@/lib/sub/support-url';
import { amneziawgConfigFromLink, wireguardConfigFromLink } from '@/lib/xray/inbound-link';

import { describeLink } from './links';

export type Device = 'ios' | 'android' | 'pc';
/** An iPad calls itself a Mac; only the touch screen gives it away. */
export function deviceOf(agent: string, touches: number): Device {
  if (/iphone|ipad|ipod/i.test(agent) || (/macintosh/i.test(agent) && touches > 1)) return 'ios';
  return /android/i.test(agent) ? 'android' : 'pc';
}

/** Where each app is given out by its own makers. One that is in no store has no entry. */
const STORES: Record<'ios' | 'android', Record<string, string>> = {
  ios: {
    Shadowrocket: 'https://apps.apple.com/app/id932747118',
    Streisand: 'https://apps.apple.com/app/id6450534064',
    V2Box: 'https://apps.apple.com/app/id6446814690',
    Happ: 'https://apps.apple.com/app/id6504287215',
    Incy: 'https://apps.apple.com/app/id6756943388',
  },
  android: {
    V2Box: 'https://play.google.com/store/apps/details?id=dev.hexasoftware.v2box',
    V2RayNG: 'https://github.com/2dust/v2rayNG/releases',
    V2RayTun: 'https://play.google.com/store/apps/details?id=com.v2raytun.android',
    Happ: 'https://github.com/Happ-proxy/happ-android/releases',
    Incy: 'https://play.google.com/store/apps/details?id=llc.itdev.incy',
  },
};
export interface App extends SubApp {
  store?: string;
}

export interface Way {
  id: string;
  name: string;
  note: string;
  link: string;
  /** Tunnels are set up from a file of their own as well. */
  conf?: string;
}

export interface Guest {
  title: string;
  names: string[];
  state: SubStatus;
  online: boolean;
  total: number;
  used: number;
  down: number;
  up: number;
  /** Milliseconds; 0 never ends, below 0 is a term that starts with the first connection. */
  until: number;
  seen: number;
  news: string;
  support: string;
  /** Hours between two refreshes by the app. */
  every: number;
  /** The format this page was opened as, or the usual one. */
  link: string;
  usual: string;
  json: string;
  clash: string;
  apps: Record<'ios' | 'android', App[]>;
  ways: Way[];
}

const tunnel = (link: string, name: string) =>
  /^(wireguard|wg):\/\//.test(link)
    ? wireguardConfigFromLink(link, name)
    : link.startsWith('vpn://')
      ? amneziawgConfigFromLink(link)
      : '';

export function guestOf(data: SubPageData, now: number): Guest {
  const { subUrl = '', subJsonUrl = '', subClashUrl = '', subTitle = '', sId = '' } = data;
  const [down, up, total] = [data.downloadByte, data.uploadByte, data.totalByte].map(
    (n) => Number(n) || 0,
  );
  const used = down + up;
  const until = (data.firstUseTerm ? -data.firstUseTerm : Number(data.expire) || 0) * 1000;
  const emails = data.emails ?? [];
  const apps = buildSubApps({ subUrl, sId, subTitle });
  const stored = (on: 'ios' | 'android') =>
    apps[on].map((app): App => ({ ...app, store: STORES[on][app.name] }));
  return {
    title: subTitle,
    names: [...new Set(emails.filter(Boolean))],
    state: resolveSubStatus(
      { enabled: Boolean(data.enabled), usedByte: used, totalByte: total, expireMs: until },
      now,
    ),
    online: Boolean(data.isOnline),
    total,
    used,
    down,
    up,
    until,
    seen: Number(data.lastOnline) || 0,
    news: data.announce ?? '',
    support: sanitizeSupportUrl(data.subSupportUrl ?? ''),
    every: Number(data.subUpdates) || 0,
    link: { raw: '', json: subJsonUrl, clash: subClashUrl }[data.subFormat ?? 'raw'] || subUrl,
    usual: subUrl,
    json: subJsonUrl,
    clash: subClashUrl,
    apps: { ios: stored('ios'), android: stored('android') },
    ways: (data.links ?? []).map((link, i) => {
      const { name, note } = describeLink(link, emails[i] ?? '', i, data.linkRemarks?.[i]);
      return { id: `way-${i}`, name, note, link, conf: tunnel(link, name) || undefined };
    }),
  };
}
