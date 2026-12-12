import {useState} from 'react';
import {reviewPlan,battleInstructions} from '../../../src/services/planReview.js';
import {copyPlannerText} from '../planner/copyPlannerText.js';

// Read-only review of the plan as it stands. It stores nothing; "Ready for battle" simply means every
// requirement is currently met. Roster capacity is not a requirement.
export function PlanReview({plan,kind,start,conflicts=0,title,alliance,legion,teams,onGo,style,btn}) {
  const [copied,setCopied]=useState('');
  const review=reviewPlan({plan,start,kind,crossLegionConflicts:conflicts});
  const startLabel=start==null?'':new Date(start).toISOString().slice(11,16)+' UTC';
  const copy=async()=>setCopied(await copyPlannerText(battleInstructions({title,alliance,legion,startLabel,teams}))?'Battle instructions copied':'Copy failed. Select the text and copy manually.');
  return <section style={style} aria-label={kind==='foundry'?'Individual assignments':review.headline} data-testid="plan-review">
    <h2 style={{fontSize:19,margin:'0 0 8px',color:review.ready?'#8dccb3':'#eef5fc'}}>{kind==='foundry'?'Individual assignments':review.headline}</h2>
    <ul style={{listStyle:'none',margin:0,padding:0,display:'grid',gap:6}}>
      {review.items.map(item=><li key={item.id}>
        {item.met
          ? <span><span aria-hidden="true">✓ </span><span style={{position:'absolute',width:1,height:1,overflow:'hidden',clip:'rect(0 0 0 0)'}}>Done: </span>{item.label}{start!=null&&item.id==='time'?' · '+startLabel:item.detail?' · '+item.detail:''}</span>
          : <button type="button" style={{...btn,width:'100%',textAlign:'left'}} onClick={()=>onGo(item.view)}>{item.open}</button>}
      </li>)}
    </ul>
    <button type="button" style={{...btn,width:'100%',marginTop:12}} onClick={copy} disabled={!!conflicts||!review.capacity.combatants}>Copy battle instructions</button>
    {copied&&<p role="status" style={{fontSize:12,color:'#a9bfd0',margin:'8px 0 0'}}>{copied}</p>}
  </section>;
}
