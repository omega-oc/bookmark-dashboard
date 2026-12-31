const {authorize}=require('../lib/session');
const githubClient=require('../lib/github');
const {gzipSync,gunzipSync}=require('node:zlib');
const files=new Map([['preferences','preferences.json'],['visits','visits.json'],['checks','checks.json.gz']]);
const types=['Reachable','Error','Restricted','Unverified','Maintenance'];
const hash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const record=v=>v&&typeof v==='object'&&!Array.isArray(v);
const allowed={
  theme:v=>['dawn','mint','iris','night','pine','plum'].includes(v),
  layout:v=>['list','grid'].includes(v),
  accent:v=>v===null||typeof v==='string'&&/^#[a-f0-9]{6}$/i.test(v),
  wallpaper:v=>v===null||typeof v==='string'&&v.length<3500000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(v)
};
function preferences(state,{patch={},seed={}}){
  for(const changes of [seed,patch]){
    if(!record(changes))throw TypeError();
    for(const [k,v] of Object.entries(changes)){
      if(!Object.hasOwn(allowed,k)||!allowed[k](v))throw TypeError();
      if(changes===patch||!Object.hasOwn(state,k))state[k]=v;
    }
  }
  return state;
}
// Each device contributes a monotonically increasing count. Retries are idempotent.
function visits(state,{device,changes={}}){
  if(typeof device!=='string'||!/^[a-f0-9-]{36}$/.test(device)||!record(changes))throw TypeError();
  for(const [key,value] of Object.entries(changes)){
    if(!hash(key)||!integer(value?.count)||!integer(value.time))throw TypeError();
    const counters=state[key]??={};
    const previous=counters[device];
    if(!previous||value.count>previous.count)counters[device]={count:value.count,time:value.time};
  }
  return Object.fromEntries(Object.entries(state).map(([key,counters])=>[key,
    Object.values(counters).reduce((a,b)=>({count:a.count+b.count,time:Math.max(a.time,b.time)}),{count:0,time:0})]));
}
function checks(state,{rows=[],site}){
  if(!Array.isArray(rows)||rows.length>5000||(site!==undefined&&!hash(site)))throw TypeError();
  const cutoff=Date.now()-15*86400000;
  const seen=new Map();
  for(const [id,values] of Object.entries(state)){
    const recent=values.filter(row=>row[0]>cutoff);
    if(recent.length)state[id]=recent;else delete state[id];
  }
  for(const {id,time,code,ms,label} of rows){
    if(!hash(id)||!integer(time)||!integer(code)||!types.includes(label)||
      (ms!=null&&!integer(ms)))throw TypeError();
    if(time<=cutoff)continue;
    const list=state[id]??=[];
    if(!seen.has(id))seen.set(id,new Set(list.map(r=>r[0])));
    if(!seen.get(id).has(time)){
      list.push([time,types.indexOf(label),code,ms??null]);
      seen.get(id).add(time);
    }
  }
  return site?{rows:state[site]||[],types}:{ok:true};
}
module.exports=async(req,res)=>{
  if(!authorize(req,res))return;
  const fail=(status,error)=>res.status(status).json({error});
  const kind=req.body?.kind;
  if(req.method!=='POST'||!files.has(kind))return fail(400,'Invalid sync request.');
  const github=githubClient();
  if(!github)return fail(503,'Missing GitHub configuration.');
  const path='/contents/data/'+files.get(kind);
  const compressed=kind==='checks';
  try{
    const meta=await github('');
    if(!meta.ok||!(await meta.json()).private)return fail(503,'Check private repository access.');
    for(let attempt=0;attempt<3;attempt++){
      const read=await github(path);
      let sha,state={};
      if(read.ok){
        const file=await read.json();
        sha=file.sha;
        let content=file.content;
        if(!content&&file.size>0){
          const blob=await github('/git/blobs/'+sha);
          if(!blob.ok)throw Error();
          content=(await blob.json()).content;
        }
        const bytes=Buffer.from(content,'base64');
        state=JSON.parse((compressed?gunzipSync(bytes,{maxOutputLength:32000000}):bytes).toString());
        if(!record(state))throw Error();
      }else if(read.status!==404)throw Error();
      const before=JSON.stringify(state);
      let result;
      try{result=({preferences,visits,checks})[kind](state,req.body)}
      catch{return fail(400,'Invalid '+kind+' data.')}
      const after=JSON.stringify(state);
      if(before!==after){
        if(Buffer.byteLength(after)>31000000)return fail(413,'History limit reached.');
        const bytes=compressed?gzipSync(after):Buffer.from(after);
        if(bytes.length>4000000)return fail(413,'Sync file exceeds 4 MB.');
        const write=await github(path,{method:'PUT',body:JSON.stringify({
          message:'Sync Out Book '+kind,content:bytes.toString('base64'),sha
        })});
        if([409,422].includes(write.status))continue;
        if(!write.ok)throw Error();
      }
      return res.json(result);
    }
    return fail(409,'Concurrent sync. Retry later.');
  }catch{return fail(502,'Private GitHub sync failed. Check repository access and file integrity.')}
};

