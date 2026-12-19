// The Bluehost entry point stays stable across releases. Fetch one current bundle
// per visit, with the HTML, CSS, schedules and editor from the same build.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const root = fileURLToPath(new URL('../', import.meta.url));
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const dir = path.join(root, 'dist');
fs.mkdirSync(dir, { recursive: true });
const output = (name, content) => fs.writeFileSync(path.join(dir, name), content);
const page = read('index.html');
const body = page.split('<body>')[1].split('<script ')[0].trim();
const css = (
  await build({
    entryPoints: ['app/static/css/styles.css', 'app/static/css/planner.css'],
    absWorkingDir: root,
    outdir: 'dist',
    bundle: true,
    write: false,
    minify: true,
  })
).outputFiles
  .map((f) => f.text)
  .join('\n');
const start = `const style=document.createElement('style');
style.textContent=${JSON.stringify(css)};
document.head.append(style);
document.body.innerHTML=${JSON.stringify(body)};
`;
const result = await build({
  stdin: {
    contents:
      "import {initStaticApp} from './app/static/js/core/app-init.js'; export const ready=initStaticApp();",
    resolveDir: root,
  },
  absWorkingDir: root,
  write: false,
  format: 'esm',
  bundle: true,
  minify: true,
  legalComments: 'inline',
  target: 'es2022',
  splitting: true,
  outdir: 'dist',
  entryNames: 'planner-live',
  chunkNames: 'lib/[name]-[hash]',
  plugins: [
    {
      name: 'local-exports',
      setup(b) {
        b.onResolve({ filter: /^https:\/\/cdn\.jsdelivr\.net\/npm\/(html2canvas|pdf-lib)@/ }, (a) =>
          b.resolve(a.path.split('/npm/')[1].split('@')[0], { resolveDir: root, kind: 'dynamic-import' }),
        );
      },
    },
  ],
});
const release = createHash('sha256')
  .update(start)
  .update(result.outputFiles.map((f) => f.text).join(''))
  .digest('hex')
  .slice(0, 12);
const files = ['index.html', 'calendar.ics', 'AMC_logo.png', '.htaccess', 'fresh-page.js'];
for (const f of result.outputFiles) {
  fs.mkdirSync(path.dirname(f.path), { recursive: true });
  // Only the entry bundle runs before the DOM bindings in the planner modules.
  const name = path.relative(dir, f.path).replaceAll('\\', '/');
  files.push(name);
  output(
    name,
    (name === 'planner-live.js'
      ? start + 'document.documentElement.dataset.release="' + release + '";\n'
      : '') + f.text,
  );
}
for (const f of ['calendar.ics', 'AMC_logo.png']) fs.copyFileSync(path.join(root, f), path.join(dir, f));
output(
  '.htaccess',
  `<IfModule mod_headers.c>
  <FilesMatch "^(index\\.html|planner-live\\.js|fresh-page\\.js|calendar\\.ics)$">
    Header always set Cache-Control "private, no-store, no-cache, max-age=0, must-revalidate"
    Header always set CDN-Cache-Control "no-store"
    Header always set Cloudflare-CDN-Cache-Control "no-store"
  </FilesMatch>
</IfModule>
`,
);
output('fresh-page.js', read('scripts/fresh-page.js'));
output(
  'index.html',
  page.split('    <link rel="stylesheet" href="app/static/css/styles.css">')[0] +
    `  </head>
<body>
  <main style="margin:12vh auto;max-width:500px;text-align:center;font-family:system-ui"><h1>myCal</h1><p role="status">Opening your calendar…</p></main>
  ${page.match(/<script src="https:\/\/cdn.jsdelivr.net\/npm\/bootstrap@[^>]+><\/script>/)[0]}
  <script type="module">
    if (location.search) history.replaceState(null,'',location.pathname+location.hash);
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('./fresh-page.js',{scope:'./',updateViaCache:'none'}).catch(()=>{});
    try {
      const app=await import('./planner-live.js?load='+crypto.randomUUID());
      await app.ready;
    } catch(error){
      console.error(error);
      document.body.innerHTML='<main style="margin:12vh auto;max-width:500px;text-align:center"><h1>myCal</h1><p>Could not open your calendar. Check your connection and browser storage.</p><button>Try again</button></main>';
      document.querySelector('button').onclick=()=>location.reload();
    }
  </script>
</body></html>`,
);
output('files.json', JSON.stringify(files));
console.log('Built', release, files.length, 'files');
