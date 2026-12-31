function validateExtras(data){
  const text=v=>typeof v==='string';
  const optional=(v,check)=>v===undefined||check(v);
  const array=(v,check)=>Array.isArray(v)&&v.every(check);
  const named=v=>text(v?.name)&&v.name.trim();
  const site=s=>{
    if(!named(s)||!text(s.url)||!/^https?:\/\//i.test(s.url))return false;
    const url=new URL(s.url);
    return !url.username&&!url.password&&optional(s.notes,text)&&optional(s.description,text)&&
      optional(s.tags,v=>array(v,text))&&optional(s.favorite,v=>typeof v==='boolean');
  };
  const group=g=>named(g)&&array(g.sites,site);
  const tab=t=>named(t)&&array(t.groups,group)&&t.groups.length>0;
  const deleted=e=>Number.isSafeInteger(e?.time)&&Number.isSafeInteger(e.index)&&e.index>=0&&
    (e.type==='site'?site(e.item):e.type==='group'?group(e.item):e.type==='tab'&&tab(e.item));
  if(!array(data.tabs,tab)||!optional(data.memo,text)||
    !optional(data.tasks,v=>array(v,t=>text(t?.text)&&typeof t.done==='boolean'))||
    !optional(data.bin,v=>array(v,deleted)))throw Error('Invalid data in collection.');
}
if(typeof module!=='undefined')module.exports=validateExtras;
