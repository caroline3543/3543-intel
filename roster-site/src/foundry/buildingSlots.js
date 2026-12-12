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
