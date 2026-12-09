import test from 'node:test';
import assert from 'node:assert/strict';
import {troopStatus,troopProfile,heliosTotals,matchHelios,matchingRuleApplies,selectionLabel,ruleLabel} from '../roster-site/src/compare/troops.js';
import {classifyFurnace,furnaceDistribution,BINS} from '../roster-site/src/compare/furnace.js';
import {formatPower,powerSummary} from '../roster-site/src/compare/power.js';
import {topLabyrinth,labWarnings,combinedRanking} from '../roster-site/src/compare/labyrinth.js';
import {sourceId,parseSourceId,validSelection,resolveAll,listSources,nameSources,searchSources,externalFromRoster} from '../roster-site/src/compare/sources.js';
import {analyse,DEFAULT_HELIOS} from '../roster-site/src/compare/engine.js';
import {buildReport,defaultTitle} from '../roster-site/src/compare/report.js';
import {compareState,parseStored,requestCompare,takeIntent} from '../roster-site/src/compare/state.js';

const H='Helios FC8',N='FC8';
const member=(i,t={},extra={})=>({fid:String(1000+i),name:'P'+i,furnace:'FC7',power:1e9,lab:null,troops:troopProfile(t),...extra});
const roster=list=>list.map((t,i)=>member(i,t));

test('troop status: Helios yes, other known tier no, blank unknown', () => {
  assert.equal(troopStatus('Helios FC5'),'yes');
  assert.equal(troopStatus('T11 / Helios'),'yes');
  assert.equal(troopStatus('FC8'),'no');
  assert.equal(troopStatus('T10'),'no');
  assert.equal(troopStatus(''),'unknown');
  assert.equal(troopStatus(undefined),'unknown');
  assert.equal(troopStatus('???'),'unknown');
});

test('partially known player: counts as confirmed Helios and inclusive match, not exact or exactly-two', () => {
  const p=[{infantry:H,marksman:H}];            // lancer unknown
  const m=roster(p);
  assert.equal(heliosTotals(m).confirmed,1);
  const inc=matchHelios(m,{mode:'types',types:['infantry','marksman'],exact:false});
  assert.equal(inc.matching,1);
  const ex=matchHelios(m,{mode:'types',types:['infantry','marksman'],exact:true});
  assert.equal(ex.matching,0);assert.equal(ex.possible,1);assert.equal(ex.state,'zero-unconfirmed');
  const two=matchHelios(m,{mode:'count',count:2});
  assert.equal(two.matching,0);assert.equal(two.possible,1);
  assert.equal(heliosTotals(m).incomplete,1);
});

test('one confirmed Helios type with two unknown is never classified as exactly one', () => {
  const m=roster([{infantry:H}]);
  const one=matchHelios(m,{mode:'count',count:1});
  assert.equal(one.matching,0);assert.equal(one.possible,1);
  assert.equal(heliosTotals(m).confirmed,1);
  const onlyInf=matchHelios(m,{mode:'types',types:['infantry'],exact:true});
  assert.equal(onlyInf.matching,0);
  assert.equal(matchHelios(m,{mode:'types',types:['infantry'],exact:false}).matching,1);
});

test('fully known players classify exactly', () => {
  const m=roster([
    {infantry:H,lancer:N,marksman:N},      // exactly one: infantry
    {infantry:H,lancer:H,marksman:N},      // exactly two
    {infantry:H,lancer:N,marksman:H},      // exactly two
    {infantry:H,lancer:H,marksman:H},      // three
    {infantry:N,lancer:N,marksman:N},      // none
  ]);
  assert.equal(heliosTotals(m).confirmed,4);
  assert.equal(matchHelios(m,{mode:'count',count:1}).matching,1);
  assert.equal(matchHelios(m,{mode:'count',count:2}).matching,2);
  assert.equal(matchHelios(m,{mode:'count',count:3}).matching,1);
  const incIM=matchHelios(m,{mode:'types',types:['infantry','marksman'],exact:false});
  assert.equal(incIM.matching,2);                       // inf+mar and inf+lan+mar
  const exIM=matchHelios(m,{mode:'types',types:['infantry','marksman'],exact:true});
  assert.equal(exIM.matching,1);
  assert.equal(matchHelios(m,{mode:'types',types:['infantry','lancer','marksman'],exact:true}).matching,1);
  assert.equal(matchHelios(m,{mode:'types',types:['infantry','lancer','marksman'],exact:false}).matching,1);
});

