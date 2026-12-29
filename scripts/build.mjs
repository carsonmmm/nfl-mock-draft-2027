// Bundles everything into one offline file: dist/index.html
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const result = await build({
  entryPoints: [root + 'src/ui/main.jsx'],
  bundle: true, minify: true, write: false, outdir: root + 'dist',
  format: 'iife', target: ['es2020', 'safari15'], jsx: 'automatic', jsxImportSource: 'preact',
  loader: { '.woff2': 'dataurl', '.csv': 'text' }, legalComments: 'none',
});
const text = (ext) => result.outputFiles.find((f) => f.path.endsWith(ext)).text;
const js = text('.js').replace(/<\/script/gi, '<\\/script');
const html = readFileSync(root + 'src/ui/index.html', 'utf8')
  .replace('/*CSS*/', () => text('.css'))
  .replace('/*JS*/', () => js);
mkdirSync(root + 'dist', { recursive: true });
writeFileSync(root + 'dist/index.html', html);
console.log(`dist/index.html built (${Math.round(html.length / 1024)} KB)`);
