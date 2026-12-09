import {known} from '../intelligence/core.js';
// City power. Display values always carry exactly two decimals; calculations use raw numbers.
export function formatPower(value){
 if(!known(value))return '—';
 const v=Number(value);
 const units=[[1e9,'B'],[1e6,'M'],[1e3,'K']];
 for(let i=0;i<units.length;i++){
  const [size,suffix]=units[i];
  if(v>=size){
   const scaled=Math.round(v/size*100)/100;
   // 999.996M rounds to 1000.00M, which should read as 1.00B.
   if(scaled>=1000&&i>0)return (Math.round(v/units[i-1][0]*100)/100).toFixed(2)+units[i-1][1];
   return scaled.toFixed(2)+suffix;
  }
 }
 return v.toFixed(2);
}
export function powerSummary(members){
 const roster=members.length;
 const values=members.map(m=>m.power).filter(known).map(Number);
 const total=values.reduce((a,b)=>a+b,0);
 return {roster,known:values.length,missing:roster-values.length,total,
  average:values.length?total/values.length:null,complete:values.length===roster&&roster>0};
}
