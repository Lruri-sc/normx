import { useEffect } from 'react';
import type { ReactNode } from 'react';

import { L, setLang, useLang, zh } from '../ui/lang';
import { Act, Acts } from '../ui/parts';
import { flipLook, isDark, look } from '../ui/theme';
import { Toast } from '../ui/toast';

/** The language and the look, for a page outside the panel, where there are no settings to go to. */
export function Foot({ children }: { children?: ReactNode }) {
  useLang();
  look.use((now) => now.mode);
  return (
    <Acts foot>
      {children}
      <Act tone="dim" onPress={() => setLang(zh() ? 'en' : 'zh')}>
        {L('English', '中文')}
      </Act>
      <Act tone="dim" onPress={flipLook}>
        {isDark() ? L('浅色', 'Light') : L('深色', 'Dark')}
      </Act>
    </Acts>
  );
}

/** What a user sees: one narrow column. */
export function Solo({
  tab,
  acts,
  children,
}: {
  /** What the browser calls the page. */
  tab: string;
  acts?: ReactNode;
  children: ReactNode;
}) {
  useLang();
  useEffect(() => {
    document.title = tab;
  }, [tab]);
  return (
    <>
      <main className="solo guest">
        {children}
        <Foot>{acts}</Foot>
      </main>
      <div className="floats">
        <Toast />
      </div>
    </>
  );
}
