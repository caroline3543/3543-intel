import {TIER_OPTIONS} from '../../src/utils/constants.js';

export const allianceTabs = ['ARC', 'RKG', 'HOT', 'WAR', 'LUN', 'Other alliances'];
export const directoryHeaders = [
  'Player ID', 'Username', 'Alliance', 'Alliance rank', 'Furnace level', 'City power',
  'Infantry tier', 'Lancer tier', 'Marksman tier', 'Foundry troop power',
  'Canyon Clash power', 'Labyrinth rank', 'Languages', 'Norah star level',
  'Works well with', 'Leadership notes',
];

const editableStart = 6;
const noteColumn = directoryHeaders.length - 1;

export function migrateLeadershipDirectories(grids) {
  const players = new Map();
  const directories = Object.fromEntries(allianceTabs.map(name => [name, []]));
  const registry = [];

  for (const row of grids.Players.slice(1)) {
    const id = String(row[0] ?? '');
    if (!id || players.has(id)) throw Error('Missing or duplicate player ID');
    players.set(id, {row, legacy: {}});
  }
  for (const name of ['Troop tiers', 'Joiner heroes', 'Teamwork', 'Event power', 'Officer notes']) {
    for (const row of grids[name].slice(1)) {
      const player = players.get(String(row[0] ?? ''));
      if (!player || Object.hasOwn(player.legacy, name)) throw Error('Invalid legacy player ID');
      const hasDraft = grids[name][0].some((header, i) =>
        header.startsWith('New ') && row[i] !== undefined && row[i] !== null && row[i] !== '');
      if (hasDraft) throw Error('Review legacy draft edits before migrating');
      player.legacy[name] = row;
    }
  }
  for (const [id, {row, legacy}] of players) {
    const [, username, alliance, rank, furnace, power, labRank, labScore, verified, updated, status] = row;
    const tiers = legacy['Troop tiers'] ?? [];
    const event = legacy['Event power'] ?? [];
    const teamwork = legacy.Teamwork ?? [];
    const heroes = legacy['Joiner heroes']?.[3];
    const norah = typeof heroes === 'string' && /(?:^|;)\s*Norah:([1-5])\s*(?:;|$)/i.exec(heroes);
    const directory = [id, username, alliance, rank, furnace, power, ...[3, 4, 5].map(i => tiers[i]),
      event[3], event[4], labRank, null, norah ? Number(norah[1]) : null, teamwork[6], null];
    // The spreadsheet tab is still named RKG; the alliance itself is now BAD.
    const tag = String(alliance ?? '').toUpperCase();
    const tab = allianceTabs.slice(0, -1).find(name => name === (tag === 'BAD' ? 'RKG' : tag)) ?? 'Other alliances';
    if (!['transferred_out', 'removed'].includes(status)) directories[tab].push(directory);
    registry.push([...directory.slice(0, noteColumn), status, verified, updated, labScore,
      heroes, legacy['Joiner heroes']?.[4], event[5], ...event.slice(6, 9),
      teamwork[3], teamwork[4], teamwork[5], tiers[6]]);
  }
  return {directories, registry};
}

const colours = ['#366ca4', '#42815c', '#ae614b', '#946f33', '#6266a3', '#747f85'];
const rgb = hex => Object.fromEntries(['red', 'green', 'blue'].map((name, i) =>
  [name, Number.parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255]));

function cells(rows) {
  return rows.map(row => ({values: row.map(value => value == null ? {} : {
    userEnteredValue: typeof value === 'number' ? {numberValue: value} :
      typeof value === 'boolean' ? {boolValue: value} : {stringValue: String(value)},
  })}));
}

