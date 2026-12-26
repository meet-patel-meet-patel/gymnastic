import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build, defineConfig, loadEnv, type Plugin, type ResolvedConfig } from 'vite';
import react from '@vitejs/plugin-react';

/** Where the site lives, for links that have to be complete addresses (sharing, search engines). */
const SITE = 'https://meet-gymnastic.vercel.app';

/**
 * One HTML file per page, each with its own title, description and address, so that
 * search engines, link previews and the browser's first paint are right for every
 * page. Unknown addresses get 404.html. The list comes from src/routes.tsx.
 */
function pageFiles(): Plugin {
  const text = readFileSync(new URL('./src/routes.tsx', import.meta.url), 'utf8');
  const pages = [...text.matchAll(/page\('([^']+)', '((?:[^'\\]|\\.)*)', '((?:[^'\\]|\\.)*)'/g)].map(([, path, title, description]) => ({ path, title, description }));
  const esc = (s: string) => s.replace(/\\'/g, '’').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  return {
    name: 'page-files',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const index = bundle['index.html'];
        if (process.env.VITE_ROUTER || !index || index.type !== 'asset') return;
        const html = String(index.source);
        const make = (p: { path: string; title: string; description: string }) => {
          const url = p.path === '*' ? '' : SITE + p.path;
          return html
            .replace(/<title>[^<]*<\/title>/, `<title>${esc(p.title)}</title>`)
            .replace(/(<meta name="description" content=")[^"]*/, `$1${esc(p.description)}`)
            .replace(/(<meta property="og:title" content=")[^"]*/, `$1${esc(p.title)}`)
            .replace(/(<meta property="og:description" content=")[^"]*/, `$1${esc(p.description)}`)
            .replace('</title>', `</title>\n    ${url ? `<link rel="canonical" href="${url}" />\n    <meta property="og:url" content="${url}" />` : '<meta name="robots" content="noindex" />'}\n    <meta property="og:image" content="${SITE}/og.jpg" />\n    <meta name="twitter:card" content="summary_large_image" />`);
        };
        // the first picture of the home page, asked for before the script that draws it has even started
        const first = ['door', 'man'].flatMap((n) => [`<link rel="preload" href="/stage/${n}-wide.avif" as="fetch" crossorigin media="(min-aspect-ratio: 4/5)" />`, `<link rel="preload" href="/stage/${n}-tall.avif" as="fetch" crossorigin media="(max-aspect-ratio: 4/5)" />`]).join('\n    ');
        for (const p of pages) {
          if (p.path === '/') index.source = make(p).replace('</head>', `  ${first}\n  </head>`);
          else this.emitFile({ type: 'asset', fileName: p.path === '*' ? '404.html' : `${p.path.slice(1)}/index.html`, source: make(p) });
        }
        const list = pages.filter((p) => p.path !== '*').map((p) => `  <url><loc>${SITE}${p.path}</loc></url>`);
        this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${list.join('\n')}\n</urlset>\n` });
        this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n` });
      },
    },
  };
}

/**
 * The admin panel (/admin) is a program of its own, built right after the site. It shares no
 * file with it, so nothing about it can change what visitors load.
 */
function adminPage(): Plugin {
  let site: ResolvedConfig;
  return {
    name: 'admin-page',
    apply: 'build',
    configResolved: (config) => void (site = config),
    async closeBundle() {
      if (process.env.VITE_ROUTER) return;
      await build({
        configFile: false,
        root: site.root,
        mode: site.mode,
        logLevel: site.logLevel,
        publicDir: false,
        plugins: [react()],
        build: { target: 'es2022', outDir: site.build.outDir, emptyOutDir: false, rollupOptions: { input: { admin: fileURLToPath(new URL('./admin/index.html', import.meta.url)) } } },
      });
    },
  };
}

/** What vercel.json does for the live site: three addresses on our own domain lead to the API, so that its session cookie is ours. */
const passOn = (api?: string) => (api ? { '^/api/v1/auth/(session|refresh|logout)$': { target: api, changeOrigin: true } } : undefined);

// The live site sits at the root of its domain and has nested addresses such as
// /training/strength, so its files need absolute addresses. The hash and memory
// builds are for previews in any folder, and use relative ones.
export default defineConfig(({ mode }) => {
  const proxy = passOn(loadEnv(mode, fileURLToPath(new URL('.', import.meta.url)), 'VITE_').VITE_API_URL);
  return {
    base: process.env.VITE_ROUTER ? './' : '/',
    plugins: [react(), pageFiles(), adminPage()],
    build: { target: 'es2022' },
    server: { proxy },
    preview: { proxy },
  };
});
