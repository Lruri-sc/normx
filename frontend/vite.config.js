import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const outDir = path.resolve(import.meta.dirname, '../internal/web/dist');
const BACKEND_TARGET = 'http://localhost:2053';

function resolveDBPath() {
  const envFolder = process.env.XUI_DB_FOLDER;
  if (envFolder) {
    const abs = path.isAbsolute(envFolder)
      ? envFolder
      : path.resolve(import.meta.dirname, '..', envFolder);
    return path.join(abs, 'x-ui.db');
  }
  const repoSubDB = path.resolve(import.meta.dirname, '..', 'x-ui', 'x-ui.db');
  if (fs.existsSync(repoSubDB)) return repoSubDB;
  const repoDB = path.resolve(import.meta.dirname, '..', 'x-ui.db');
  if (fs.existsSync(repoDB)) return repoDB;
  return '/etc/x-ui/x-ui.db';
}

const PANEL_API_PREFIXES = ['panel/api/', 'panel/csrf-token'];

let cachedBasePath = '/';

function readBasePathFromDB() {
  const dbPath = resolveDBPath();
  let db;
  try {
    db = new DatabaseSync(dbPath, { readOnly: true });
  } catch (_e) {
    return '/';
  }
  try {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get('webBasePath');
    let value = row && typeof row.value === 'string' ? row.value : '/';
    if (!value.startsWith('/')) value = '/' + value;
    if (!value.endsWith('/')) value += '/';
    return value;
  } catch (_e) {
    return '/';
  } finally {
    db.close();
  }
}

function refreshBasePath() {
  cachedBasePath = readBasePathFromDB();
  return cachedBasePath;
}

function readPanelVersion() {
  try {
    const versionFile = path.resolve(import.meta.dirname, '../internal/config/version');
    return fs.readFileSync(versionFile, 'utf8').trim();
  } catch (_e) {
    return '';
  }
}

// `apply: 'serve'` keeps the injection out of `vite build` — dist.go
// already injects webBasePath and version at runtime in production.
function injectBasePathPlugin() {
  return {
    name: 'xui-inject-base-path',
    apply: 'serve',
    transformIndexHtml(html) {
      const basePath = refreshBasePath();
      const escaped = basePath.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      const tag = `<script>window.X_UI_BASE_PATH="${escaped}";</script><meta name="panel-version" content="${readPanelVersion()}">`;
      return html.replace('</head>', `${tag}</head>`);
    },
  };
}

// Cloudflare Rocket Loader rewrites script tags and runs bundles through its
// own loader, breaking ES-module semantics; data-cfasync="false" opts out.
function rocketLoaderOptOutPlugin() {
  return {
    name: 'xui-rocket-loader-opt-out',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replaceAll('<script ', '<script data-cfasync="false" ');
    },
  };
}

// Whoever signs in wants the panel next, so the login page names its files: they are
// fetched while the password is being typed.
function panelAheadPlugin() {
  return {
    name: 'xui-panel-ahead',
    apply: 'build',
    transformIndexHtml(_html, { path: page, bundle }) {
      if (page !== '/login.html') return [];
      const filesOf = (name) => {
        const entry = Object.values(bundle).find((file) => file.isEntry && file.name === name);
        const files = new Set([entry.fileName]);
        for (const file of files) for (const next of bundle[file].imports) files.add(next);
        return files;
      };
      return [...filesOf('index').difference(filesOf('login'))].map((file) => ({
        tag: 'link',
        attrs: { rel: 'prefetch', as: 'script', crossorigin: true, href: `/${file}` },
        injectTo: 'head',
      }));
    },
  };
}

// Every copy of the font has to come with its licence, and what is built is a copy.
function fontLicencePlugin() {
  const beside = 'src/app/ui/fonts/LICENSE.md';
  return {
    name: 'xui-font-licence',
    apply: 'build',
    generateBundle() {
      const source = fs.readFileSync(path.resolve(import.meta.dirname, beside));
      this.emitFile({ type: 'asset', fileName: 'assets/iAWriterMonoS-LICENSE.md', source });
    },
  };
}

