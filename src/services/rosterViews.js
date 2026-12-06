import {EMPTY_FILTERS,TIER_FILTERS,TROOP_TYPE_FILTERS} from './rosterViewService.js';

const choices={
  tier:new Set(TIER_FILTERS.map(([value])=>value)),
  infantry:new Set(TROOP_TYPE_FILTERS.map(([value])=>value)),
  lancer:new Set(TROOP_TYPE_FILTERS.map(([value])=>value)),
  marksman:new Set(TROOP_TYPE_FILTERS.map(([value])=>value)),
  castleAvailability:new Set(['available','unavailable','unknown']),
};
export const rosterViewLimit=12;

export function rosterViewFilters(filters={}) {
  return Object.fromEntries(Object.entries(EMPTY_FILTERS).map(([key,initial])=>{
    const value=filters?.[key];
    if(typeof initial==='boolean')return [key,value===true];
    return [key,typeof value==='string'&&value.length<=60&&(!choices[key]||choices[key].has(value))?value:initial];
  }));
}

function definition(value) {
  return {
    filters:rosterViewFilters(value?.filters),
    sort:['name','power','labyrinth','progression','furnace','kills','labyrinthScore','review'].includes(value?.sort)?value.sort:'name',
    sortDirection:value?.sortDirection==='desc'?'desc':'asc',
    trackingView:['review','transferred','transferred_in'].includes(value?.trackingView)?value.trackingView:'current',
  };
}

function viewDefinitions(views){
  const seen=new Set();
  return views.slice(0,rosterViewLimit).flatMap(view=>{
    if(typeof view?.id!=='string'||typeof view.name!=='string'||!view.name.trim()||seen.has(view.id))return [];
    seen.add(view.id);
    return [{id:view.id,name:view.name.trim().slice(0,40),...definition(view)}];
  });
}

export function readRosterViews(key) {
  if(!key)return {views:[],last:null};
  try{
    const data=JSON.parse(localStorage.getItem(key)??'null');
    if(data?.schema!==1||!Array.isArray(data.views))return {views:[],last:null};
    return {views:viewDefinitions(data.views),last:data.last?definition(data.last):null};
  }catch{return {views:[],last:null};}
}

export function writeRosterViews(key,views,last) {
  if(!key)return false;
  try{localStorage.setItem(key,JSON.stringify({schema:1,views:viewDefinitions(views),last:definition(last)}));return true;}
  catch{return false;}
}
