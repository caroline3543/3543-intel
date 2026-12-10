// Screenshots of Members at several widths, expanded and collapsed sidebar.  node tests/3573-members-responsive-capture.mjs <dir> [widths]
import {mkdir} from 'node:fs/promises';
import {launch, session, startServer, stamp, workspaceFixture} from './troopPoll.harness.mjs';
const out = process.argv[2] || '/tmp/members-capture';
const widths = (process.argv[3] || '390,834,1194,1440').split(',').map(Number);
await mkdir(out, {recursive: true});
const names = ['BeeBoo', 'mini Kurtis', 'Jiang', 'KING', 'Saqib911', 'LADY HAZMAT', '꧁༺Decorative Very Long Username Example༻꧂', 'Nata', 'Tina', 'WIZARD'];
const tags = ['WAR', 'WAR', 'WAR', 'BAD', 'ARC', 'HOT', 'HOT', 'BAD', 'HOT', 'BAD'];
const tiers = [['FC6', 'FC6', 'FC6'], [null, null, null], ['FC7', 'FC7', 'FC7'], ['FC3', 'FC4', 'FC3'], ['Helios FC8', 'FC8', 'FC8'], ['Helios FC8', 'Helios FC8', 'Helios FC8'], ['Helios FC8', 'Helios FC8', 'Helios FC8'], ['FC7', 'FC7', 'FC6'], ['FC8', 'FC8', 'FC8'], ['FC7', 'FC7', 'FC7']];
const named = names.map((username, i) => ({id: 'p' + i, fid: String(830000200 + i), username, allianceTag: tags[i], allianceRank: 'R3', furnaceLevel: 'FC' + (4 + i % 5), power: 1100000000 - i * 90000000,
  membershipLastSuccessfulAt: stamp, troops: {infantry: tiers[i][0], lancer: tiers[i][1], marksman: tiers[i][2]}}));
// A full roster (so the first-run alliance panel is absent) whose top-power players are the named ones.
const base = workspaceFixture();
const data = {...base, players: [...named, ...base.players.map(p => ({...p, power: 1000}))]};
const server = await startServer(4301), browser = await launch();
try {
  for (const width of widths) for (const state of width < 768 ? ['mobile'] : ['expanded', 'collapsed']) {
    const height = width < 768 ? 844 : width === 834 ? 1194 : width === 768 ? 1024 : width === 1194 ? 834 : 900;
    const ctl = await session(browser, server.origin, {width, height, data, init: `localStorage.setItem('caroline3573_nav_collapsed','${state === 'collapsed' ? 1 : 0}')`});
    await ctl.page.locator('.caroline-roster-cards > article').first().waitFor();
    await ctl.page.waitForTimeout(450);
    await ctl.page.screenshot({path: `${out}/${width}-${state}.png`});
    await ctl.context.close();
  }
} finally { await browser.close(); server.stop(); }
console.log('captured', out);
