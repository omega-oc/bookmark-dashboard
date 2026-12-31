'use strict';
const monitorLog=(()=>{
  const cutoff=()=>Date.now()-15*86400000;
  const database=new Promise((resolve,reject)=>{
    const open=indexedDB.open('linkdeck-monitor',1);
    open.onupgradeneeded=()=>{
      const store=open.result.createObjectStore('checks',{autoIncrement:true});
      store.createIndex('time','time');
      store.createIndex('site',['id','time']);
    };
    open.onsuccess=()=>resolve(open.result);
    open.onerror=()=>reject(open.error);
  });
  async function siteId(url){
    const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(url));
    return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
  }
  async function prune(){
    const db=await database;
    const store=db.transaction('checks','readwrite').objectStore('checks');
    const cursor=store.index('time').openCursor(IDBKeyRange.upperBound(cutoff()));
    cursor.onsuccess=()=>{
      const row=cursor.result;
      if(row){row.delete();row.continue()}
    };
  }
  async function add(url,label,code,time,ms){
    const db=await database,id=await siteId(url);
    const tx=db.transaction('checks','readwrite');
    tx.objectStore('checks').add({id,label,code,time,ms});
    return new Promise((resolve,reject)=>{
      tx.oncomplete=resolve;
      tx.onabort=()=>reject(tx.error);
    });
  }
  async function list(url){
    const db=await database,id=await siteId(url);
    const index=db.transaction('checks').objectStore('checks').index('site');
    const req=index.getAll(IDBKeyRange.bound([id,cutoff()],[id,Date.now()]));
    return new Promise((resolve,reject)=>{
      req.onsuccess=()=>resolve(req.result.reverse());
      req.onerror=()=>reject(req.error);
    });
  }
  async function batch(after){
    const db=await database;
    const store=db.transaction('checks').objectStore('checks');
    const range=IDBKeyRange.lowerBound(after,true);
    const values=store.getAll(range,2000);
    const keys=store.getAllKeys(range,2000);
    return new Promise((resolve,reject)=>{
      store.transaction.oncomplete=()=>resolve({rows:values.result,last:keys.result.at(-1)});
      store.transaction.onabort=()=>reject(store.transaction.error);
    });
  }
  const cleanup=()=>prune().catch(()=>{});
  cleanup();
  setInterval(cleanup,60000);
  return {add,list,batch,siteId};
})();
