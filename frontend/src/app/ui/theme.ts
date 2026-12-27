import { choice, store } from './store';

export type Mode = 'light' | 'dark' | 'system';
const kept = choice<Mode>('theme-mode', ['system', 'light', 'dark']);
const dark = matchMedia('(prefers-color-scheme: dark)');
export const look = store<{ mode: Mode }>({ mode: kept.read() });

function paint() {
  const { mode } = look.get();
  const now = mode === 'system' ? (dark.matches ? 'dark' : 'light') : mode;
  document.documentElement.dataset.mode = now;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', now === 'dark' ? '#000000' : '#ffffff');
}
export function setMode(mode: Mode) {
  kept.write(mode);
  look.set({ mode });
}
export const isDark = () => document.documentElement.dataset.mode === 'dark';
/** The other look. Choosing what the device uses anyway goes back to following it. */
export function flipLook() {
  const next = !isDark();
  setMode(next === dark.matches ? 'system' : next ? 'dark' : 'light');
}
export function startTheme() {
  paint();
  look.on(paint);
  dark.addEventListener('change', paint);
}
