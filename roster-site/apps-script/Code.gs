// Deploy as the workbook owner. Only signed requests can read the fixed directory projection.
const DIRECTORY_TABS = ['ARC', 'RKG', 'HOT', 'WAR', 'LUN', 'Other alliances'];
const WINDOW_MS = 60000;

function reply_(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

function authenticate_(event, properties) {
  const body = event && event.postData && event.postData.contents;
  if (typeof body !== 'string' || body.length > 512) return false;
  const request = JSON.parse(body);
  const now = Date.now();
  if (!request || request.operation !== 'read-directories' ||
      !Number.isSafeInteger(request.at) || Math.abs(now - request.at) > WINDOW_MS ||
      typeof request.nonce !== 'string' || !/^[a-f0-9]{32}$/.test(request.nonce) ||
      typeof request.signature !== 'string' || !/^[a-f0-9]{64}$/.test(request.signature)) return false;
  const secret = properties.getProperty('LEADERSHIP_SYNC_SECRET');
  if (!secret || !/^[a-f0-9]{64}$/.test(secret)) return false;
  const input = JSON.stringify([request.operation, request.at, request.nonce]);
  const expected = Utilities.computeHmacSha256Signature(input, secret)
    .map(value => ((value + 256) % 256).toString(16).padStart(2, '0')).join('');
  let difference = 0;
  for (let i = 0; i < expected.length; i++) {
    difference |= expected.charCodeAt(i) ^ request.signature.charCodeAt(i);
  }
  if (difference) return false;

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(2000)) return false;
  try {
    const saveTime = Date.now();
    if (Math.abs(saveTime - request.at) > WINDOW_MS) return false;
    const recent = JSON.parse(properties.getProperty('LEADERSHIP_RECENT_NONCES') || '[]')
      .filter(entry => entry[1] >= saveTime);
    if (recent.length >= 128 || recent.some(entry => entry[0] === request.nonce)) return false;
    recent.push([request.nonce, request.at + WINDOW_MS]);
    properties.setProperty('LEADERSHIP_RECENT_NONCES', JSON.stringify(recent));
    return true;
  } finally {
    lock.releaseLock();
  }
}

function doPost(event) {
  try {
    const properties = PropertiesService.getScriptProperties();
    if (!authenticate_(event, properties)) return reply_({error: 'denied'});
    const workbookId = properties.getProperty('LEADERSHIP_WORKBOOK_ID');
    const ranges = DIRECTORY_TABS.map(name => "'" + name + "'!A1:K5502");
    const result = Sheets.Spreadsheets.Values.batchGet(workbookId, {ranges, valueRenderOption: 'FORMULA'});
    const grids = result.valueRanges.map(range => {
      const values = range.values || [];
      if (values.length > 5501) throw Error('Unsupported directory layout');
      return values;
    });
    return reply_({grids});
  } catch {
    return reply_({error: 'directory-unavailable'});
  }
}