test('all seven combinations, inclusive and exact, are consistent', () => {
  const T=['infantry','lancer','marksman'];
  const combos=[[0],[1],[2],[0,1],[0,2],[1,2],[0,1,2]];
  const m=roster(combos.map(c=>Object.fromEntries(T.map((k,i)=>[k,c.includes(i)?H:N]))));
  for(const sel of combos){
   const types=sel.map(i=>T[i]);
   const inc=matchHelios(m,{mode:'types',types,exact:false}).matching;
   const ex=matchHelios(m,{mode:'types',types,exact:true}).matching;
   assert.equal(inc,combos.filter(c=>sel.every(i=>c.includes(i))).length);
   assert.equal(ex,1);
  }
});

test('unknown is never read as non-Helios; completely unknown players match nothing', () => {
  const m=roster([{},{},{}]);
  const t=heliosTotals(m);
  assert.equal(t.confirmed,0);assert.equal(t.noInformation,3);assert.equal(t.incomplete,3);
  const r=matchHelios(m,{mode:'types',types:['infantry'],exact:false});
  assert.equal(r.matching,0);assert.equal(r.possible,3);assert.equal(r.state,'zero-unconfirmed');
});

test('confirmed zero is distinguishable from zero with incomplete information', () => {
  const known=roster([{infantry:N,lancer:N,marksman:N},{infantry:N,lancer:N,marksman:N}]);
  assert.equal(matchHelios(known,{mode:'count',count:3}).state,'confirmed-zero');
  const unknown=roster([{infantry:N,lancer:N}]);               // marksman unknown
  assert.equal(matchHelios(unknown,{mode:'count',count:1}).state,'zero-unconfirmed');
  assert.equal(matchHelios(unknown,{mode:'count',count:3}).state,'confirmed-zero');   // two confirmed non-Helios rule it out
});

test('no selection returns an invalid result, not a misleading zero', () => {
  const r=matchHelios(roster([{infantry:H}]),{mode:'types',types:[],exact:false});
  assert.equal(r.valid,false);assert.equal(r.state,'no-selection');
});

test('matching control is hidden when all three types selected; labels', () => {
  assert.equal(matchingRuleApplies({mode:'types',types:['infantry','lancer','marksman']}),false);
  assert.equal(matchingRuleApplies({mode:'types',types:['infantry']}),true);
  assert.equal(matchingRuleApplies({mode:'count',count:2}),false);
  assert.equal(selectionLabel({mode:'count',count:1}),'Exactly 1 Helios type');
  assert.equal(ruleLabel({mode:'types',types:['infantry'],exact:true}),'Only selected types');
});

test('each player is counted once; percentages use the whole roster', () => {
  const m=roster([{infantry:H},{infantry:H},{}]);
  const t=heliosTotals(m);
  assert.equal(t.roster,3);assert.equal(t.confirmed,2);assert.ok(Math.abs(t.pct-200/3)<1e-9);
});

test('furnace: six bins, FC1–4 aggregated, unknown never Pre-FC, reconciles with roster', () => {
  assert.deepEqual([...BINS],['Pre-FC','FC1–4','FC5','FC6','FC7','FC8']);
  const labels=['F29','F34','FC1','FC2','FC3','FC4','FC5','FC6','FC7','FC8','FC9','FC10',null,'','banana',undefined];
  const d=furnaceDistribution(labels.map((f,i)=>member(i,{},{furnace:f})));
  assert.deepEqual(d.bins.map(b=>b.count),[2,4,1,1,1,1]);
  assert.equal(d.levels.FC3,1);assert.equal(d.levels['Pre-FC'],2);
  assert.equal(d.unknown,4);                       // null, '', banana, undefined
  assert.equal(d.unsupported.count,2);              // FC9, FC10
  assert.equal(d.reconciles,true);
  assert.equal(d.bins.reduce((n,b)=>n+b.count,0)+d.unknown+d.unsupported.count,d.roster);
  assert.equal(classifyFurnace(null).kind,'unknown');
  assert.notEqual(classifyFurnace('garbage').bin,0);
});

test('furnace percentages use the full roster including unknown', () => {
  const d=furnaceDistribution([member(1,{},{furnace:'FC8'}),member(2,{},{furnace:null}),member(3,{},{furnace:null}),member(4,{},{furnace:'FC8'})]);
  assert.equal(d.bins[5].pct,50);assert.equal(d.unknownPct,50);
});

test('city power displays two decimals and never feeds back into calculation', () => {
  assert.equal(formatPower(423330000),'423.33M');
  assert.equal(formatPower(500000000),'500.00M');
  assert.equal(formatPower(98500000),'98.50M');
  assert.equal(formatPower(1120000000),'1.12B');
  assert.equal(formatPower(42860000000),'42.86B');
  assert.equal(formatPower(999996000),'1.00B');
  assert.equal(formatPower(null),'—');
  const m=[member(1,{},{power:1234567}),member(2,{},{power:1234567}),member(3,{},{power:null})];
  const s=powerSummary(m);
  assert.equal(s.total,2469134);assert.equal(s.average,1234567);   // exact raw values
  assert.equal(s.known,2);assert.equal(s.missing,1);assert.equal(s.complete,false);
  assert.equal(powerSummary([]).average,null);
});

