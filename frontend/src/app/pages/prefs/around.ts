import { withBasePath } from '@/api/http-init';
import { keys } from '@/api/queryKeys';
import { useNetworkInterfaces } from '@/api/queries/useNetworkInterfaces';
import { queryClient } from '@/queryClient';

import { act, post } from '../../api';
import { useCoreSheet } from '../../data/core';
import { useDefaults } from '../../data/nodes';
import { useDoors } from '../../data/people';
import { entryName } from '../../data/protocols';
import { settingSheet, useSettingsSheet } from '../../data/settings';
import { useTokens } from '../../data/tokens';
import { copy } from '../../ui/copy';
import { setSpeedUnit, taste } from '../../ui/format';
import type { SpeedUnit } from '../../ui/format';
import { L, setLang, useLang } from '../../ui/lang';
import type { Lang } from '../../ui/lang';
import { either } from '../../ui/lens';
import { drawing, setDrawing } from '../../ui/pens';
import type { Drawing } from '../../ui/pens';
import { still } from '../../ui/sheet';
import type { Sheet } from '../../ui/sheet';
import { look, setMode } from '../../ui/theme';
import type { Mode } from '../../ui/theme';
import { ACCESS } from './access';
import { ACCOUNT } from './account';
import { CORE_LENSES, coreSheet } from './core';
import { kernel } from './kernel';
import { NOTIFY } from './notify';
import { BACKUP, dev, LIVE, LOOK, SERVERS } from './rest';
import { SUB } from './sub';
import type { Around, Category } from './types';
import { useWays } from './ways';

/** In the order they are listed. */
export const CATEGORIES = [
  ACCESS,
  ACCOUNT,
  NOTIFY,
  SUB,
  kernel(),
  SERVERS,
  BACKUP,
  LOOK,
  dev(),
].map(({ id, name }) => ({ id, name }));

/** Rows that take effect the moment they are pressed, with nothing to apply afterwards. */
function useLive(): Sheet {
  const now = {
    mode: look.use((s) => s.mode),
    unit: taste.use((s) => s.unit),
    chart: drawing.use((s) => s.now),
    lang: useLang(),
    devChannelEnable: Boolean(useDefaults().devChannelEnable),
  };
  const set: Record<string, (value: unknown) => void> = {
    mode: (value) => setMode(value as Mode),
    unit: (value) => setSpeedUnit(value as SpeedUnit),
    chart: (value) => setDrawing(value as Drawing),
    lang: (value) => setLang(value as Lang),
    devChannelEnable: (value) =>
      void act('channel', async () => {
        await post('/server/setUpdateChannel', { dev: Boolean(value) });
        await queryClient.invalidateQueries({ queryKey: keys.settings.defaults() });
      }),
  };
  return { ...still(now), id: 'live', put: (key, value) => set[key](value) };
}

/** Where an AI assistant finds this panel. */
const mcpAt = () => `${window.location.origin}${withBasePath('/panel/api/mcp')}`;

export interface Board {
  around: Around;
  all: Category[];
}
/** Every row of the settings, with what it needs from the rest of the panel. `at` is the
 *  category on show, or '' when only the rows themselves are wanted. */
export function useBoard(at: string): Board | null {
  const live = useLive();
  const settings = useSettingsSheet();
  const core = useCoreSheet();
  const ways = useWays();
  const { doors } = useDoors();
  const { data: network } = useNetworkInterfaces(at === 'access');
  const { data: tokens } = useTokens(at === 'dev');
  if (!settings || (at === 'core' && !core)) return null;
  const mine = either(
    (key) => key in CORE_LENSES,
    core ? coreSheet(core) : still({}),
    settingSheet(settings),
  );
  const sheet = either((key) => LIVE.includes(key), live, mine);
  const kept = String(settings.get('networkTrafficInterface') ?? '');
  const names = (network?.interfaces ?? []).map((one) => one.name);
  const cards = [...new Set([...names, ...(kept ? [kept] : [])])];
  return {
    around: {
      sheet,
      ways,
      cards: cards.map((name) => [name, [name, name]]),
      doors: doors.map((d) => [d.tag ?? '', [entryName(d), entryName(d)]]),
    },
    all: [
      ACCESS,
      ACCOUNT,
      NOTIFY,
      SUB,
      kernel(core?.now.xray),
      SERVERS,
      BACKUP,
      LOOK,
      dev(
        tokens?.length,
        sheet.get('mcpEnable')
          ? { at: mcpAt(), copy: () => void copy(mcpAt(), L('已复制地址', 'Address copied')) }
          : undefined,
      ),
    ],
  };
}
