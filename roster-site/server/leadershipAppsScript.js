import {createHmac, randomBytes} from 'node:crypto';

export function leadershipAppsScriptConfig(env = process.env) {
  if (!env.LEADERSHIP_APPS_SCRIPT_URL) return null;
  const url = new URL(env.LEADERSHIP_APPS_SCRIPT_URL);
  if (url.origin !== 'https://script.google.com' ||
      !/^\/macros\/s\/[\w-]+\/exec$/.test(url.pathname) ||
      url.username || url.password || url.search || url.hash ||
      !/^[a-f0-9]{64}$/.test(env.LEADERSHIP_SYNC_SECRET ?? '')) {
    throw Object.assign(Error('Check the Apps Script connection settings.'), {status: 503});
  }
  return {url, secret: env.LEADERSHIP_SYNC_SECRET};
}

export async function readAppsScriptDirectories(config, send = fetch) {
  const operation = 'read-directories';
  const at = Date.now();
  const nonce = randomBytes(16).toString('hex');
  const signature = createHmac('sha256', config.secret)
    .update(JSON.stringify([operation, at, nonce])).digest('hex');
  const signal = AbortSignal.timeout(12000);
  let response = await send(config.url, {
    method: 'POST', redirect: 'manual', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({operation, at, nonce, signature}), signal,
  });
  if ([302, 303].includes(response.status)) {
    const next = new URL(response.headers.get('location'));
    if (next.origin !== 'https://script.googleusercontent.com' || next.username || next.password) {
      throw Error('Unexpected Apps Script redirect');
    }
    response = await send(next, {redirect: 'error', signal});
  }
  if (!response.ok) throw Error('Apps Script request failed');
  const data = await response.json();
  if (!Array.isArray(data?.grids) || data.grids.length !== 6 || !data.grids.every(Array.isArray)) {
    throw Error('Apps Script did not return the leadership directories');
  }
  return data.grids;
}
