const standardBuildings={Blue:['Prototype Site I','Boiler Room'],Yellow:['Prototype Site II','Central Transit Station'],Green:['Repair Facility I','Repair Facility III'],Pink:['Repair Facility II','Repair Facility IV']};
const buildingsFor = count => ({...standardBuildings, Purple:allBuildings,Teal:allBuildings,
 ...(count===2?{Blue:[...standardBuildings.Blue,...standardBuildings.Green],Yellow:[...standardBuildings.Yellow,...standardBuildings.Pink]}:
 count===3?{Green:[...standardBuildings.Green,...standardBuildings.Pink]}:{})});
const allBuildings=Object.values(standardBuildings).flat();
export function buildingSlots(colours,order){
 const valid=Array.isArray(order)?order.filter(c=>colours.includes(c)):[];
 const teams=[...new Set([...valid,...colours])];
 const defaults=buildingsFor(colours.length);
 return {teams,buildings:Object.fromEntries(teams.map((team,i)=>[team,defaults[colours[i]]]))};
}
export function exchangeBuildings(plan,colours,a,b){
 const {teams,buildings}=buildingSlots(colours,plan.buildingOrder);
 if(a===b||!teams.includes(a)||!teams.includes(b))return null;
 const buildingOrder=teams.map(c=>c===a?b:c===b?a:c);
 const assignments={...plan.assignments};
 for(const [id,team] of Object.entries(plan.teams||{})){
  if(team!==a&&team!==b)continue;
  const target=buildings[team===a?b:a];
  const index=buildings[team].indexOf(assignments[id]);
  assignments[id]=target[index]??target[0];
 }
 return {buildingOrder,assignments,teamRevision:(plan.teamRevision||0)+1};
}


// Specialists occupy the final slots. Redistribute the eight opening sites over the remaining teams.
export function openingSlots(colours,order,config={},duties={},map={}){
 const slots=buildingSlots(colours,order)
 const n=colours.length-Number(!!config.gather)-Number(!!config.loot)
 const positions={}
 if(n<colours.length){
  const defaults=n===1?{Blue:allBuildings}:buildingsFor(n)
  slots.teams.forEach((team,i)=>{
   slots.buildings[team]=i<n?defaults[colours[i]]:[i===n&&config.gather?'Gathering':'Looting']
  })
 }
 slots.teams.forEach((team,i)=>{
  positions[team]=i<n&&n>1?colours[i]:null
  for(const duty of ['Gathering','Looting'])if(Object.keys(duties).some(id=>map[id]===team&&duties[id]===duty)&&!slots.buildings[team].includes(duty))slots.buildings[team]=[...slots.buildings[team],duty]
 })
 return {...slots,positions}
}
