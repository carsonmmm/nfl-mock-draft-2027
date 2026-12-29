import { readFileSync } from 'node:fs';
import { FILES, validateAll } from '../src/data/validate.js';

const files = Object.fromEntries(FILES.map((n) => [n, JSON.parse(readFileSync(new URL(`../data/${n}.json`, import.meta.url), 'utf8'))]));
const { errors, warnings } = validateAll(files);
for (const w of warnings) console.log('warning  ' + w);
for (const e of errors) console.error('ERROR    ' + e);
console.log(`${errors.length} errors, ${warnings.length} warnings.`);
process.exitCode = errors.length ? 1 : 0;
