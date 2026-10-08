import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const destination = resolve(process.argv[2] ?? join(repo, '.demo-export'));
if (destination === repo || repo.startsWith(`${destination}/`)) throw new Error('Destino de exportação inválido');
const workspace = mkdtempSync(join(tmpdir(), 'opsck-demo-'));
const web = join(workspace, 'apps/web');
const prefix = '/portfolio/opschecklist';

try {
  execFileSync('rsync', ['-a', '--exclude=node_modules', '--exclude=.git', '--exclude=.next',
    '--exclude=.demo-export', '--exclude=.env*', '--exclude=apps/api', '--exclude=docs', `${repo}/`, `${workspace}/`]);
  for (const folder of ['', 'apps/web', 'packages/ui', 'packages/shared', 'packages/config']) {
    const modules = join(repo, folder, 'node_modules');
    if (existsSync(modules)) symlinkSync(modules, join(workspace, folder, 'node_modules'), 'dir');
  }
  for (const entry of readdirSync(join(web, 'app'))) {
    if (!['globals.css', 'layout.tsx', 'page.tsx', 'demo'].includes(entry)) {
      rmSync(join(web, 'app', entry), { recursive: true });
    }
  }
  const layout = join(web, 'app/layout.tsx');
  writeFileSync(layout, readFileSync(layout, 'utf8').replace("import { Providers } from './providers';\n", '').replace('<Providers>{children}</Providers>', '{children}'));
  const home = join(web, 'app/page.tsx');
  writeFileSync(home, readFileSync(home, 'utf8')
    .replace('href="/gerador"', `href="${prefix}/demo/"`)
    .replace("{t('cta')}", "{t('demo')}")
    .replace('href="/checklists"', 'href="/projects/opschecklist"')
    .replace("{t('secondary')}", 'Ver estudo de caso')
    .replace(/\s*<Link href="\/demo"[^>]*>\{t\('demo'\)\}<\/Link>/, '')
    .replace("import Link from 'next/link';\n", ''));
  writeFileSync(join(web, 'next.config.ts'), `import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';
const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');
const config: NextConfig = { output: 'export', basePath: '${prefix}', trailingSlash: true, transpilePackages: ['@opsck/ui', '@opsck/shared'], images: { unoptimized: true }, experimental: { cpus: 2 } };
export default withNextIntl(config);
`);
  execFileSync('pnpm', ['--filter', '@opsck/web', 'build'], { cwd: workspace, stdio: 'inherit',
    env: { ...process.env, NEXT_PUBLIC_OPS_DEMO: 'true', NEXT_TELEMETRY_DISABLED: '1' } });
  const output = join(web, 'out');
  const files = (directory, relative = '') => readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(join(directory, entry.name), `${relative}${entry.name}/`) : [`${relative}${entry.name}`]);
  const assets = files(output).filter((file) => /\.(js|css|woff2|txt)$/.test(file)).map((file) => `${prefix}/${file}`);
  const cache = `opsck-demo-${Date.now()}`;
  writeFileSync(join(output, 'demo-sw.js'), `const CACHE=${JSON.stringify(cache)};
const PREFIX=${JSON.stringify(prefix + '/')};
const FILES=${JSON.stringify([prefix + '/', prefix + '/demo/', ...assets])};
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('opsck-demo-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET'||u.origin!==self.location.origin||!u.pathname.startsWith(PREFIX))return;
 if(e.request.mode==='navigate'){
  e.respondWith(fetch(e.request).then(r=>{if(r.ok)caches.open(CACHE).then(c=>c.put(e.request,r.clone()));return r;}).catch(()=>caches.match(e.request).then(r=>r||Response.error())));
 }else{e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request)));}
});
`);
  cpSync(output, destination, { recursive: true });
  console.log(`Export público pronto: ${destination}`);
} finally { rmSync(workspace, { recursive: true, force: true }); }