test('labyrinth: six scores give six confirmed and four unavailable, never zero', () => {
  const m=Array.from({length:6},(_,i)=>member(i,{},{lab:9000000-i,labScope:'state:3573'}));
  m.push(member(9,{},{lab:null}));
  const t=topLabyrinth(m);
  assert.equal(t.available,6);assert.equal(t.unavailable,4);assert.equal(t.status,'partial');
  assert.equal(t.positions.filter(Boolean).length,6);assert.equal(t.positions[6],null);
  assert.equal(t.top[0].score,9000000);                      // exact integer, unabbreviated
  assert.equal(topLabyrinth([member(1)]).status,'unavailable');
  const ten=Array.from({length:12},(_,i)=>member(i,{},{lab:100+i}));
  assert.equal(topLabyrinth(ten).status,'verified');assert.equal(topLabyrinth(ten).top.length,10);
});

test('labyrinth: a zero score is a real score, missing is not', () => {
  const t=topLabyrinth([member(1,{},{lab:0}),member(2,{},{lab:null})]);
  assert.equal(t.available,1);assert.equal(t.top[0].score,0);
});

test('labyrinth warnings: mixed scopes and far-apart observation dates', () => {
  const a=topLabyrinth([member(1,{},{lab:5,labScope:'state:3573:top100',labAt:'2026-12-01T00:00:00Z'})]);
  const b=topLabyrinth([member(2,{},{lab:6,labScope:'state:3581:roster',labAt:'2026-11-01T00:00:00Z'})]);
  const w=labWarnings([a,b]);
  assert.ok(w.some(x=>/different kinds/.test(x)));
  assert.ok(w.some(x=>/week apart/.test(x)));
  assert.deepEqual(labWarnings([a,a]),[]);
});

test('combined ranking does not double-count a player in overlapping sources', () => {
  const a={source:'A',entries:[{fid:'1',name:'Raven',score:900,at:'2026-12-02T00:00:00Z'},{fid:'2',name:'Ash',score:800,at:null}]};
  const b={source:'B',entries:[{fid:'1',name:'Raven',score:850,at:'2026-11-20T00:00:00Z'}]};
  const r=combinedRanking([a,b]);
  assert.equal(r.length,2);
  assert.equal(r[0].fid,'1');assert.equal(r[0].others.length,1);
  assert.equal(r[0].others[0].source,'B');assert.equal(r[0].others[0].at,'2026-11-20T00:00:00Z');
});

test('source ids are stable and round-trip', () => {
  for(const id of [sourceId.own('HOT'),sourceId.alliance('3581:ACE'),sourceId.external(3568,'ICE'),sourceId.snapshot('snap_x1','latest'),sourceId.collection('c_1','capture'),sourceId.team('t9')]){
   assert.ok(parseSourceId(id),id);
  }
  assert.deepEqual(parseSourceId('snap:snap_a:b:latest'),{type:'snap',id:'snap_a:b',mode:'latest'});
  assert.equal(parseSourceId('nonsense'),null);
  assert.equal(validSelection(['own:ARC','own:HOT']),true);
  assert.equal(validSelection(['own:ARC']),false);
  assert.equal(validSelection(['own:A','own:B','own:C','own:D','own:E']),false);
  assert.equal(validSelection(['own:ARC','own:ARC']),false);
});

const players=(tag,n,extra={})=>Array.from({length:n},(_,i)=>({id:tag+i,fid:String(5000+i+(tag==='HOT'?1000:0)),username:tag+'-p'+i,allianceTag:tag,furnaceLevel:i%2?'FC8':'FC7',power:1e9+i,
  troops:{infantry:i%3?'Helios FC8':'FC8'},...extra}));
const ctx={store:null,players:[...players('ARC',5),...players('HOT',3),{id:'x',fid:'9',username:'Gone',allianceTag:'ARC',membershipStatus:'transferred_out'}],plan:null,external:{}};

test('own alliances resolve from Members without transferred players; read-only', () => {
  const before=JSON.stringify(ctx.players);
  const [arc]=resolveAll([sourceId.own('ARC')],ctx);
  assert.equal(arc.rosterSize,5);assert.equal(arc.state,'3573');assert.equal(arc.current,true);
  assert.equal(JSON.stringify(ctx.players),before);
});

