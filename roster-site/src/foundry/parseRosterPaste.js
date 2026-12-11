export const rosterPasteHeader = 'Username\tTroop power\tLegion\tRegistration';

export const rosterExtractionPrompt = `Transcribe the attached Whiteout Survival Foundry or Canyon Clash registration screenshots into a tab-separated player list (TSV). Return exactly one plain-text code block with this header:
${rosterPasteHeader}

Extraction rules:
- Process screenshots in attachment order and players in visible top-to-bottom order.
- Include one row per visible player, including repeated players across screenshots. The importing application handles duplicate review.
- Exclude headings, summary counts and interface labels.

Username:
- Copy the displayed username exactly, preserving capitalisation, accents, superscripts, decorative symbols, spaces and non-Latin characters.
- Do not translate, normalise or simplify usernames.
- If any part of the username is unreadable, leave the username field empty. Still extract the remaining fields. Never present a partial username as a complete identity.

Troop power:
- Copy displayed troop power as full digits without commas, spaces or abbreviations. Do not confuse troop power with city power.
- If the complete value cannot be confidently read, leave the field empty.

Legion and registration:
- Use 1 or 2 for Legion, based on the displayed roster heading.
- Use only Combatant, Substitute, Unassigned or Other legion for registration, based on the individual player's visible status.
- Do not assume a player is a combatant simply because they appear under a legion tab.
- Leave uncertain values empty.

Output requirements:
- Every data row must contain exactly four fields separated by exactly three actual tab characters.
- Preserve empty fields, including leading and trailing tabs. Never shift values into another column when a field is missing.
- Do not use spaces as column separators or insert placeholders such as Unknown, N/A or question marks.
- Do not guess usernames.
- Before returning, silently verify every row has four fields, every populated troop power contains digits only, every populated Legion is 1 or 2, and every populated registration uses an allowed status.
- Return only the plain-text code block. No explanations or additional commentary.`;

export const defaultExtractionInstructions = rosterExtractionPrompt.split('\n\nExtraction rules:')[1].split('\n\nOutput requirements:')[0].trim();
export function buildExtractionPrompt(instructions) {
  if (typeof instructions !== 'string' || !instructions.trim()) return rosterExtractionPrompt;
  return rosterExtractionPrompt.split('\n\nExtraction rules:')[0] + '\n\nExtraction rules:\n' + instructions.trim() + '\n\nOutput requirements:' + rosterExtractionPrompt.split('\n\nOutput requirements:')[1];
}

const invisible = /[\u200B\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/gu;
const clean = value => String(value ?? '').replace(invisible, '').trim();
const key = value => clean(value).toLowerCase().replace(/[_ -]+/gu, '');
const columns = new Map(Object.entries({
  username: 'name', name: 'name', player: 'name', trooppower: 'power', power: 'power',
  legion: 'legion', registration: 'registration', status: 'registration',
  registrationstatus: 'registration', role: 'registration', playerid: 'fid', fid: 'fid',
}));
const roles = new Map(Object.entries({
  combatant: 'combatant', join: 'combatant', participant: 'combatant',
  substitute: 'substitute', sub: 'substitute', unassigned: 'unassigned',
  notparticipating: 'unassigned', otherlegion: 'other-legion', unknown: 'unknown',
}));

function csv(line) {
  const cells = [];
  const field = /(?:"((?:[^"]|"")*)"|([^",]*))([,]|$)/gy;
  for (let end = 0;;) {
    field.lastIndex = end;
    const match = field.exec(line);
    if (!match) throw fail('format', 'This row has unmatched quotation marks.');
    cells.push(match[1] === undefined ? match[2] : match[1].replace(/""/g, '"'));
    if (!match[3]) return cells;
    end = field.lastIndex;
  }
}

export const MAX_PASTE_ROWS = 300;
const fail = (code, message, field) => Object.assign(new Error(message), {code, field});

const powerPattern = /^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?:[ \u00A0\u202F]\d{3})+)(?:\.\d+(?=\s*[KMB]$))?(?:\s*[KMB])?$/iu;