export function leadershipWorkbookRequests(migration, history, sheetIdStart = 357300) {
  const instructions = [
    ['State 3573 · Leadership'],
    ['Choose your alliance tab. Use Other alliances for any tag without its own tab.'],
    ['Grey columns are maintained by the app. Edit white cells and use the troop tier dropdowns.'],
    ['Use filter views to find your players. Leave player IDs and rows in place.'],
    ['Officer notes stay in the private archive until access has been verified.'],
    ['Manual sync is being tested. Keep your original data until the app confirms a sync.'],
  ];
  const tabs = [
    ['Instructions', instructions],
    ...allianceTabs.map(name => [name, [directoryHeaders, ...migration.directories[name]]]),
    ['Change history', history],
    ['Player registry', [[...directoryHeaders.slice(0, noteColumn), 'Membership status',
      'Membership verified (UTC)', 'Profile updated (UTC)', 'Labyrinth score', 'Joiner heroes',
      'Hero records updated (UTC)', 'TAL power', 'Foundry recorded (UTC)', 'Canyon recorded (UTC)',
      'TAL recorded (UTC)', 'Voice chat', 'Reliable', 'Understands strategy', 'Tiers updated (UTC)'],
    ...migration.registry]],
    ['Sync metadata', [['Schema version', 1], ['Migration stage', 'Isolated verification']]],
  ];
  const requests = [{updateSpreadsheetProperties: {
    properties: {title: 'State 3573 · Leadership', timeZone: 'Etc/UTC'}, fields: 'title,timeZone',
  }}];

  for (const [index, [title, rows]] of tabs.entries()) {
    const sheetId = sheetIdStart + index;
    const allianceIndex = allianceTabs.indexOf(title);
    const directory = allianceIndex >= 0;
    const hidden = ['Player registry', 'Sync metadata'].includes(title);
    const columnCount = Math.max(4, ...rows.map(row => row.length));
    const rowCount = Math.max(100, rows.length + 20);
    requests.push({addSheet: {properties: {sheetId, title, index, hidden,
      gridProperties: {rowCount, columnCount, frozenRowCount: 1, frozenColumnCount: directory ? 2 : 0},
      ...(directory && {tabColorStyle: {rgbColor: rgb(colours[allianceIndex])}}),
    }}});
    requests.push({updateCells: {start: {sheetId}, rows: cells(rows), fields: 'userEnteredValue'}});
    requests.push({repeatCell: {
      range: {sheetId, endRowIndex: 1, endColumnIndex: columnCount},
      cell: {userEnteredFormat: {backgroundColor: rgb('#dce9e0'), textFormat: {bold: true}}},
      fields: 'userEnteredFormat',
    }});
    const protect = range => ({addProtectedRange: {protectedRange: {range, warningOnly: false}}});
    if (!directory) {
      requests.push(protect({sheetId}));
      if (title === 'Instructions') requests.push({updateDimensionProperties: {
        range: {sheetId, dimension: 'COLUMNS', startIndex: 0, endIndex: 1},
        properties: {pixelSize: 680}, fields: 'pixelSize',
      }});
      continue;
    }
    requests.push(protect({sheetId, endColumnIndex: editableStart}),
      protect({sheetId, endRowIndex: 1, startColumnIndex: editableStart, endColumnIndex: noteColumn}),
      protect({sheetId, startColumnIndex: noteColumn}));
    requests.push({updateDimensionProperties: {
      range: {sheetId, dimension: 'COLUMNS', startIndex: 0, endIndex: columnCount},
      properties: {pixelSize: 152}, fields: 'pixelSize',
    }});
    requests.push({repeatCell: {
      range: {sheetId, startRowIndex: 1, endColumnIndex: editableStart},
      cell: {userEnteredFormat: {backgroundColor: rgb('#f0f2f2')}},
      fields: 'userEnteredFormat.backgroundColor',
    }});
    const tierRange = {sheetId, startRowIndex: 1, startColumnIndex: 6, endColumnIndex: 9};
    requests.push({setDataValidation: {range: tierRange, rule: {
      condition: {type: 'ONE_OF_LIST', values: TIER_OPTIONS.map(userEnteredValue => ({userEnteredValue}))},
      strict: true, showCustomUi: true,
    }}});
    requests.push({addConditionalFormatRule: {index: 0, rule: {ranges: [tierRange], booleanRule: {
      condition: {type: 'TEXT_CONTAINS', values: [{userEnteredValue: 'Helios'}]},
      format: {backgroundColor: rgb('#d9efdd')},
    }}}});
    const range = {sheetId, startRowIndex: 0, endRowIndex: rowCount, startColumnIndex: 0, endColumnIndex: columnCount};
    for (const [column, label] of [[6, 'Helios infantry'], [8, 'Helios marksmen']]) {
      requests.push({addFilterView: {filter: {title: label, range, criteria: {
        [column]: {condition: {type: 'TEXT_CONTAINS', values: [{userEnteredValue: 'Helios'}]}},
      }}}});
    }
    for (const [column, label] of [[9, 'Highest Foundry troop power'], [10, 'Highest Canyon Clash troop power']]) {
      requests.push({addFilterView: {filter: {title: label, range, sortSpecs: [
        {dimensionIndex: column, sortOrder: 'DESCENDING'},
      ]}}});
    }
  }
  return requests;
}