test('same alliance tag in different states and current vs saved get distinct short names', () => {
  const ext={...ctx,external:{
   [sourceId.external(3581,'ACE')]:externalFromRoster(3581,'ACE',[{fid:'7001',name:'A',power:5,level:'FC7',labScore:null}],'2026-12-01T00:00:00Z'),
   [sourceId.external(3568,'ACE')]:externalFromRoster(3568,'ACE',[{fid:'7002',name:'B',power:6,level:'FC8',labScore:null}],'2026-12-01T00:00:00Z')}};
  const named=nameSources(resolveAll([sourceId.external(3581,'ACE'),sourceId.external(3568,'ACE'),sourceId.own('ARC')],ext));
  assert.deepEqual(named.map(s=>s.short),['ACE · S3581','ACE · S3568','ARC']);
});

test('looked-up alliances carry no troop data: every type unknown', () => {
  const e=externalFromRoster(3581,'ACE',[{fid:'7001',name:'A',power:5,level:'FC7',labScore:null}],'2026-12-01T00:00:00Z');
  assert.deepEqual(e.members[0].troops,{infantry:'unknown',lancer:'unknown',marksman:'unknown'});
  assert.equal(e.members[0].lab,null);
});

test('search by tag, state and name; different roster sizes flagged', () => {
  const list=listSources(ctx);
  assert.equal(list.own.length,2);
  assert.deepEqual(searchSources(list.own,'hot').map(s=>s.tag),['HOT']);
  assert.equal(searchSources(list.own,'3573').length,2);
  assert.equal(searchSources(list.own,'zzz').length,0);
  const a=analyse(resolveAll([sourceId.own('ARC'),sourceId.own('HOT')],ctx).map((s,i)=>({...s,short:s.tag})));
  assert.match(a.sizeNote,/5/);
});

test('report reproduces the displayed figures and uses only the current Helios selection', () => {
  const src=nameSources(resolveAll([sourceId.own('ARC'),sourceId.own('HOT')],ctx));
  const h={mode:'types',types:['infantry'],exact:false,count:2};
  const a=analyse(src,h);
  const quick=buildReport({sources:src,helios:h,detail:'quick',now:Date.parse('2026-12-09T00:00:00Z')});
  const full=buildReport({sources:src,helios:h,detail:'full',now:Date.parse('2026-12-09T00:00:00Z')});
  for(const r of a.rows){
   const t=r.helios.totals,m=r.helios.match;
   assert.ok(quick.includes('Confirmed Helios players: '+t.confirmed+' of '+t.roster));
   assert.ok(quick.includes('Infantry · Including other types: '+m.matching+' of '+m.roster));
   assert.ok(quick.includes('FC7: '+r.furnace.bins[4].count)&&quick.includes('FC8: '+r.furnace.bins[5].count));
   assert.ok(!quick.includes('Pre-FC:'));
   assert.ok(full.includes('Pre-FC: '+r.furnace.bins[0].count));
  }
  assert.ok(!/Exactly 2/.test(full)&&!/Marksman/.test(full));    // no auto-generated combinations
  assert.ok(full.includes('Percentages use the full roster'));
  assert.match(quick,/Recorded city power|City power/);
  assert.ok(full.includes('3573'));
});

test('report: optional metrics, custom title, incomplete-information warnings', () => {
  const src=nameSources(resolveAll([sourceId.own('ARC'),sourceId.own('HOT')],ctx));
  const r=buildReport({sources:src,helios:DEFAULT_HELIOS,detail:'quick',title:'Leaders sync',metrics:{furnace:false,helios:true,power:false,lab:false}});
  assert.ok(r.startsWith('**Leaders sync**'));
  assert.ok(!/City power/.test(r)&&!/Labyrinth/.test(r));
  assert.match(r,/Helios counts are confirmed players only/);
  assert.match(defaultTitle(src),/ARC vs HOT/);
});

test('selection state: persists, validates, tracks recents, survives unavailable storage', () => {
  const mem=new Map();
  globalThis.localStorage={getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,v)};
  compareState.reset();
  compareState.apply(['own:ARC','own:HOT','bogus']);
  assert.deepEqual(compareState.get().ids,['own:ARC','own:HOT']);
  assert.equal(compareState.get().recents.length,1);
  compareState.reset();
  assert.deepEqual(compareState.get().ids,['own:ARC','own:HOT']);        // reloaded from storage
  assert.deepEqual(parseStored('not json'),{ids:[],recents:[]});
  globalThis.localStorage={getItem(){throw new Error('blocked');},setItem(){throw new Error('blocked');}};
  compareState.reset();compareState.apply(['own:ARC','own:ICE']);
  assert.equal(compareState.get().persisted,false);
  assert.deepEqual(compareState.get().ids,['own:ARC','own:ICE']);          // still works for this visit
  delete globalThis.localStorage;compareState.reset();
});

test('cross-workspace requests carry stable ids and are taken once', () => {
  requestCompare(['own:ARC','snap:s1:capture','junk'],{open:false});
  assert.deepEqual(takeIntent().ids,['own:ARC','snap:s1:capture']);
  assert.equal(takeIntent(),null);
});
