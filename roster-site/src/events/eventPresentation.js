import {EVENT_NAMES} from '../../../src/services/eventPlanner.js';

export const percent = value => value == null ? '—' : value + '%';
export const utcTime = value => Number.isFinite(value) ? new Date(value).toISOString().slice(0,16).replace('T',' · ') + ' UTC' : 'Schedule unavailable';
export const legionTitle = event => event.alliance + ' · Legion ' + event.legion;
export const eventTitle = event => EVENT_NAMES[event.kind] + ' · ' + legionTitle(event);
export const noShowLabel = count => count + (count === 1 ? ' no-show' : ' no-shows');
export const playerName = row => row.player?.username || row.player?.alias || 'Player ' + row.id;

// Line icons for each event type, shared by the Events overview and Event history.
export const KIND_ICON_PATHS = {
  canyon: 'm3 20 6-15 4 7 4-5 5 13H3Z',
  foundry: 'M3 21V11l6-4v5l6-4v5l6-4v12H3Zm4-4h2m3 0h2m3 0h2M4 9V3h3v4',
  castle: 'M4 21V10h3v3h3v-3h4v3h3v-3h3v11H4Zm6 0v-4a2 2 0 0 1 4 0v4',
  tal: 'M8 4h8v5a4 4 0 0 1-8 0V4ZM5 5h3m8 0h3m-7 8v4m-4 4h8',
  frostdragon: 'M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9',
};
