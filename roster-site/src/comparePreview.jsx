// Compare V9.1 design-review preview: serves entirely synthetic data from inside the page.
// It never contacts a real API, holds no credentials and sees no production data.
const ALLIANCES=[[3581,'ACE',98],[3581,'KNG',100],[3581,'FOX',92],[3568,'ICE',96],[3568,'WLF',89],[3601,'NVA',100]];
const NAMES=['Frost','Shadow','Valkyrie','Ghost','Atlas','Winter','Ember','Storm','Raven','Titan','Nova','Viper','Orion','Blaze'];
const fidOf=(state,a,i)=>String(800000000+state*1000+a*100+i);
const nameOf=(a,i)=>NAMES[(i*7+a*3)%NAMES.length]+(i%3===0?'King':i%3===1?'Blade':'')+(i+1)+(i===3&&a===0?' of the Everlasting Northern Wastes Legion':'');
const tick=()=>{const n=Number(sessionStorage.getItem('compare-preview-tick')||0)+1;sessionStorage.setItem('compare-preview-tick',String(n));return n;};
const tickNow=()=>Number(sessionStorage.getItem('compare-preview-tick')||0);
const labScore=(state,a,i,n)=>i<45?10_428_476-a*310_000-i*41_237+n*((i*13)%7)*9_000:null;
// From the third retrieval, some ACE members leave: they are missing from the roster and found elsewhere.
const moved=(a,i,n)=>n>=3&&a===0&&i%11===0&&i>0;
const members=(state,a,count,n)=>Array.from({length:count},(_,i)=>i).filter(i=>!moved(a,i,n)).map(i=>({chief_id:fidOf(state,a,i),kid:state,nick_name:nameOf(a,i),power:140_000_000-a*6_000_000-i*850_000+n*((i*5)%4)*90_000,furnace_level:55+((i*3+a)%26)}));
const ago=m=>new Date(Date.now()-m*60000).toISOString();
function lookup(b){
 const n=tickNow();
 if(b.action==='alliance'){
  const a=ALLIANCES.findIndex(x=>x[0]===Number(b.state)&&x[1]===String(b.tag).toUpperCase());
  if(a<0)return [404,{error:'Alliance not found in the synthetic data.'}];
  const [state,tag,count]=ALLIANCES[a];const idx=ALLIANCES.filter(x=>x[0]===state).findIndex(x=>x[1]===tag);
  return [200,{retrieved_at:new Date().toISOString(),data:{alliance:{abbr:tag,kid:state,name:tag+' Legion'},members:members(state,a,count,n)}}];
 }
 if(b.action==='rankings'&&b.board==='alliance_power'){
  const rows=ALLIANCES.filter(x=>x[0]===Number(b.state)).map(([s,t,c],i)=>({chief_id:String(i+1),nick_name:t+' Legion',abbr:t,rank:i+1,score:42_800_000_000-i*3_600_000_000}));
  return [200,{retrieved_at:new Date().toISOString(),data:{ok:true,kid:Number(b.state),board:'alliance_power',rows}}];
 }
 if(b.action==='rankings'&&b.board==='labyrinth'){
  const rows=[];ALLIANCES.forEach(([s,t,c],a)=>{if(s!==Number(b.state))return;for(let i=0;i<c;i++){const sc=labScore(s,a,i,n);if(sc!=null)rows.push({chief_id:fidOf(s,a,i),nick_name:nameOf(a,i),abbr:moved(a,i,n)?'ICE':t,score:sc});}});
  rows.sort((x,y)=>y.score-x.score);
  return [200,{retrieved_at:new Date().toISOString(),data:{ok:true,kid:Number(b.state),board:'labyrinth',captured_at:ago(20),rows:rows.slice(0,100).map((r,i)=>({...r,rank:i+1}))}}];
 }
 if(b.action==='player'){
  const f=String(b.fid);const state=Math.floor((Number(f)-800000000)/1000),a=Math.floor(((Number(f)-800000000)%1000)/100),i=Number(f)%100;
  const al=ALLIANCES[a];if(!al||al[0]!==state)return [404,{error:'Player not found in the synthetic data.'}];
  const gone=moved(a,i,n);
  return [200,{retrieved_at:new Date().toISOString(),data:{ok:true,chief_id:f,player:{chief_id:f,kid:gone?3568:state,nick_name:nameOf(a,i),power:140_000_000-a*6_000_000-i*850_000,furnace_level:55+((i*3+a)%26),alliance:gone?{abbr:'ICE',kid:3568}:{abbr:al[1],kid:state}}}}];
 }
 return [404,{error:'Not available in the preview.'}];
}

const OWN=[['ARC',103],['HOT',103]];
const H='Helios FC8',F='FC8';
const ownPlayers=()=>OWN.flatMap(([tag,count],a)=>Array.from({length:count},(_,i)=>{
 const lv=i<2?'FC5':i<6?'FC6':i<30?'FC7':i<88?'FC8':i<94?'FC3':i<98?'F31':null;
 const troop=k=>{const r=(i*7+k*5+a*3)%11;return r<5?H:r<8?F:r<10?undefined:'FC7';};
 const lab=i<45?10_842_176-a*400_000-i*61_237:null;
 return {id:'own-'+tag+'-'+i,fid:String(700000000+a*1000+i),username:(i===5?'Maximilian the Everlasting Northern Wastes Warden ':'')+['Saqib','Raven','Atlas','Ghost','Nova','Titan','Storm','Ash','Luna','Wolf'][i%10]+(i+1),alias:'',allianceTag:tag,membershipStatus:'confirmed',
  furnaceLevel:lv,power:i%17===9?undefined:380_000_000+((i*7919)%140)*1_000_000+a*9_000_000,troops:{infantry:troop(0),lancer:troop(1),marksman:troop(2)},
  providerRankings:lab!=null?{labyrinth:{rank:i+1+a*45,score:lab,stateId:'3573',retrievedAt:ago(240)}}:undefined,profileLastUpdated:ago(180)};
}));
const json=(status,body)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
const realFetch=window.fetch.bind(window);
window.fetch=async(input,init)=>{
 const url=new URL(typeof input==='string'?input:input.url,location.href);
 if(url.origin!==location.origin||!url.pathname.startsWith('/api/'))return realFetch(input,init);
 await new Promise(r=>setTimeout(r,120));
 if(url.pathname==='/api/session')return json(200,{authenticated:true,role:'leader'});
 if(url.pathname==='/api/workspace')return json(200,{data:{players:ownPlayers(),settings:{stateId:'3573'},events:[],customRoles:[]},revision:1,updatedAt:new Date().toISOString()});
 if(url.pathname==='/api/transfers')return json(200,{events:[]});
 if(url.pathname==='/api/membership-refresh')return json(200,{refresh:null});
 if(url.pathname==='/api/lookup'){
  const b=JSON.parse(init?.body||'{}');if(b.action==='alliance')tick();
  const [s,body]=lookup(b);return json(s,body);
 }
 return json(503,{error:'Not available in the preview.'});
};
const pill=document.createElement('div');
pill.textContent='Compare design preview · synthetic data · no live game data';
pill.setAttribute('role','note');
Object.assign(pill.style,{position:'fixed',top:'4px',left:'50%',transform:'translateX(-50%)',zIndex:'2147483000',background:'#352E20',color:'#FFB433',font:'600 11px system-ui,sans-serif',padding:'3px 10px',borderRadius:'999px',pointerEvents:'none',whiteSpace:'nowrap',maxWidth:'96vw',overflow:'hidden',textOverflow:'ellipsis'});
document.body.appendChild(pill);
import('./main.jsx');
