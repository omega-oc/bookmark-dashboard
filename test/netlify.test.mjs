import test from 'node:test';
import assert from 'node:assert/strict';
import auth, { config as login } from '../netlify/functions/auth.mjs';
import bookmarks, { config as storage } from '../netlify/functions/bookmarks.mjs';
import health, { config as monitor } from '../netlify/functions/health.mjs';

Object.assign(process.env, {
  DASHBOARD_PASSWORD: 'test', SESSION_SECRET: 'x'.repeat(32),
  GITHUB_TOKEN: 'test', GITHUB_OWNER: 'test', GITHUB_DATA_REPO: 'test'
});

test('Netlify routes preserve sessions, JSON and response codes', async t => {
  assert.deepEqual([login.path, storage.path, monitor.path],
    ['/api/auth','/api/bookmarks','/api/health']);
  const headers = new Headers({'x-linkdeck':'1','content-type':'application/json'});
  const request = (route,method,body) => new Request('https://example.org'+route.path,
    {method,headers,body:JSON.stringify(body)});
  assert.equal((await bookmarks(request(storage,'GET'))).status,401);
  const result = await auth(request(login,'POST',{password:'test'}));
  assert.equal(result.status,200);
  assert.match(result.headers.get('cache-control'),/no-store/);
  const cookie = result.headers.get('set-cookie');
  assert.match(cookie,/Secure; HttpOnly/);
  headers.set('cookie',cookie.split(';')[0]);
  t.mock.method(globalThis,'fetch',async url => url.includes('/contents/')
    ? new Response(null,{status:404}) : Response.json({private:true}));
  const collection = await bookmarks(request(storage,'GET'));
  assert.deepEqual(await collection.json(),{sha:null,data:null});
  assert.equal((await bookmarks(request(storage,'PUT',{}))).status,400);
  const check = await health(request(monitor,'POST',{url:'http://localhost/'}));
  assert.equal((await check.json()).status,0);
  assert.equal((await auth(request(login,'GET'))).status,405);
  assert.match((await auth(request(login,'DELETE'))).headers.get('set-cookie'),/Max-Age=0/);
});
