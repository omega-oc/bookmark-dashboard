const {authorize}=require('../lib/session');
function valid(data){
  const named=x=>typeof x?.name==='string' && x.name.trim().length>0;
  const list=x=>Array.isArray(x)&&x.length>0;
  return Number.isInteger(data?.minutes)&&data.minutes>=1&&data.minutes<=1440&&
    list(data.tabs)&&data.tabs.every(t=>named(t)&&list(t.groups)&&t.groups.every(g=>
      named(g)&&Array.isArray(g.sites)&&g.sites.every(s=>{
        if(!named(s)||typeof s.url!=='string'||!URL.canParse(s.url))return false;
        if(s.notes!==undefined && typeof s.notes!=='string')return false;
        const u=new URL(s.url);
        return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password;
      })));
}
module.exports=async(req,res)=>{
  if(!authorize(req,res))return;
  const {GITHUB_TOKEN:token,GITHUB_OWNER:owner,GITHUB_DATA_REPO:repo}=process.env;
  const fail=(status,error)=>res.status(status).json({error});
  if(!token||!owner||!repo)return fail(503,'Missing GitHub configuration.');
  if(!['GET','PUT'].includes(req.method))return fail(405,'Unsupported method.');
  const root='https://api.github.com/repos/'+encodeURIComponent(owner)+'/'+encodeURIComponent(repo);
  function github(path,options={}){
    return fetch(root+path,{...options,redirect:'error',signal:AbortSignal.timeout(9000),
      headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','User-Agent':'Linkdeck','Content-Type':'application/json'}});
  }
  try{
    const meta=await github('');
    if(!meta.ok||!(await meta.json()).private)return fail(503,'Check the private repository name, owner and token access.');
    const path='/contents/data/bookmarks.json';
    if(req.method==='GET'){
      const result=await github(path);
      if(result.status===404)return res.json({sha:null,data:null});
      if(!result.ok)throw Error();
      const file=await result.json();
      const data=JSON.parse(Buffer.from(file.content,'base64').toString());
      if(!valid(data))throw Error();
      return res.json({sha:file.sha,data});
    }
    const {data,sha}=req.body||{};
    if(!valid(data)||!(sha===null||/^[a-f0-9]{40}$/.test(sha)))return fail(400,'Invalid collection or revision.');
    const bytes=Buffer.from(JSON.stringify(data,null,2)+'\n');
    if(bytes.length>950000)return fail(413,'Collection exceeds 950 KB.');
    const result=await github(path,{method:'PUT',body:JSON.stringify({
      message:'Save Linkdeck collection',content:bytes.toString('base64'),sha:sha||undefined
    })});
    if([409,422].includes(result.status))return fail(409,'Revision conflict or rejected change. Export your edits and reload before trying again.');
    if(!result.ok)throw Error();
    res.json({sha:(await result.json()).content.sha});
  }catch{
    fail(502,'GitHub sync failed. Check token permissions, branch rules and file contents.');
  }
};
