import type { ReactNode } from 'react';

import { act } from '../api';
import { startCore } from '../data/server';
import { L } from '../ui/lang';
import { Btn, Note } from '../ui/parts';
import { view } from '../ui/view';

/** The one thing to do about an Xray that isn’t running. */
export function StartCore({ children }: { children: ReactNode }) {
  const busy = view.use((now) => now.busy === 'core');
  return (
    <Btn main onPress={() => act('core', startCore, L('Xray 已启动', 'Xray started'))}>
      {busy ? L('启动中…', 'Starting…') : children}
    </Btn>
  );
}

/** Why Xray quit: in its own words, or in ours when the system gave it no time for any. */
export function LastWords({ error }: { error?: string }) {
  if (!error) return null;
  return error.startsWith('signal: killed') ? (
    <Note bad>
      {L('进程被系统终止，可能是内存不足', 'Terminated by the system, possibly out of memory')}
    </Note>
  ) : (
    <p className="mono bad">{error}</p>
  );
}