function pastePower(value) {
  if (!value) return null;
  if (!powerPattern.test(value)) throw fail('power', 'Troop power should be a whole number, like 4483 or 4,483.', 'power');
  const compact = value.replace(/[,\s]/gu, '').toUpperCase();
  const scale = {K:3,M:6,B:9}[compact.at(-1)] ?? 0;
  const [whole,fraction=''] = (scale ? compact.slice(0,-1) : compact).split('.');
  if (/[^0]/u.test(fraction.slice(scale))) throw fail('power', 'Troop power should be a whole number, like 4483 or 4,483.', 'power');
  const power = Number(whole+fraction.slice(0,scale).padEnd(scale,'0'));
  if (!Number.isSafeInteger(power)) throw fail('power', 'That troop power is too large to be right. Check the digits.', 'power');
  return power;
}

function fields(line, delimiter, header) {
  if (delimiter === '\t' || delimiter === '|') return line.split(delimiter);
  if (delimiter === ',') {
    const cells = csv(line);
    if (!header && cells.length > 2 && !line.includes('"') && /^\d{1,3}$/u.test(clean(cells[1]))
      && cells.slice(2).every(cell => /^\d{3}$/u.test(clean(cell)))) return [cells[0], cells.slice(1).map(clean).join(',')];
    if (!header && cells.length > 2 && !line.includes('"') && /^\d{3}$/u.test(clean(cells[2]))) {
      throw fail('format', 'Couldn’t tell where the name ends. Use tabs, or put quotes around comma-grouped troop power.');
    }
    return cells;
  }
  const match = line.match(/^(.+?)(?:\s*[—–]\s*|\s+-\s+|\s+)([0-9]+(?:(?:[, \u00A0\u202F])[0-9]{3})*(?:\.\d+)?(?:\s*[KMB])?)$/iu);
  return match ? match.slice(1) : [line];
}

const idPattern = /^\d+$/u;

// Validates one entry's raw field text. Shared by the TSV parser and the in-place editor,
// so a row fixed on screen obeys exactly the rules of a row pasted in.
export function validateEntryFields(input, defaultLegion, sectionRegistration = '', sectionLegion = null) {
  const f = {
    name: clean(input?.name), power: clean(input?.power), legion: clean(input?.legion),
    registration: clean(input?.registration) || sectionRegistration, fid: clean(input?.fid),
  };
  try {
    const power = pastePower(f.power);
    if (f.legion && !/^(?:Legion\s*)?[12]$/iu.test(f.legion)) throw fail('legion', 'Legion should be 1 or 2.', 'legion');
    if (f.registration && !roles.has(key(f.registration))) throw fail('registration', 'Registration should be Combatant, Substitute, Unassigned or Other legion.', 'registration');
    if (f.fid && (!idPattern.test(f.fid) || /^0+$/u.test(f.fid))) throw fail('fid', 'Player ID should be a number.', 'fid');
    const registration = roles.get(key(f.registration)) ?? 'unknown';
    const row = {
      name: f.name, power,
      legion: f.legion ? Number(f.legion.at(-1)) : sectionLegion ?? defaultLegion,
      legionAssumed: !f.legion && sectionLegion == null,
      registration, fid: f.fid || null,
    };
    row.missing = [!row.name && !row.fid && 'name', power === null && 'power', registration === 'unknown' && 'registration'].filter(Boolean);
    return {row};
  } catch (error) {
    if (!error.code) throw error;
    return {error: {code: error.code, field: error.field ?? null, message: error.message}};
  }
}

