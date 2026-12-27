import { hush, view } from './view';

/** What was just done, and sometimes a way to take it back. */
export function Toast() {
  const toast = view.use((now) => now.toast);
  return (
    <div role="status" aria-live="polite">
      {toast && (
        <div className="toast" key={toast.id}>
          <span>{toast.text}</span>
          {toast.act && (
            <button
              type="button"
              onClick={() => {
                hush();
                toast.run?.();
              }}
            >
              {toast.act}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
