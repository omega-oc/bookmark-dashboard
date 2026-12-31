// Cache only the public application shell. Never intercept auth, user data or third-party sites.
const shell=['/','/index.html','/style.css','/app.js','/history.js','/orbit.js','/features.js','/sync.js','/collection.js','/icon-192.png','/icon-512.png','/manifest.webmanifest'];
const version='outbook-shell-v3';
self.addEventListener('install',event=>event.waitUntil(caches.open(version).then(cache=>cache.addAll(shell))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(
  keys.filter(key=>key.startsWith('outbook-shell-')&&key!==version).map(key=>caches.delete(key))
))));
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==location.origin||!shell.includes(url.pathname))return;
  event.respondWith(fetch(event.request).catch(()=>caches.match(url.pathname)));
});
