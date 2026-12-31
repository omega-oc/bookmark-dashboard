import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import sync,{config} from '../netlify/functions/sync.mjs';
import auth from '../netlify/functions/auth.mjs';

Object.assign(process.env,{DASHBOARD_PASSWORD:'test',SESSION_SECRET:'x'.repeat(32),
  GITHUB_OWNER:'owner',GITHUB_DATA_REPO:'repo',GITHUB_TOKEN:'test'});
const request=(path,body,cookie='')=>new Request('https://example.org'+path,{
  method:'POST',headers:{'X-Linkdeck':'1',cookie},body:JSON.stringify(body)
});
test('sync across two browsers with private GitHub, retries and migration',async t=>{
  assert.equal(config.path,'/api/sync');
  assert.equal((await sync(request(config.path,{}))).status,401);
  const signed=await auth(request('/api/auth',{password:'test'}));
  const cookie=signed.headers.get('set-cookie').split(';')[0];
  const files=new Map();
  let privateRepo=false, conflict=true, writes=0;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    if(url.endsWith('/repo'))return Response.json({private:privateRepo});
    const name=url.split('/').at(-1);
    if(url.includes('/git/blobs/'))return Response.json([...files.values()].find(f=>f.sha===name));
    const file=files.get(name);
    if(options.method==='PUT'){
      if(conflict){conflict=false;return new Response(null,{status:409})}
      const change=JSON.parse(options.body);
      assert.equal(change.sha,file?.sha);
      files.set(name,{sha:String(++writes),content:change.content});
      return Response.json({});
    }
    if(!file)return new Response(null,{status:404});
    if(file.content.length>1400000)return Response.json({size:1100000,sha:file.sha,content:''});
    return Response.json(file);
  });
  const send=body=>sync(request(config.path,body,cookie));
  assert.equal((await send({kind:'preferences'})).status,503);
  privateRepo=true;
  assert.equal((await send({kind:'preferences',patch:{wallpaper:'javascript:bad'}})).status,400);
  assert.equal((await send({kind:'../not-allowed'})).status,400);
  const key='ab'.repeat(32);
  const localKey='outbook-visit-'+Array(32).fill(171).join('.');
  const time=Date.now();
  const rows=[{time,id:key,label:'Reachable',code:200,ms:57},
    {time:time-16*86400000,id:key,label:'Error',code:500}];
  function browser(initial){
    const storage=Object.assign(Object.create({
      getItem(k){return this[k]??null},setItem(k,v){this[k]=v},removeItem(k){delete this[k]}
    }),initial);
    const prefs={};
    const ui={classList:{toggle(){}}};
    const context=vm.createContext({crypto:webcrypto,localStorage:storage,
      window:{addEventListener(){}},document:{addEventListener(){}},$:()=>ui,
      setTimeout,clearTimeout,activityKey:async()=>localKey,
      applyTheme:v=>prefs.theme=v,applyAccent:v=>prefs.accent=v,
      setLayout:v=>prefs.list=v,wallpaper:v=>prefs.wall=v,
      monitorLog:{batch:async after=>({rows:after?[]:rows,last:2}),list:async()=>[],siteId:async()=>key},
      api:async(route,method,payload)=>{
        const res=await send(payload);
        assert.equal(res.status,200);return res.json();
      }
    });
    vm.runInContext(readFileSync(new URL('../sync.js',import.meta.url),'utf8'),context);
    return {prefs,storage,run:async()=>{
      await context.syncWorkspace();
      assert.equal(ui.textContent,'Synced',ui.title);
    },context};
  }
  const wallpaper='data:image/jpeg;base64,'+'a'.repeat(1100000);
  const a=browser({'outbook-wall':wallpaper,'linkdeck-theme':'pine','outbook-layout':'list',
    [localKey]:JSON.stringify({time,count:3})});
  await a.run();
  const b=browser({'linkdeck-theme':'dawn',[localKey]:JSON.stringify({time,count:2})});
  await b.run();
  assert.equal(b.prefs.wall,wallpaper);
  assert.equal(b.prefs.theme,'pine');
  assert.equal(b.prefs.list,true);
  assert.equal((await b.context.visitTotals('test')).count,5);
  const history=await b.context.syncedHistory('test');
  assert.equal(history.length,1);
  assert.equal(history[0].ms,57);
  const saved=writes;
  await b.run();
  assert.equal(writes,saved);
  await send({kind:'preferences',patch:{accent:'#aabbcc',wallpaper:null}});
  await a.run();
  assert.equal(a.prefs.accent,'#aabbcc');
  assert.equal(a.prefs.wall,null);
  assert.equal(a.prefs.theme,'pine');
  assert.equal(files.size,3);
});
