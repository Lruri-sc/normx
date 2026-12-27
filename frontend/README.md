# Frontend

React 19, React Aria, TanStack Query, Zod 4 and TypeScript, built with Vite 8.
Three bundles are built into `../internal/web/dist/` and embedded into the Go
binary with `embed.FS`:

| File | What it is | Starts in |
|---|---|---|
| `index.html` | The panel: every page under `/panel` | `src/main.tsx` |
| `login.html` | The sign-in page. After signing in it turns into the panel without a reload | `src/entries/login.tsx` |
| `subpage.html` | What a subscription address shows in a browser | `src/entries/subpage.tsx` |

## Dev

```sh
npm ci
npm run dev
```

Start the Go panel first (`go run .` in the repository root). Vite serves on
`http://localhost:5173/` and forwards the API and the WebSocket to
`http://localhost:2053/`. It reads the panel's base path from the database, so
a panel under a path of its own works too.

## Scripts

| Command | What |
|---|---|
| `npm run dev` | Dev server with hot reload |
| `npm run build` | Writes `public/openapi.json`, then builds into `../internal/web/dist/` |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | oxlint (`.oxlintrc.json`) |
| `npm run lint:deprecated` | Finds uses of APIs marked `@deprecated`. Slower, so run on demand |
| `npm run format` / `format:check` | oxfmt (`.oxfmtrc.json`), writing or only checking |
| `npm test` / `npm run test:watch` | Vitest |
| `npm run gen` | `gen:zod` (Go structs to `src/generated/`) and `gen:api` (`endpoints.ts` to `public/openapi.json`) |

CI runs lint, format check, typecheck, test, build and `npm audit` on every
pull request.

After `npm run build`, restart `go run .`: the pages are embedded when the
binary is built, and an old page asks for files that are gone.

## Layout

```
src/
├── main.tsx, entries/    where the three bundles start
├── app/
│   ├── routes.tsx        every page and its address, and where old addresses lead
│   ├── pages/            one file per page, its parts in a folder of the same name
│   ├── data/             what a page reads, checks and saves. No markup
│   ├── ui/               what pages are made of: shell, parts, form, sheet, chart
│   ├── ui/css/           one file per subject. base.css has the colours and sizes
│   ├── api.ts            get, post and why, on top of HttpUtil
│   └── reason.ts, said.ts   what the server says in English, put in words
├── api/                  fetch and CSRF, queries and their keys, the WebSocket
├── lib/                  protocol logic as pure functions: links, defaults, adapters
├── schemas/              Zod schemas of the Xray configuration
├── generated/            written by tools/openapigen, never by hand
├── pages/api-docs/       the list of endpoints behind openapi.json and the API pages
└── test/                 Vitest specs, golden fixtures, snapshots
```

`@/` stands for `src/`.

## How the interface is made

**Strings** are written where they are used, as `L('中文', 'English')` or as a
`[Chinese, English]` pair, so neither language can go missing. The JSON files in
`internal/web/translation/` belong to the server, for its bots and e-mails.

**Changes** collect in a sheet (`ui/sheet.ts`). The bar at the bottom counts
them and applies or discards them together. A page declares its rows as a table
(`ui/form.tsx`) and the sheet does the rest, including replaying the changes on
top of what another session saved meanwhile.

**Nothing covers the page.** There are no dialogs and no overlays: a choice
unfolds in place (`ui/choose.tsx`, `ui/unfold.tsx`), and anything bigger is a
page with an address.

**Components** come from React Aria without its styles: `Button`, `Link`,
`Switch` and `ToggleButton`. Type sizes (`--t1` to `--t6`), spacing (`--s1` to
`--s6`) and colours are defined once, in `ui/css/base.css`, for light and dark.

**What the server says** is in English. `said.ts` turns the messages of the
panel's own checks into both languages. Each pattern there needs a real message
in `src/test/app-said.test.ts`, which also fails on a pattern nothing matches.

## Data

Reads go through TanStack Query, with the keys in `src/api/queryKeys.ts`. The
WebSocket writes into the same cache (`src/api/websocketBridge.ts`), so a page
does not care where a number came from.

`src/schemas/` describes the Xray configuration: `primitives/`, `protocols/`
(inbound, outbound, transport and security, as discriminated unions), `forms/`
and `api/`. Types are inferred with `z.infer`, not written beside the schema.
`parseMsg` checks an answer against its schema: a mismatch is reported in the
console and the data is still used, unless `strict` is set.

## Adding a page

1. Write `src/app/pages/<page>.tsx`.
2. Add its address to `routes` in `src/app/routes.tsx`.

`src/test/navigation-contract.test.tsx` finds links to addresses that have no
page. A bundle of its own needs an HTML file here, a file in `src/entries/`, an
entry under `rollupOptions.input` in `vite.config.js`, and a Go route that calls
`serveDistPage`.

## Tests

`src/test/*.test.ts` runs in Node, `*.test.tsx` in jsdom. The golden fixtures
in `src/test/golden/fixtures/` go through the schemas and the link generator and
are compared with snapshots. Update a snapshot (`npx vitest run -u`) when the
output was meant to change, not to make a test pass.

## Installing it as an app

The sign-in page and the panel can be installed as an app: a manifest, icons and
a service worker, all served under the panel's base path. The service worker
caches nothing and intercepts nothing, so there is no offline mode.
