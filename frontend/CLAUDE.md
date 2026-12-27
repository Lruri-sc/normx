# frontend/CLAUDE.md

Frontend agent guide, the short version. Full detail: `frontend/README.md`.

## What this is
React 19 + React Aria (unstyled) + Vite 8 + TypeScript. The Vite config is
`vite.config.js` (plain JS). Three bundles, each emitted into
`internal/web/dist/` and embedded into the Go binary:
- `index.html` — the panel (entry `src/main.tsx`; react-router under `/panel`,
  pages listed in `src/app/routes.tsx`).
- `login.html` — sign-in + 2FA (`src/entries/login.tsx`).
- `subpage.html` — public subscription page (`src/entries/subpage.tsx`).
The `@` import alias maps to `src/`.

The interface is `src/app/`: `pages/` (one file per page, its parts in a folder
of the same name), `data/` (what a page reads, checks and saves; no markup),
`ui/` (what pages are made of) and `ui/css/`.

## Data flow
- Server state via TanStack Query (`src/api/`, keys in `src/api/queryKeys.ts`);
  invalidate on mutation. WebSocket pushes feed the cache
  (`src/api/websocketBridge.ts`).
- Edits are drafts in a sheet (`src/app/ui/sheet.ts`), applied together from the
  bar at the bottom. A form is a table of rows (`src/app/ui/form.tsx`).
- Requests go through `get`/`post`/`json`/`act` in `src/app/api.ts`, which sits
  on `HttpUtil` in `src/utils/index.ts`.
- Zod (`src/schemas/`) is the single source of truth for the xray config model.
  Infer types with `z.infer`. Go-side types are mirrored into `src/generated/`
  by `npm run gen:zod` (`go run ./tools/openapigen`) — do not hand-edit that
  folder (every file is marked `DO NOT EDIT`).
- xray domain logic (links, defaults, form<->wire adapters) is pure functions in
  `src/lib/xray/`.

## Rules
- No component library beyond React Aria's `Button`, `Link`, `Switch` and
  `ToggleButton`; no Tailwind, no CSS-in-JS.
- No dialogs, overlays or popovers. A choice unfolds in place
  (`ui/choose.tsx`, `ui/unfold.tsx`); anything bigger is a page with an address.
- Type sizes, spacing and colours come from the variables in
  `src/app/ui/css/base.css`. Every colour works in light and dark.
- Every string is `L('中文', 'English')` or a `[Chinese, English]` pair, written
  where it is used. Do not add keys to `internal/web/translation/` for the
  interface: those files are the server's own words.
- A server message that should read well needs a pattern in `src/app/said.ts`
  and a real message for it in `CASES` in `src/test/app-said.test.ts`.
- Function components + hooks only; no class components.
- Comments in committed TS/TSX: 2 lines MAX per comment block, spent on the
  *why* a name cannot hold (same rule as root CLAUDE.md). HTML comments are fine.
- TS strict; oxlint's `typescript/no-explicit-any` is an error.
- New `g.POST`/`g.GET` route => add it to `src/pages/api-docs/endpoints.ts`,
  then `npm run gen`.
- Vite is pinned to an exact version (no `^`) — bump deliberately, then verify
  `npm run dev` AND `npm run build`.

## Adding a page
1. `src/app/pages/<page>.tsx`.
2. Add it to `routes` in `src/app/routes.tsx`.
   `src/test/navigation-contract.test.tsx` finds links that lead nowhere.
Only a bundle of its own (like login/subpage) needs a new `.html` +
`src/entries/*` + `rollupOptions.input` (in `vite.config.js`) + a Go controller
route.

## Commands
- `npm run dev` (HMR on :5173, proxies to the Go panel on :2053 — start Go first).
- `npm run typecheck` / `npm run lint` / `npm run format:check` / `npm test` /
  `npm run build`.
- `npm run gen` = `gen:zod` (Go → `src/generated/`) + `gen:api`
  (`build-openapi.mjs` → `public/openapi.json`).
- After `npm run build`, RESTART `go run .` (see the XUI_DEBUG gotcha in root
  CLAUDE.md) before checking the panel.
