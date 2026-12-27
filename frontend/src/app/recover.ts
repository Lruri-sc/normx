/** A tab left open across an update asks for files that are gone: reload once, never in a loop. */
export function recoverFromUpdates(entry: string) {
  const key = `xui:chunk-recovery:${window.X_UI_BASE_PATH || '/'}:${entry}`;
  let committed = false;
  window.addEventListener('vite:preloadError', (event) => {
    if (committed) return;
    try {
      if (sessionStorage.getItem(key) !== null) return;
      sessionStorage.setItem(key, '1');
    } catch {
      return;
    }
    committed = true;
    event.preventDefault();
    window.location.reload();
  });
}
