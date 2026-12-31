'use strict';
const $ = id => document.getElementById(id);
const escapeHTML = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function address(raw) {
  const s = raw.trim();
  const url = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s);
  if (!s || url.username || url.password || !/^https?:$/.test(url.protocol) || /^(?!https?:)[a-z]+:/i.test(s) && !/^[^:]+:\d+/.test(s)) throw Error('Enter an HTTP or HTTPS address.');
  return url.href;
}
let data, sha, busy=false, dirty=false;
let current = 0, timer;
const results = new WeakMap();
const tab = () => data.tabs[current];
const all = () => data.tabs.flatMap(t=>t.groups.flatMap(g=>g.sites));
const labels=['Reachable','Maintenance','Restricted','Error','Unverified','Checking'];
const themes={dawn:'Dawn',mint:'Mint',iris:'Iris',night:'Midnight',pine:'Pine',plum:'Plum'};
function applyTheme(id){
  document.documentElement.dataset.theme=id;
  orbit.setTheme();
  $('theme').textContent=themes[id];
  document.querySelectorAll('.swatches button').forEach(btn=>{
    btn.setAttribute('aria-pressed',btn.dataset.theme===id);
  });
}
Object.entries(themes).forEach(([id,name],i)=>{
  const btn=document.createElement('button');
  btn.dataset.theme=id;
  btn.textContent=name;
  btn.onclick=()=>{
    applyTheme(id);
    try{localStorage.setItem('linkdeck-theme',id)}catch{}
    $('palette').close();
  };
  $(i<3?'lightChoices':'darkChoices').append(btn);
});
let preferred;
try{preferred=localStorage.getItem('linkdeck-theme')}catch{}
applyTheme(Object.hasOwn(themes,preferred)?preferred:matchMedia('(prefers-color-scheme: dark)').matches?'night':'dawn');
$('theme').onclick=()=>$('palette').showModal();
$('closePalette').onclick=()=>$('palette').close();
const icons=new WeakMap();
function showIcon(card){
  const logo=card.querySelector('.logo');
  const url=new URL(card.site.url);
  const source=icons.get(card.site)||url.origin+'/favicon.ico';
  if(logo.dataset.source===source)return;
  logo.dataset.source=source;
  const image=new Image();
  image.alt='';
  image.referrerPolicy='no-referrer';
  image.onerror=()=>{
    if(image.src!==url.origin+'/favicon.ico')image.src=url.origin+'/favicon.ico';
    else logo.textContent=Array.from(card.site.name)[0].toUpperCase();
  };
  logo.replaceChildren(image);
  image.src=source;
}
$('dismiss').onclick=()=>$('history').close();
async function showHistory(site){
  $('historyTitle').textContent=site.name;
  const entries=$('entries');
  entries.textContent='Loading...';
  $('history').showModal();
  try{
    const rows=await monitorLog.list(site.url);
    entries.textContent=rows.length?'':'No checks recorded yet.';
    let offset=0;
    function page(){
      const more=document.createElement('button');
      more.textContent='Show older checks';
      more.onclick=()=>{more.remove();page()};
      for(const row of rows.slice(offset,offset+50)){
        const line=document.createElement('div');
        line.className='logLine';
        const stamp=document.createElement('time');
        stamp.textContent=new Date(row.time).toLocaleString();
        line.append(stamp,row.label+(row.code?' - HTTP '+row.code:''));
        entries.append(line);
      }
      offset+=50;
      if(offset<rows.length)entries.append(more);
    }
    page();
  }catch{entries.textContent='Browser storage unavailable.'}
}
const state = site => results.get(site)?.label || 'Checking';
const dot = label => '<i class="dot '+label+'"></i>';
function selectTab(i){
  current=i;
  $('query').value=$('filter').value='';
  render();
}
let dragging=false;
function moveCard(card,grid,index){
  const from=card.parentElement.group.sites;
  const to=grid.group.sites;
  const start=from.indexOf(card.site);
  if(start<0 || busy || dirty || (from===to && start===index))return;
  from.splice(start,1);
  to.splice(index,0,card.site);
  save();
}
function attachGrip(card){
  const grip=document.createElement('button');
  grip.className='grip';
  grip.title='Drag to reorder or use arrow keys';
  grip.setAttribute('aria-label','Move '+card.site.name+' with arrow keys or drag');
  card.prepend(grip);
  grip.onkeydown=e=>{
    const step={ArrowLeft:-1,ArrowUp:-1,ArrowRight:1,ArrowDown:1}[e.key];
    if(!step)return;
    e.preventDefault();
    const grid=card.parentElement;
    const cards=[...grid.querySelectorAll('.card:not([hidden])')];
    const next=cards[cards.indexOf(card)+step];
    if(next)moveCard(card,grid,grid.group.sites.indexOf(next.site));
  };
  grip.onpointerdown=e=>{
    if(e.button!==0 || busy || dirty || dragging)return;
    e.preventDefault();
    grip.setPointerCapture(e.pointerId);
    dragging=true;
    card.classList.add('moving');
    const ghost=document.createElement('div');
    ghost.className='dragLabel';
    ghost.textContent=card.site.name;
    document.body.append(ghost);
    let target,frame,x=e.clientX,y=e.clientY;
    function track(){
      ghost.style.left=Math.max(4,Math.min(x-20,innerWidth-ghost.offsetWidth-4))+'px';
      ghost.style.top=(y-45)+'px';
      if(y<50 || y>innerHeight-50)window.scrollBy(0,y<50?-9:9);
      const hit=document.elementFromPoint(x,y);
      target?.classList.remove('dropHere');
      target=hit?.closest('.card')||hit?.closest('.grid');
      if(target && target!==card)target.classList.add('dropHere');
      frame=requestAnimationFrame(track);
    }
    function finish(event){
      dragging=false;
      cancelAnimationFrame(frame);
      ghost.remove();
      card.classList.remove('moving');
      target?.classList.remove('dropHere');
      grip.onpointermove=grip.onpointerup=grip.onlostpointercapture=null;
      document.removeEventListener('keydown',cancel);
      if(event.type!=='pointerup')return;
      const hit=document.elementFromPoint(event.clientX,event.clientY);
      const grid=hit?.closest('.grid');
      const dest=hit?.closest('.card');
      if(!grid || !card.isConnected)return;
      moveCard(card,grid,dest?grid.group.sites.indexOf(dest.site):grid.group.sites.length);
    }
    function cancel(event){if(event.key==='Escape')finish(event)}
    document.addEventListener('keydown',cancel);
    grip.onpointermove=event=>{x=event.clientX;y=event.clientY};
    grip.onpointerup=grip.onlostpointercapture=finish;
    track();
  };
}
function render(){
  $('tabs').innerHTML=data.tabs.map((t,i)=>`<button data-tab="${i}" class="${current===i?'active':''}">${escapeHTML(t.name)}</button>`).join('')+
    '<button id="editTab" aria-label="Edit current tab">•••</button><button id="newTab">＋ New tab</button>';
  const q=$('query').value.trim().toLowerCase();
  $('groups').replaceChildren();
  tab().groups.forEach((g,i)=>{
    const section=document.createElement('section');
    section.innerHTML=`<div class="row"><h2>${escapeHTML(g.name)}</h2><span class="count">${g.sites.length}</span><div class="spacer"></div><button class="plain" data-group="${i}" aria-label="Edit group">•••</button><button class="plain" data-add="${i}" aria-label="Add website to group">＋</button></div><div class="grid"></div>`;
    const grid=section.lastChild;
    grid.group=g;
    g.sites.forEach((site,j)=>{
      if (![site.name,site.url,g.name,site.notes||''].some(v=>v.toLowerCase().includes(q))) return;
      const card=document.createElement('article');
      card.className='card';
      const url=new URL(site.url);
      card.innerHTML=`<a target="_blank" rel="noopener noreferrer"><span class="logo"><img alt=""></span><span class="info"><b>${escapeHTML(site.name)}</b><span class="host">${escapeHTML(url.host)}</span></span></a><button class="plain" aria-label="Edit website">•••</button><button class="row status" title="View check history"></button>`;
      const link=card.querySelector('a');
      link.href=link.title=site.url;
      card.querySelector('button').onclick=()=>editSite(i,j);
      if(site.notes){
        const notes=document.createElement('details');
        const summary=document.createElement('summary');
        summary.textContent='Notes';
        const body=document.createElement('p');
        body.textContent=site.notes;
        notes.append(summary,body);
        notes.name='bookmark-notes';
        if(q && site.notes.toLowerCase().includes(q) && !$('groups').querySelector('details[open]') && !grid.querySelector('details[open]'))notes.open=true;
        card.lastChild.before(notes);
      }
      card.lastChild.onclick=()=>showHistory(site);
      card.site=site;
      attachGrip(card);
      grid.append(card);
    });
    if(!g.sites.length && !q)grid.innerHTML='<button data-add="'+i+'">＋ Add first website</button>';
    $('groups').append(section);
  });
  update();
}
function update(){
  const sites=tab().groups.flatMap(g=>g.sites);
  const filter=$('filter').value;
  const states=sites.map(state);
  const counts=Object.fromEntries(labels.map(key=>[key,states.filter(v=>v===key).length]));
  const total=sites.length;
  const latest=sites.reduce((t,s)=>Math.max(t,results.get(s)?.checkedAt||0),0);
  const stamp=new Date(latest).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit'});
  $('live').textContent=!total?'Add a website to start monitoring':
    counts.Checking?'Checking '+counts.Checking+' of '+total+' websites':
    Math.round(counts.Reachable/total*100)+'% reachable  |  Last check '+stamp;
  $('pulse').className=!total?'':counts.Checking?'Checking':counts.Error?'Error':
    counts.Reachable===total?'Reachable':'Maintenance';
  $('stats').innerHTML=['',...labels].map(label=>{
    const n=label?counts[label]:total;
    const text=label?label.toLowerCase()+(label==='Error' && n!==1?'s':''):'website'+(n===1?'':'s');
    return n||!label||filter===label ? `<button data-status="${label}" aria-pressed="${filter===label}">${label?dot(label):''}<b>${n}</b> ${text}</button>`:'';
  }).join('');
  orbit.setSites(states);
  document.querySelectorAll('.card').forEach(card=>{
    showIcon(card);
    const label=state(card.site);
    card.hidden=!!filter && filter!==label;
    card.lastChild.innerHTML=dot(label)+label+'<div class="spacer"></div>'+(results.get(card.site)?.time || '…');
  });
  document.querySelectorAll('#groups section').forEach(el=>el.hidden=!el.querySelector('.grid > :not([hidden])') || (!!filter && !el.querySelector('.card:not([hidden])')));
  $('note').textContent=(!$('groups').querySelector('section:not([hidden])')?'No matching websites. ':'')+'Checks every '+data.minutes+' min while open · Private GitHub storage';
}
async function check(site){
  if(results.get(site)?.pending)return;
  const url=site.url;
  results.set(site,{pending:true,label:'Checking'});
  let label='Unverified', code=0;
  try {
    const result=await api('health','POST',{url});
    if(result.icon)icons.set(site,result.icon);
    code=Number(result.status)||0;
    if(labels.includes(result.label))label=result.label;
  } catch(err) {
    if(err.status===401 && !dirty && !$('modal').open)location.reload();
  }
  monitorLog.add(url,label,code,Date.now()).catch(()=>{
    $('note').textContent='Check history unavailable. Check browser storage permissions.';
  });
  results.set(site,{label,checkedAt:Date.now(),time:(code?'HTTP '+code+' · ':'')+new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})});
  update();
}
function refresh(){
  const queue=all();
  for(const site of queue)if(!results.get(site)?.pending)results.delete(site);
  async function worker(){
    while(queue.length)await check(queue.shift());
  }
  for(let i=0;i<4;i++)worker();
  update();
  clearInterval(timer);
  timer=setInterval(refresh,data.minutes*60000);
}
$('query').oninput=render;
$('filter').onchange=update;
$('stats').onclick=e=>{
  const btn=e.target.closest('button');
  if(!btn)return;
  $('filter').value=btn.dataset.status===$('filter').value?'':btn.dataset.status;
  update();
  $('stats').querySelector('[aria-pressed=true]').focus({preventScroll:true});
};
$('check').onclick=refresh;
document.onkeydown=e=>{
  if(data && e.key==='/' && !$('modal').open && !$('history').open && document.activeElement!==$('query')){
    e.preventDefault(); $('query').focus();
  }
};
$('tabs').onclick=e=>{
  if(e.target.dataset.tab!=null)selectTab(+e.target.dataset.tab);
  if(e.target.id==='editTab')editCollection(true,current);
  if(e.target.id==='newTab')editCollection(true);
};
$('groups').onclick=e=>{
  const d=e.target.dataset;
  if(d.group!=null)editCollection(false,+d.group);
  if(d.add!=null)editSite(+d.add);
};
$('group').onclick=()=>editCollection(false);
$('add').onclick=()=>editSite(0);
$('close').onclick=()=>$('modal').close();
function dialog(title,html,submit,remove){
  $('heading').textContent=title;
  $('error').textContent='';
  $('fields').innerHTML=html;
  $('remove').hidden=!remove;
  $('remove').onclick=()=>{
    if(confirm('Delete this item and everything inside it?')){
      remove(); finish();
    }
  };
  function finish(){
    $('modal').close();
    $('query').value=$('filter').value='';
    save();
  }
  $('form').onsubmit=e=>{
    e.preventDefault();
    try {submit();finish()}catch(err){$('error').textContent=err.message}
  };
  $('modal').showModal();
  $('fields').querySelector('input,select').focus();
}
const nameField = item => `<label>Name<input id="name" maxlength="100" required value="${escapeHTML(item?.name||'')}"></label>`;
function readName(){
  const v=$('name').value.trim();
  if(!v)throw Error('Enter a name.');
  return v;
}
function editCollection(isTab,index){
  const list=isTab?data.tabs:tab().groups;
  const item=list[index];
  dialog((item?'Edit ':'New ')+(isTab?'tab':'group'),nameField(item),()=>{
    const name=readName();
    if(item)item.name=name;
    else if(isTab)current=list.push({name,groups:[sample('General',[])]})-1;
    else list.push(sample(name,[]));
  },item && list.length>1 && (()=>{
    list.splice(index,1);
    if(isTab)current=Math.min(current,list.length-1);
  }));
}
function editSite(i,j){
  const groups=tab().groups, list=groups[i].sites, site=list[j];
  dialog(site?'Edit website':'Add website',nameField(site)+
    `<label>Website URL<input required id="url" placeholder="example.com" value="${escapeHTML(site?.url||'')}"></label>
    <label>Group<select id="dest">${groups.map((g,k)=>`<option value="${k}" ${i===k?'selected':''}>${escapeHTML(g.name)}</option>`).join('')}</select></label>
    <label>Notes (optional)<textarea id="notes" rows="4" placeholder="What is this website useful for?">${escapeHTML(site?.notes||'')}</textarea></label>`,()=>{
    const next={name:readName(),url:address($('url').value)};
    if($('notes').value.trim())next.notes=$('notes').value.trim();
    const dest=groups[$('dest').value].sites;
    if(site && dest===list)list[j]=next;
    else {
      if(site)list.splice(j,1);
      dest.push(next);
    }
    check(next);
  },site && (()=>list.splice(j,1)));
}
function validate(obj){
  if(!Number.isInteger(obj.minutes)||obj.minutes<1||obj.minutes>1440)throw Error('Invalid interval.');
  function items(list,empty=false){
    if(!Array.isArray(list)||(!empty&&!list.length)||list.some(v=>typeof v.name!=='string'||!v.name.trim()))throw Error('Invalid backup.');
    return list;
  }
  for(const t of items(obj.tabs))for(const g of items(t.groups))for(const s of items(g.sites,true)){
    if(s.notes!==undefined && typeof s.notes!=='string')throw Error('Invalid bookmark notes.');
    s.url=address(s.url);
  }
  return obj;
}
$('settings').onclick=()=>{
  dialog('Settings',`<label>Check interval in minutes<input type="number" id="minutes" required min="1" max="1440" value="${data.minutes}"></label>
    <p>Select a website status to see 15 days of checks on this device. A maintenance notice can appear even when the site returns HTTP 200.</p>
    <button type="button" id="export">Export backup</button>
    <label>Restore a trusted backup<input type="file" id="import" accept=".json"></label>`,()=>{
      data.minutes=Number($('minutes').value);
      refresh();
    });
  $('export').onclick=download;
  $('import').onchange=async e=>{
    const file=e.target.files[0];
    if(!file)return;
    try{
      const restored=validate(JSON.parse(await file.text()));
      if(confirm('Replace all tabs and start checking the imported websites?')){
        data=restored;
        $('modal').close();
        selectTab(0);
        save();
        refresh();
      }
    }catch{$('error').textContent='Could not restore this backup.'}
  };
};
function download(){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  a.download='outbook.json';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
async function api(route,method='GET',body){
  const response=await fetch('/api/'+route,{method,cache:'no-store',
    headers:{'X-Linkdeck':'1',...(body?{'Content-Type':'application/json'}:{})},
    body:JSON.stringify(body),signal:AbortSignal.timeout(22000)});
  const result=await response.json();
  if(!response.ok)throw Object.assign(new Error(result.error||'Request failed'),{status:response.status});
  return result;
}
function lockEditing(locked){
  for(const id of ['add','settings','tabs','groups','logout'])$(id).inert=locked;
  $('group').disabled=locked;
}
async function save(){
  dirty=busy=true;
  render();
  lockEditing(true);
  $('sync').textContent='Saving to GitHub...';
  try{
    sha=(await api('bookmarks','PUT',{data,sha})).sha;
    dirty=false;
    $('sync').textContent='Saved to GitHub';
    lockEditing(false);
  }catch(err){
    $('sync').textContent='Unsaved. '+err.message+' Export before reloading.';
    $('backup').hidden=$('reload').hidden=false;
  }finally{busy=false}
}
async function loadCollection(){
  if(busy||dirty||dragging||$('modal').open)return;
  busy=true;
  lockEditing(true);
  const notice=data?$('sync'):$('message');
  notice.textContent='Connecting...';
  try{
    const remote=await api('bookmarks');
    if(!data||remote.sha!==sha){
      const next=remote.data?validate(remote.data):{minutes:5,tabs:[{name:'Workspace',groups:[{name:'General',sites:[]}]}]};
      data=next;
      sha=remote.sha;
      selectTab(Math.min(current,data.tabs.length-1));
      refresh();
    }
    document.body.classList.remove('locked');
    $('sync').textContent=sha?'Synced with GitHub':'Your first edit will create the collection on GitHub.';
  }catch(err){
    if(err.status===401 && data)location.reload();
    notice.textContent=err.status===401?'':err.message;
  }finally{
    busy=false;
    lockEditing(false);
  }
}
$('login').onsubmit=async e=>{
  e.preventDefault();
  if(busy)return;
  try{
    await api('auth','POST',{password:$('password').value});
    $('password').value='';
    await loadCollection();
  }catch(err){$('message').textContent=err.message}
};
$('logout').onclick=async()=>{
  try{await api('auth','DELETE');location.reload()}
  catch(err){$('sync').textContent=err.message}
};
$('backup').onclick=download;
$('reload').onclick=()=>location.reload();
window.addEventListener('beforeunload',e=>{
  if(dirty){e.preventDefault();e.returnValue=true}
});
window.addEventListener('focus',()=>{if(data)loadCollection()});
loadCollection();
