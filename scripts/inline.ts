/** Folds the build into one HTML file that opens by double-click, with no server and no network. */
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const dist = join(import.meta.dirname, '..', 'dist'), assets = join(dist, 'assets');
const files = readdirSync(assets);
let html = readFileSync(join(dist, 'index.html'), 'utf8');
const css = files.filter((f) => f.endsWith('.css')).map((f) => readFileSync(join(assets, f), 'utf8')).join('\n');
const js = files.filter((f) => f.endsWith('.js'));
if (js.length !== 1) throw new Error(`Expected one script, found ${js.length}: ${js.join(', ')}`);
const left = files.filter((f) => !/\.(css|js)$/.test(f)); if (left.length) throw new Error(`Not inlined: ${left.join(', ')}`);
const code = readFileSync(join(assets, js[0]), 'utf8').replaceAll('</script', '<\\/script');
html = html.replace(/<script type="module"[^>]*><\/script>/, '').replace(/<link rel="(stylesheet|modulepreload)"[^>]*>/g, '')
  .replace('</head>', () => `<style>${css.replaceAll('</style', '<\\/style')}</style>\n</head>`).replace('</body>', () => `<script type="module">${code}</script>\n</body>`);
writeFileSync(join(dist, 'Current Shift.html'), html); rmSync(assets, { recursive: true }); rmSync(join(dist, 'index.html'));
console.log(`dist/Current Shift.html  ${(html.length / 1e6).toFixed(2)} MB`);
