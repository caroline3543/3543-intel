import {PlayerAvatar} from '../../../../src/components/players/PlayerAvatar.jsx';
import {TroopEditor,CardTroopsContext} from './TroopEditor.jsx';
import {exactNumber,signed,utc,ageLabel,locationLabel} from '../core.js';

const TROOPS=[['infantry','Inf'],['lancer','Lan'],['marksman','Mar']];
export function TroopTiers({tiers}){
 const parts=TROOPS.filter(([k])=>tiers?.[k]);
 if(!parts.length)return <span className="muted">Unknown</span>;
 return <span>{parts.map(([k,l])=><span className="chip" key={k}>{l} {tiers[k]}</span>)}</span>;
}
// Score text. Unknown is a word, never "0"; last-known values carry their date.
export const ScoreText=({lab,lastKnown=false})=>lab?<span>{exactNumber(lab.score)}</span>:<span className="muted">Unknown</span>;

function Primary({row,sort}){
 if(sort==='power')return <div className="num"><div className="intel-score">{exactNumber(row.power)}</div><small>City power</small></div>;
 if(sort==='growth')return <div className="num"><div className="intel-score">{row.growth?signed(row.growth.delta):'—'}</div><small>Score growth</small></div>;
 if(sort==='rank')return <div className="num"><div className="intel-score">{row.lab?.rank!=null?'#'+row.lab.rank:'—'}</div><small>{row.lab?.rank!=null?'State Labyrinth rank':'Not on state top 100'}</small></div>;
 return <div className="num"><div className="intel-score">{row.lab?exactNumber(row.lab.score):'Unknown'}</div><small>Labyrinth score</small>{row.lab&&row.lastKnown&&(row.locationStatus==='unlocated'||(!row.allianceKey&&row.locationStatus!=='none')?<div><small className="warn">Last known · {utc(row.lab.at).slice(0,10)}</small></div>:<div><small className="muted">Observed {utc(row.lab.at).slice(0,10)}</small></div>)}</div>;
}
export function PlayerCard({row,sort='lab',expanded,onToggle,children}){
 const id='pc-'+row.id;
 return <article className="intel-card" data-fid={row.fid}>
  <button type="button" className="intel-card-main" aria-expanded={expanded} aria-controls={id} onClick={onToggle}>
   <div className="row" style={{flexWrap:'nowrap',alignItems:'flex-start'}}>
    <PlayerAvatar player={{username:row.name}} size={34}/>
    <div className="grow"><div className="intel-name">{row.name} {row.furnace&&<span className="gold">{row.furnace}</span>}{row.watch&&<span className="warn" aria-label="On watchlist"> ★</span>}</div>
     <small>{row.where}</small></div>
    <Primary row={row} sort={sort}/>
   </div>
  </button>
  <div className="intel-card-troops"><TroopEditor fid={row.fid} compact/></div>
  {expanded&&<div className="intel-detail" id={id}><CardTroopsContext.Provider value={true}>{children}</CardTroopsContext.Provider></div>}
 </article>;
}
export function PlayerTable({rows,columns,expandedId,onToggle,renderDetail,caption}){
 return <div className="intel-table-wrap" tabIndex={0} role="region" aria-label={caption}>
  <table><caption className="sr-only">{caption}</caption>
   <thead><tr>{columns.map(c=><th key={c.key} scope="col">{c.label}</th>)}</tr></thead>
   <tbody>{rows.map(r=>[
    <tr key={r.id}>{columns.map((c,i)=><td key={c.key}>{i===0
     ?<button type="button" className="quiet" style={{minHeight:44,padding:'0 0',textAlign:'left'}} aria-expanded={expandedId===r.id} onClick={()=>onToggle(r.id)}><span className="intel-name">{r.name}</span><br/><small>{r.where}</small></button>
     :c.render(r)}</td>)}</tr>,
    expandedId===r.id&&<tr key={r.id+'-d'}><td colSpan={columns.length}><div className="intel-detail" style={{border:0,margin:0,padding:0}}>{renderDetail(r)}</div></td></tr>])}</tbody>
  </table></div>;
}
export const standardColumns=[
 {key:'name',label:'Player'},
 {key:'lab',label:'Labyrinth score',render:r=>r.lab?<span>{exactNumber(r.lab.score)}{r.lastKnown&&<><br/><small className="warn">Last known</small></>}</span>:<span className="muted">Unknown</span>},
 {key:'rank',label:'State rank',render:r=>r.lab?.rank!=null?'#'+r.lab.rank:'—'},
 {key:'power',label:'City power',render:r=>exactNumber(r.power)},
 {key:'growth',label:'Change',render:r=>r.growth?signed(r.growth.delta):'—'},
];
export function Kv({k,children}){return <div className="intel-kv"><span>{k}</span><span>{children}</span></div>;}
export function whereLabel(row){
 if(row.allianceKey)return locationLabel(row.allianceKey);
 if(row.locationStatus==='none')return 'No alliance'+(row.state?' · S'+row.state:'');
 return 'Location unknown'+(row.state?' · last in S'+row.state:'');
}
export {ageLabel};
