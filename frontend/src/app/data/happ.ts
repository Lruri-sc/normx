import {
  buildHappPresetDeeplink,
  findAppliedHappPreset,
  HAPP_PRESETS,
} from '@/lib/settings/happ-presets';
import {
  buildHappRoutingDeeplink,
  loadHappRouting,
  parseHappRoutingJson,
  parseHappRoutingList,
} from '@/lib/settings/happ-routing';
import type { HappRoutingListKey } from '@/lib/settings/happ-routing';

import type { Option } from '../ui/form';
import type { Pair } from '../ui/lang';
import { same } from '../ui/path';
import type { Lens, Lenses } from '../ui/sheet';
import { textOf } from './settings-check';
import type { Settings } from './settings-check';

const KEY = 'subRoutingRules';
const rules = (s: Settings) => textOf(s, KEY);
const withRules = (s: Settings, text: string): Settings => ({ ...s, [KEY]: text });
const profile = (s: Settings) => {
  const all = loadHappRouting(rules(s));
  return all.success ? all : null;
};
const FRESH = loadHappRouting('');
/** Nothing in it that was not there to begin with is the same as no rules at all. */
const packed = (s: Settings, next: Parameters<typeof buildHappRoutingDeeplink>[0]) => {
  if (FRESH.success && same(next, FRESH.profile)) return withRules(s, '');
  const { mode } = profile(s) ?? { mode: 'onadd' as const };
  return withRules(s, buildHappRoutingDeeplink(next, mode));
};

const NAMES: Record<(typeof HAPP_PRESETS)[number], Pair> = {
  'china-direct': ['中国网站直连', 'Direct for China'],
  'iran-bypass': ['伊朗网站直连', 'Direct for Iran'],
  'russia-bypass': ['俄罗斯网站直连', 'Direct for Russia'],
  'lan-bypass': ['仅局域网直连', 'Direct for the local network only'],
  global: ['全部代理', 'Proxy everything'],
  off: ['关闭客户端内置路由', 'Turn off the client’s own routing'],
};
export const PRESETS: Option[] = [...Object.entries(NAMES), ['', ['自定义', 'Custom']] as const];
/** Whether the lists can be shown: not while the rules live elsewhere or are switched off. */
export const isReadable = (text: string) => loadHappRouting(text).success;
const LISTS: readonly HappRoutingListKey[] = [
  'DirectSites',
  'DirectIp',
  'ProxySites',
  'ProxyIp',
  'BlockSites',
  'BlockIp',
];
const listed = (key: HappRoutingListKey): Lens => ({
  get: (s: Settings) => (profile(s)?.profile[key] ?? []).join('\n'),
  set(s: Settings, value): Settings {
    const now = profile(s);
    if (!now) return s;
    return packed(s, { ...now.profile, [key]: parseHappRoutingList(String(value ?? '')) });
  },
});

/** Happ keeps its rules as a link with everything encoded in it; these are what is inside. */
export const HAPP_LENSES: Lenses = {
  'subRoutingRules.preset': {
    get: (s: Settings) => findAppliedHappPreset(rules(s)).preset ?? '',
    set(s: Settings, value): Settings {
      const { includeAdblock } = findAppliedHappPreset(rules(s));
      return withRules(s, value ? buildHappPresetDeeplink(String(value), includeAdblock) : '');
    },
    // Not whether ads are blocked: that goes along to the next set.
    clears: ['subRoutingRules.text', ...LISTS.map((key) => `subRoutingRules.${key}`)],
  },
  'subRoutingRules.ads': {
    get: (s: Settings) => findAppliedHappPreset(rules(s)).includeAdblock,
    set(s: Settings, on): Settings {
      const { preset } = findAppliedHappPreset(rules(s));
      return preset ? withRules(s, buildHappPresetDeeplink(preset, Boolean(on))) : s;
    },
  },
  ...Object.fromEntries(LISTS.map((key) => [`subRoutingRules.${key}`, listed(key)])),
  /** Read as JSON, whatever it is kept as. */
  'subRoutingRules.text': {
    get(s: Settings) {
      const text = rules(s);
      const now = text.startsWith('happ://') ? profile(s) : null;
      return now ? JSON.stringify(now.profile, null, 2) : text;
    },
    set(s: Settings, value): Settings {
      const text = String(value ?? '').trim();
      const next = rules(s).startsWith('{') ? null : parseHappRoutingJson(text);
      return next ? packed(s, next) : withRules(s, text);
    },
  },
};
