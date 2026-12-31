const {authorize}=require('../lib/session');
const {lookup}=require('node:dns').promises;
const {BlockList}=require('node:net');
const https=require('node:https');
const http=require('node:http');
const denied=new BlockList();
for(const cidr of ['0.0.0.0/8','10.0.0.0/8','100.64.0.0/10','127.0.0.0/8','169.254.0.0/16','172.16.0.0/12','192.0.0.0/24','192.0.2.0/24','192.88.99.0/24','192.168.0.0/16','198.18.0.0/15','198.51.100.0/24','203.0.113.0/24','224.0.0.0/3']){
  const [ip,bits]=cidr.split('/');
  denied.addSubnet(ip,Number(bits));
}
function findIcon(html,page){
  const head=html.split(/<\/head\s*>/i,1)[0];
  let fallback;
  for(const [tag] of head.matchAll(/<link\s[^>]*>/gi)){
    const attrs={};
    for(const m of tag.matchAll(/\s(rel|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)){
      attrs[m[1].toLowerCase()]=m[2]??m[3]??m[4];
    }
    if(!attrs.href || !attrs.rel)continue;
    try{
      const icon=new URL(attrs.href.replace(/&amp;/gi,'&'),page);
      if(icon.username||icon.password||icon.port||icon.href.length>2048)continue;
      if(icon.origin!==page.origin && (icon.protocol!=='https:'||!/[.][a-z]{2,}$/i.test(icon.hostname)))continue;
      if(/\bapple-touch-icon\b/i.test(attrs.rel))fallback=icon.href;
      else if(/(^|\s)icon(\s|$)/i.test(attrs.rel))return icon.href;
    }catch{}
  }
  return fallback;
}
function metadata(html){
  const title=html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  const fields=new Map();
  for(const [tag] of html.matchAll(/<meta\s[^>]+>/gi)){
    const attrs={};
    for(const m of tag.matchAll(/\s(name|property|content)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)){
      attrs[m[1].toLowerCase()]=m[2]??m[3]??m[4];
    }
    fields.set((attrs.name||attrs.property)?.toLowerCase(),attrs.content);
  }
  return {title:(fields.get('og:title')||title||'').trim().slice(0,300),
    description:(fields.get('description')||fields.get('og:description')||'').trim().slice(0,600)};
}
function probe(u,address,signal){
  return new Promise((resolve,reject)=>{
    const client=u.protocol==='https:'?https:http;
    // Validate and pin each hop. Never forward dashboard headers or cookies.
    const request=client.request(u,{method:'GET',agent:false,family:4,signal,
      headers:{Accept:'text/html,*/*;q=0.8','Accept-Encoding':'identity','User-Agent':'Outbook/1.0'},
      lookup:(_host,_options,done)=>done(null,address,4)
    },response=>{
      const status=response.statusCode;
      const location=response.headers.location;
      const redirect=[301,302,303,307,308].includes(status)&&location;
      const chunks=[];
      let remaining=32768;
      function finish(){
        const html=Buffer.concat(chunks).toString();
        const heading=Array.from(html.matchAll(/<(title|h1|h2)\b[^>]*>([\s\S]*?)<\/\1>/gi),
          match=>match[2].replace(/<[^>]*>/g,' ')).join(' ');
        const maintenance=/\b(under (?:scheduled )?maintenance|(?:scheduled|down for|site|system|website|server) maintenance|maintenance (?:mode|in progress)|maintenance window)\b/i.test(heading)
          || /^\s*maintenance\s*$/i.test(heading)
          || /(?:we(?:'re| are)|(?:site|website) is) (?:currently )?(?:down for|undergoing|under) (?:scheduled )?maintenance/i.test(html);
        resolve({status,redirect,maintenance,icon:findIcon(html,u),...metadata(html)});
        response.destroy();
      }
      response.on('error',reject);
      if(redirect||!/(html|text\/plain)/i.test(response.headers['content-type']||''))return finish();
      response.on('data',chunk=>{
        chunks.push(chunk.subarray(0,remaining));
        remaining-=chunk.length;
        if(remaining<=0)finish();
      });
      response.on('end',finish);
    });
    request.on('error',reject);
    request.end();
  });
}
module.exports=async(req,res)=>{
  if(!authorize(req,res))return;
  if(req.method!=='POST')return res.status(405).end();
  const unknown=()=>res.json({status:0,label:'Unverified'});
  try{
    const start=performance.now();
    const signal=AbortSignal.timeout(10000);
    let u=new URL(req.body.url);
    for(let hop=0;hop<=4;hop++){
      if(!['https:','http:'].includes(u.protocol)||u.port||u.username||u.password||u.hostname.includes(':'))return unknown();
      const {address}=await lookup(u.hostname,{family:4});
      if(denied.check(address))return unknown();
      const {status,redirect,maintenance,icon,title,description}=await probe(u,address,signal);
      if(redirect){u=new URL(redirect,u);continue}
      const label=maintenance?'Maintenance':status>=200&&status<300?'Reachable':
        [401,403,429].includes(status)?'Restricted':status>=400?'Error':'Unverified';
      return res.json({status,label,icon,title,description,ms:Math.round(performance.now()-start)});
    }
    return unknown();
  }catch{return unknown()}
};
