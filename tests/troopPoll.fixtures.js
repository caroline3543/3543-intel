// Converts the approved fixture file into app-shaped players (alliances use the current names).
import {readFileSync} from 'node:fs';
import {currentAllianceTag} from '../src/services/formerAllianceNames.js';
export const fixture = JSON.parse(readFileSync(new URL('./fixtures/troop-poll-fixtures.json', import.meta.url), 'utf8'));
export const toPlayer = (p, index) => ({
  id: p.id, fid: String(820000000 + index + 1), username: p.username, allianceTag: currentAllianceTag(p.alliance), allianceRank: 'R3',
  troops: {...p.troops}, pastUsernames: p.previousNames || [], membershipStatus: 'active', profileLastUpdated: '2026-12-01T00:00:00.000Z',
});
export const fixturePlayers = () => fixture.players.map(toPlayer);
