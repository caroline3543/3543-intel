import {EVENT_NAMES} from '../../../src/services/eventPlanner.js';

export const percent = value => value == null ? '—' : value + '%';
export const utcTime = value => Number.isFinite(value) ? new Date(value).toISOString().slice(0,16).replace('T',' · ') + ' UTC' : 'Schedule unavailable';
export const legionTitle = event => event.alliance + ' · Legion ' + event.legion;
export const eventTitle = event => EVENT_NAMES[event.kind] + ' · ' + legionTitle(event);
export const noShowLabel = count => count + (count === 1 ? ' no-show' : ' no-shows');
export const playerName = row => row.player?.username || row.player?.alias || 'Player ' + row.id;
