// Shared harness for the Foundry V4 browser suites: builds the flagged preview and serves it on a free local port.
import {execSync} from 'node:child_process';
import {createServer} from 'node:http';
import {readFileSync, existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {extname, join, normalize} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const types = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.png':'image/png', '.svg':'image/svg+xml', '.json':'application/json'};

export async function startPreview({build = process.env.SKIP_BUILD !== '1'} = {}) {
  if (build) execSync('BUILD_FOUNDRY_V4_PREVIEW=1 npx vite build', {cwd:join(root, 'roster-site'), stdio:'ignore'});
  const dist = join(root, 'roster-site', 'dist');
  const server = createServer((request, response) => {
    const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
    const file = join(dist, path === '/' ? 'foundry-v4-preview.html' : path);
    if (!file.startsWith(dist) || !existsSync(file)) { response.writeHead(404); response.end('not found'); return; }
    response.writeHead(200, {'content-type':types[extname(file)] || 'application/octet-stream'}); response.end(readFileSync(file));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port + '/foundry-v4-preview.html';
  return {url, close:() => new Promise(resolve => server.close(resolve))};
}

export const playwright = () => createRequire(join(root, 'package.json'))('playwright');
export const check = (name, ok, detail = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (ok || !detail ? '' : ' — ' + detail)); if (!ok) process.exitCode = 1; return ok; };
