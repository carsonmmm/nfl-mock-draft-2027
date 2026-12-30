// Bundles everything into one offline file: dist/index.html
// With --fixtures it uses the frozen test data and writes tests/browser/.build/index.html instead.
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const fixtures = process.argv.includes('--fixtures'), out = fixtures ? 'tests/browser/.build' : 'dist';
const frozen = { name: 'frozen-data', setup: (b) => b.onResolve({ filter: /\/data\/[\w-]+\.json$/ }, (a) => ({ path: root + 'tests/fixtures/data/' + a.path.split('/').at(-1) })) };
const result = await build({
  entryPoints: [root + 'src/ui/main.jsx'],
  bundle: true, minify: true, write: false, outdir: root + 'dist',
  format: 'iife', target: ['es2020', 'safari15'], jsx: 'automatic', jsxImportSource: 'preact',
  loader: { '.woff2': 'dataurl', '.csv': 'text' }, legalComments: 'none', plugins: fixtures ? [frozen] : [],
});
const text = (ext) => result.outputFiles.find((f) => f.path.endsWith(ext)).text;
const js = text('.js').replace(/<\/script/gi, '<\\/script');
const html = readFileSync(root + 'src/ui/index.html', 'utf8')
  .replace('/*CSS*/', () => text('.css'))
  .replace('/*JS*/', () => js);
mkdirSync(root + out, { recursive: true });
writeFileSync(`${root}${out}/index.html`, html);
console.log(`${out}/index.html built (${Math.round(html.length / 1024)} KB)`);