// The panel answers an anonymous page request with the login page at the same URL; ask it
// whose session this is, or the 401 reload would loop. Undefined while the panel is down.
async function isLoggedIn(req, basePath) {
  try {
    const res = await fetch(`${BACKEND_TARGET}${basePath}panel/csrf-token`, {
      headers: { cookie: req.headers.cookie ?? '', 'X-Requested-With': 'XMLHttpRequest' },
    });
    return res.status !== 401;
  } catch (_e) {
    return undefined;
  }
}

async function bypassMigratedRoute(req) {
  if (req.method !== 'GET') return undefined;
  const url = req.url.split('?')[0];
  const basePath = refreshBasePath();

  if (url === basePath) return (await isLoggedIn(req, basePath)) ? undefined : '/login.html';

  if (url.startsWith(basePath)) {
    const stripped = url.slice(basePath.length);
    for (const prefix of PANEL_API_PREFIXES) {
      if (prefix.endsWith('/')) {
        if (stripped.startsWith(prefix)) return undefined;
      } else if (stripped === prefix || stripped.startsWith(prefix + '/')) {
        return undefined;
      }
    }
    if (stripped === 'panel' || stripped === 'panel/' || stripped.startsWith('panel/')) {
      return (await isLoggedIn(req, basePath)) === false ? '/login.html' : '/index.html';
    }
  }
  return undefined;
}

function rewriteToBackend(p) {
  if (cachedBasePath === '/' || p.startsWith(cachedBasePath)) return p;
  return cachedBasePath + p.replace(/^\//, '');
}

function makeBackendProxy(target) {
  return {
    target,
    changeOrigin: true,
    rewrite: rewriteToBackend,
    bypass: bypassMigratedRoute,
    configure(proxy) {
      let warned = false;
      proxy.on('error', (err, req) => {
        const codes = new Set();
        if (err && err.code) codes.add(err.code);
        if (err && Array.isArray(err.errors)) {
          for (const inner of err.errors) {
            if (inner && inner.code) codes.add(inner.code);
          }
        }
        const offline = codes.has('ECONNREFUSED') || codes.has('ECONNRESET');
        if (offline) {
          if (!warned) {
            warned = true;
            // eslint-disable-next-line no-console
            console.warn(
              `[proxy] backend ${target} is not reachable — start the Go server (e.g. \`go run main.go\`) to forward ${req?.url || 'requests'}.`,
            );
          }
          return;
        }
        // eslint-disable-next-line no-console
        console.error('[proxy]', err);
      });
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    injectBasePathPlugin(),
    panelAheadPlugin(),
    fontLicencePlugin(),
    rocketLoaderOptOutPlugin(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, 'src'),
    },
  },
  experimental: {
    renderBuiltUrl(filename, { hostType }) {
      if (hostType === 'js') {
        return {
          runtime: `((window.X_UI_BASE_PATH||'/')+${JSON.stringify(filename)})`,
        };
      }
      // A stylesheet cannot read the base path, so it looks beside itself.
      if (hostType === 'css') return { relative: true };
      return undefined;
    },
  },
  build: {
    outDir,
    emptyOutDir: true,
    // outDir is embedded into the Go binary, so maps would ship in every release.
    // To debug a minified bundle, build once with XUI_SOURCEMAP=true.
    sourcemap: process.env.XUI_SOURCEMAP === 'true',
    target: 'es2020',
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: {
        index: path.resolve(import.meta.dirname, 'index.html'),
        login: path.resolve(import.meta.dirname, 'login.html'),
        subpage: path.resolve(import.meta.dirname, 'subpage.html'),
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '^/(?:[^/]+/)?(login|logout|getTwoFactorEnable|csrf-token|panel|server)(?:/|\\?|$)':
        makeBackendProxy(BACKEND_TARGET),
      '^/(?:\\?|$)': makeBackendProxy(BACKEND_TARGET),
      '^/[^/]+/(?:\\?|$)': makeBackendProxy(BACKEND_TARGET),
      // No changeOrigin: the panel rejects an upgrade whose Origin port differs
      // from the Host port, so Host must stay the dev server the page came from.
      '^/(?:[^/]+/)?ws$': {
        target: 'ws://localhost:2053',
        ws: true,
        rewrite: rewriteToBackend,
      },
    },
  },
});