export function parseRosterPaste(text, defaultLegion) {
  const rows = [], errors = [];
  let header, delimiter, legion = defaultLegion, legionFromHeading = false, registration = '';
  const lines = String(text ?? '').split(/\r?\n/u);
  for (const [index, raw] of lines.entries()) {
    const line = raw.replace(invisible, '').replace(/^[  ]+/u, '').replace(/[  ]+$/u, '');
    if (!line.trim() || /^\x60\x60\x60(?:tsv|csv|text)?\s*$/iu.test(line)) continue;
    const heading = line.trim().match(/^(?:#{1,6}\s*)?(?:Legion\s*([12])\s*[:–—-]?\s*)?(Combatants?|Substitutes?|Unassigned)?\s*:?$/iu);
    // A line containing a tab is a table row, even when its only filled cell is a status word.
    if (heading && (heading[1] || heading[2]) && !line.includes('\t')) {
      if (heading[1]) { legion = Number(heading[1]); legionFromHeading = true; registration = ''; }
      if (heading[2]) registration = heading[2].toLowerCase().replace(/s$/u, '');
      continue;
    }
    let draft = {name: line, power: '', legion: '', registration: '', fid: ''};
    try {
      const dashList = !delimiter && !line.includes('\t') && !line.includes('|') && /[—–]|\s-\s/u.test(line) && /\d(?:,\d{3})+$/u.test(line);
      const body = delimiter || line.includes('\t') || line.includes('|') || (line.includes(',') && !dashList) ? line : line.replace(/^(?:[-*•]|\d+[.)])\s+/u, '');
      const plain = fields(body, null, false);
      const explicitDash = plain.length===2 && /[—–]|\s-\s/u.test(body.slice(plain[0].length,body.length-plain[1].length));
      if (!delimiter && !explicitDash && !body.includes('\t') && !body.includes('|') && plain.length===2 && plain[1].includes(',') && !plain[0].endsWith(',')) {
        throw fail('format', 'Couldn’t tell where the name ends. Use a dash, tabs or quoted CSV to separate the name from comma-grouped troop power.');
      }
      const separated = delimiter ?? (explicitDash ? null : body.includes('\t') ? '\t' : body.includes('|') ? '|' : body.includes(',') && (!/\d,\d{3}(?:,\d{3})*$/u.test(body) || /^[^,]+,\s*\d{1,3}(?:,\d{3})+$/u.test(body)) ? ',' : null);
      let values = fields(body, separated, header).map(clean);
      // An unquoted two-column CSV can end in a comma-grouped number.
      if (!separated && values.length === 1 && body.includes(',')) values = fields(body, ',', header).map(clean);
      const mapped = values.map(value => columns.get(key(value)));
      if (mapped.length > 1 && mapped.includes('name') && mapped.every(Boolean)) {
        if (new Set(mapped).size !== mapped.length) throw fail('header', 'The header repeats a column.');
        header = mapped;
        delimiter = separated;
        continue;
      }
      const layout = header ?? ['name', 'power', 'legion', 'registration', 'fid'];
      if (values.length > layout.length) throw fail('columns', 'This row has more columns than the header. Check for an extra tab.');
      const cells = Object.fromEntries(layout.map((field, i) => [field, values[i] ?? '']));
      draft = {name: cells.name ?? '', power: cells.power ?? '', legion: cells.legion ?? '', registration: cells.registration || registration, fid: cells.fid ?? ''};
      // A row with every field empty carries no data. Anything else is kept, however partial.
      if (!cells.name && !cells.power && !cells.legion && !cells.registration && !cells.fid) continue;
      const {row, error} = validateEntryFields(cells, defaultLegion, registration, legionFromHeading ? legion : null);
      if (error) throw fail(error.code, error.message, error.field);
      rows.push({rowId: 'paste:' + (index + 1), line: index + 1, raw, ...row, source: 'paste', evidence: []});
    } catch (error) {
      if (!error.code) error.code = 'format';
      errors.push({line: index + 1, raw, message: error.message, code: error.code, field: error.field ?? null, draft});
    }
  }
  // Oversized lists are trimmed and reported. They are never rejected wholesale.
  const overflow = Math.max(0, rows.length - MAX_PASTE_ROWS);
  if (overflow) rows.length = MAX_PASTE_ROWS;
  return {rows, errors, overflow};
}
