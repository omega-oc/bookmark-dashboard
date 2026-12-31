const test=require('node:test');
const assert=require('node:assert/strict');
const auth=require('../api/auth');
const bookmarks=require('../api/bookmarks');
const health=require('../api/health');
Object.assign(process.env,{DASHBOARD_PASSWORD:'test',SESSION_SECRET:'x'.repeat(32),
 GITHUB_OWNER:'owner',GITHUB_DATA_REPO:'repo',GITHUB_TOKEN:'test'});
async function call(handler,method,body,cookie){
  const response={code:200,setHeader(k,v){this[k]=v},status(n){this.code=n;return this},json(v){this.body=v}};
  await handler({method,body,headers:{'x-linkdeck':'1',cookie}},response);
  return response;
}
async function login(){
  const r=await call(auth,'POST',{password:'test'});
  assert.match(r['Set-Cookie'],/HttpOnly/);
  return r['Set-Cookie'].split(';')[0];
}
test('protected reads and logout',async()=>{
  assert.equal((await call(bookmarks,'GET')).code,401);
  assert.equal((await call(bookmarks,'GET',null,await login()+'bad')).code,401);
  assert.match((await call(auth,'DELETE'))['Set-Cookie'],/Max-Age=0/);
});
test('reject local health checks',async()=>{
  assert.equal((await call(health,'POST',{url:'http://127.0.0.1'},await login())).body.status,0);
});
test('private storage, creation, reading, updates and stale revisions',async t=>{
  const cookie=await login();
  let privateRepo=false,file;
  t.mock.method(global,'fetch',async(url,options)=>{
    if(url.endsWith('/repo'))return Response.json({private:privateRepo});
    assert.ok(url.endsWith('/contents/data/bookmarks.json'));
    if(options.method==='PUT'){
      const change=JSON.parse(options.body);
      if(change.sha!==file?.sha)return new Response(null,{status:409});
      file={content:change.content,sha:(file?'b':'a').repeat(40)};
      return Response.json({content:file});
    }
    return file?Response.json(file):new Response(null,{status:404});
  });
  const read=()=>call(bookmarks,'GET',null,cookie);
  const write=(data,sha)=>call(bookmarks,'PUT',{data,sha},cookie);
  assert.equal((await read()).code,503);
  privateRepo=true;
  assert.equal((await read()).body.sha,null);
  assert.equal((await write({},null)).code,400);
  const data={minutes:5,tabs:[{name:'Work',groups:[{name:'Daily',sites:[]}]}]};
  const sites=data.tabs[0].groups[0].sites;
  sites.push({name:'Original',url:'https://example.org/'},{name:'Docs',url:'https://example.com/',notes:42});
  assert.equal((await write(data,null)).code,400);
  sites[1].notes='Reference material\nUse <examples> & guides';
  const {sha}=(await write(data,null)).body;
  assert.deepEqual((await read()).body.data,data);
  data.minutes=10;
  assert.equal((await write(data,sha)).code,200);
  assert.equal((await write(data,sha)).code,409);
});

test('GET checks distinguish maintenance, errors and blocked redirects',async t=>{
  const {Readable}=require('node:stream');
  const {EventEmitter}=require('node:events');
  const cookie=await login();
  const pages=[
    [200,'<title>Welcome</title><meta name="description" content="A page">','Reachable'],
    [200,'<link href="assets/logo.png" rel="shortcut icon">','Reachable',null,'https://8.8.8.8/assets/logo.png'],
    [200,'<link rel=icon href="javascript:alert(1)">','Reachable'],
    [200,'<link rel="apple-touch-icon" href="/touch.png"><link rel="icon" href="https://cdn.example.org/favicon.svg">','Reachable',null,'https://cdn.example.org/favicon.svg'],
    [200,'<h1>Under maintenance</h1>','Maintenance'],
    [503,'<title>Scheduled maintenance</title>','Maintenance'],
    [503,'Service unavailable','Error'],
    [501,'Not implemented','Error'],
    [403,'Access denied','Restricted'],
    [302,'','Unverified','http://127.0.0.1/']
  ];
  let page;
  t.mock.method(require('node:https'),'request',(url,opts,callback)=>{
    assert.equal(opts.method,'GET');
    const request=new EventEmitter();
    request.end=()=>{
      const response=Readable.from([Buffer.from(page[1])]);
      response.statusCode=page[0];
      response.headers={'content-type':'text/html',location:page[3]};
      callback(response);
    };
    return request;
  });
  for(page of pages){
    const r=await call(health,'POST',{url:'https://8.8.8.8/'},cookie);
    assert.equal(r.body.label,page[2]);
    assert.equal(r.body.icon,page[4]);
    if(page===pages[0]){
      assert.equal(r.body.title,'Welcome');
      assert.equal(r.body.description,'A page');
      assert.ok(Number.isFinite(r.body.ms));
    }
    assert.equal(r.body.status,page[3]?0:page[0]);
  }
});

test('collection extensions validate live and deleted bookmarks',()=>{
  const validate=require('../collection');
  const site={name:'Example',url:'https://example.com/',tags:['Work'],description:'Reference'};
  const group={name:'Daily',sites:[site]};
  const data={tabs:[{name:'Work',groups:[group]}],memo:'note',tasks:[{text:'Task',done:false}],
    bin:[{type:'group',item:structuredClone(group),time:Date.now(),index:0}]};
  assert.doesNotThrow(()=>validate(data));
  data.bin[0].item.sites[0].url='javascript:void(0)';
  assert.throws(()=>validate(data));
  data.bin=[];
  site.tags=[{}];
  assert.throws(()=>validate(data));
});
