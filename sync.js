'use strict';
// GitHub serializes changes to a branch. Keep this browser's writes in order.
let writes=Promise.resolve();
function serializeWrite(job){
  const run=writes.then(job);
  writes=run.catch(()=>{});
  return run;
}
const syncErrors=new Map();
let syncing=0;
function syncStatus(){
  const control=$('cloud');
  control.textContent=syncErrors.size?'Retry sync':syncing?'Syncing…':'Synced';
  control.title=syncErrors.size?Array.from(syncErrors.values()).join('\n'):
    'Sync appearance, visits and check history';
  control.classList.toggle('warn',syncErrors.size>0);
}
async function syncJob(kind,work){
  syncing++;syncStatus();
  try{
    const result=await work();
    syncErrors.delete(kind);
    return result;
  }catch(error){
    syncErrors.set(kind,kind+': '+error.message);
    return null;
  }finally{syncing--;syncStatus()}
}
const prefKeys={theme:'linkdeck-theme',layout:'outbook-layout',accent:'outbook-accent',wallpaper:'outbook-wall'};
const pendingPrefs=new Map();
function displayPreference(field,value){
  if(field==='theme')applyTheme(value);
  if(field==='layout')setLayout(value==='list');
  if(field==='accent')applyAccent(value);
  if(field==='wallpaper')wallpaper(value);
}
function cachePreference(field,value){
  const key=prefKeys[field];
  if(value===null)localStorage.removeItem(key);
  else localStorage.setItem(key,value);
}
function changePreference(field,value){
  if(field==='wallpaper'&&value?.length>=3500000)throw Error('Wallpaper too large');
  displayPreference(field,value);
  pendingPrefs.set(field,value);
  try{
    cachePreference(field,value);
    localStorage.setItem('outbook-pending-'+field,'1');
  }catch{toast('Keep this window open until GitHub sync finishes.')}
  syncPreferences();
}
let prefsActive=false,loadedPrefs=false;
async function syncPreferences(){
  if(prefsActive)return;
  prefsActive=true;
  await syncJob('Appearance',async()=>{
    const seed={};
    if(!loadedPrefs){
      for(const [field,key] of Object.entries(prefKeys)){
        const value=localStorage.getItem(key);
        if(localStorage.getItem('outbook-pending-'+field)&&!pendingPrefs.has(field))pendingPrefs.set(field,value);
        if(value!==null)seed[field]=value;
      }
    }
    do{
      const patch=Object.fromEntries(pendingPrefs);
      const saved=await serializeWrite(()=>api('sync','POST',{kind:'preferences',seed:loadedPrefs?{}:seed,patch}));
      if(!saved||Object.keys(patch).some(k=>saved[k]!==patch[k]))throw Error('Settings not confirmed.');
      loadedPrefs=true;
      for(const [field,value] of Object.entries(saved)){
        if(!Object.hasOwn(prefKeys,field))continue;
        if(pendingPrefs.has(field)&&(!Object.hasOwn(patch,field)||patch[field]!==pendingPrefs.get(field)))continue;
        displayPreference(field,value);
        pendingPrefs.delete(field);
        try{
          cachePreference(field,value);
          localStorage.removeItem('outbook-pending-'+field);
        }catch{toast('Saved online. Browser cache is full.')}
      }
    }while(pendingPrefs.size);
  });
  prefsActive=false;
}
let totals={},uploaded={},visitsActive=false,visitsAgain=false;
function visitHash(key){
  return key.slice('outbook-visit-'.length).split('.').map(v=>Number(v).toString(16).padStart(2,'0')).join('');
}
async function syncVisits(){
  if(visitsActive){visitsAgain=true;return}
  visitsActive=true;
  await syncJob('Visits',async()=>{
    let device=localStorage.getItem('outbook-device');
    if(!device){
      device=crypto.randomUUID();
      localStorage.setItem('outbook-device',device);
    }
    do{
      visitsAgain=false;
      const changes={};
      for(const key of Object.keys(localStorage)){
        if(!key.startsWith('outbook-visit-'))continue;
        const hash=visitHash(key);
        if(/^[a-f0-9]{64}$/.test(hash))changes[hash]=JSON.parse(localStorage.getItem(key));
      }
      totals=await serializeWrite(()=>api('sync','POST',{kind:'visits',device,changes}));
      uploaded=changes;
    }while(visitsAgain);
  });
  visitsActive=false;
}
async function visitTotals(url){
  const key=await activityKey(url),hash=visitHash(key);
  const local=JSON.parse(localStorage.getItem(key)||'null');
  if(!totals[hash])return local;
  return {
    time:Math.max(totals[hash].time,local?.time||0),
    count:totals[hash].count+Math.max(0,(local?.count||0)-(uploaded[hash]?.count||0))
  };
}
let historyTimer,historyWorking=false;
function scheduleHistory(){
  clearTimeout(historyTimer);
  historyTimer=setTimeout(flushHistory,3000);
  syncStatus();
}
async function flushHistory(){
  clearTimeout(historyTimer);historyTimer=null;
  if(historyWorking){scheduleHistory();return}
  historyWorking=true;
  await syncJob('Checks',async()=>{
    let after=Number(localStorage.getItem('outbook-checkpoint')||0);
    while(true){
      const {rows,last}=await monitorLog.batch(after);
      if(!rows.length)break;
      await serializeWrite(()=>api('sync','POST',{kind:'checks',rows}));
      after=last;
      localStorage.setItem('outbook-checkpoint',String(after));
      if(rows.length<2000)break;
    }
  });
  historyWorking=false;
}
async function syncedHistory(url){
  const local=await monitorLog.list(url).catch(()=>[]);
  const cloud=await syncJob('History',async()=>api('sync','POST',{
    kind:'checks',site:await monitorLog.siteId(url)
  }));
  if(!cloud){
    toast('Showing local history. GitHub unavailable.');
    return local;
  }
  const byTime=new Map(local.map(row=>[row.time,row]));
  for(const [time,type,code,ms] of cloud.rows){
    byTime.set(time,{time,code,ms,label:cloud.types[type]});
  }
  return Array.from(byTime.values()).sort((a,b)=>b.time-a.time);
}
function syncWorkspace(){
  return Promise.all([syncPreferences(),syncVisits(),flushHistory()]);
}
$('cloud').onclick=()=>{syncErrors.delete('History');syncWorkspace()};
window.addEventListener('online',()=>{if(data)syncWorkspace()});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&data)flushHistory();
});

