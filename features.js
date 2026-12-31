'use strict';
let toastTimer;
function toast(text){
  clearTimeout(toastTimer);
  $('toast').textContent=text;
  $('toast').hidden=false;
  $('toast').getAnimations?.().forEach(animation=>{animation.currentTime=0});
  toastTimer=setTimeout(()=>$('toast').hidden=true,3000);
}
function button(label,action){
  const b=document.createElement('button');
  b.type='button';b.textContent=label;b.onclick=action;
  return b;
}
function panel(title){
  $('panelTitle').textContent=title;
  const content=$('panelContent');
  content.request=null;
  content.replaceChildren();
  $('panel').showModal();
  return content;
}
$('panelClose').onclick=()=>$('panel').close();
function done(action){
  return ()=>{$('panel').close();action()};
}
function setupMetadata(){
  const input=$('url'),name=$('name'),desc=$('description'),hint=$('metadata');
  let sequence=0,delay;
  function decode(value){
    const box=document.createElement('textarea');
    box.innerHTML=(value||'').replaceAll('<','&lt;');
    return box.value.trim();
  }
  input.oninput=()=>{
    clearTimeout(delay);
    const token=++sequence;
    hint.textContent='';
    for(const field of [name,desc])if(field.dataset.auto===field.value)field.value='';
    if(!input.value.trim())return;
    delay=setTimeout(async()=>{
      let url;
      try{url=address(input.value)}catch{return}
      const existing=all().find(s=>s.url===url);
      hint.textContent=existing?'Already saved as '+existing.name:'Looking up page details…';
      try{
        const info=await api('health','POST',{url});
        if(token!==sequence)return;
        for(const [field,text] of [[name,info.title],[desc,info.description]]){
          if(!field.value.trim()&&text&&info.label==='Reachable'){
            field.dataset.auto=field.value=decode(text).slice(0,field.maxLength);
          }
        }
      }catch{}
      if(token!==sequence)return;
      if(!name.value)name.dataset.auto=name.value=new URL(url).hostname;
      if(!existing)hint.textContent='Review the details before saving.';
    },650);
  };
  $('modal').addEventListener('close',()=>{clearTimeout(delay);sequence++},{once:true});
}
function plotHistory(entries,rows){
  const days=Array.from({length:15},(_,i)=>{
    const end=Date.now()-(14-i)*86400000;
    return {date:new Date(end).toLocaleDateString(),end,ok:0,total:0};
  });
  let ok=0;
  for(const row of rows){
    const success=Number(row.label==='Reachable');
    ok+=success;
    const day=days.find(d=>row.time<=d.end);
    if(day){day.ok+=success;day.total++}
  }
  const chart=document.createElement('div');
  chart.className='uptime';
  const caption=document.createElement('p');
  const summary=(ok/rows.length*100).toFixed(1)+'% reachable · '+rows.length+' checks in 15 days';
  caption.textContent=summary;
  for(const d of days){
    const title=d.date+' · '+(d.total?d.ok+' of '+d.total+' reachable':'No checks');
    const bar=button('',()=>caption.textContent=title);
    bar.setAttribute('aria-label',title);bar.title=title;
    if(d.total)bar.style.background='linear-gradient(to top,#17aa79 '+100*d.ok/d.total+'%,#e25b64 0)';
    chart.append(bar);
  }
  entries.append(chart,caption);
}

async function activityKey(url){
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(url));
  return 'outbook-visit-'+Array.from(new Uint8Array(bytes)).join('.');
}
async function track(site){
  try{
    const key=await activityKey(site.url);
    const item=JSON.parse(localStorage.getItem(key)||'null');
    localStorage.setItem(key,JSON.stringify({time:Date.now(),count:(item?.count||0)+1}));
  }catch{toast('Visit history unavailable on this browser')}
}
function openSite(site){
  track(site);
  window.open(site.url,'_blank','noopener,noreferrer');
}
async function visits(freq){
  const body=panel(freq?'Most visited':'Recently opened');
  body.textContent='Loading…';
  const token=Symbol();body.request=token;
  const rows=[];
  const seen=new Set();
  try{
    for(const site of all()){
      if(seen.has(site.url))continue;
      seen.add(site.url);
      const item=JSON.parse(localStorage.getItem(await activityKey(site.url))||'null');
      if(item)rows.push({site,...item});
    }
    if(body.request!==token)return;
    body.textContent=rows.length?'':'Open a bookmark from Out Book to see it here.';
    rows.sort((a,b)=>freq?b.count-a.count:b.time-a.time);
    for(const r of rows.slice(0,50)){
      body.append(button(r.site.name+' · '+(freq?r.count+' visits':new Date(r.time).toLocaleString()),done(()=>openSite(r.site))));
    }
  }catch{body.textContent='Visit history unavailable.'}
}
$('recent').onclick=()=>visits(false);
$('frequent').onclick=()=>visits(true);
function enhanceCard(card,site,i,j){
  const link=card.querySelector('a');
  link.onclick=()=>track(site);
  link.onauxclick=e=>{if(e.button===1)track(site)};
  if(site.description)link.title=site.description+'\n'+site.url;
  if(site.tags?.length){
    const tags=document.createElement('div');
    tags.className='tags';
    for(const tag of site.tags)tags.append(button('#'+tag,()=>{$('query').value=tag;render()}));
    card.lastChild.before(tags);
  }
  function actions(){
    const body=panel(site.name);
    const action=(text,fn)=>body.append(button(text,done(fn)));
    action('Open in new tab',()=>openSite(site));
    action('Edit or move',()=>editSite(i,j));
    action('Copy URL',async()=>{
      try{await navigator.clipboard.writeText(site.url);toast('URL copied')}
      catch{prompt('Copy this URL',site.url)}
    });
    action('Check history',()=>showHistory(site));
    action('Duplicate',()=>{
      if(!confirm('Create a second copy of this bookmark?'))return;
      const copy={...site,name:(site.name+' (copy)').slice(0,100)};
      tab().groups[i].sites.splice(j+1,0,copy);save();check(copy);
    });
    action('Move to recycle bin',()=>{
      recycle('site',site,j,i);tab().groups[i].sites.splice(j,1);save();
    });
  }
  card.oncontextmenu=e=>{e.preventDefault();actions()};
  const menu=card.querySelector('button.plain');
  menu.setAttribute('aria-label','Website actions');
  menu.onclick=actions;
}
function command(){
  if(!data||busy||dirty||document.querySelector('dialog[open]'))return;
  const body=panel('Quick find');
  const input=document.createElement('input');
  input.placeholder='Search all tabs, tags, notes or commands';
  const list=document.createElement('div');list.className='matches';
  body.append(input,list);
  const actions=[
    ['Add website',()=>editSite(0)],['New tab',()=>editCollection(true)],
    ['New group',()=>editCollection(false)],['Check all websites',refresh],
    ['Notes & tasks',widgets],['Recycle bin',bin],['Settings',()=>$('settings').click()],
    ['Change theme',()=>$('theme').click()],['Recent websites',()=>visits(false)]
  ];
  const choices=[];
  data.tabs.forEach((t,i)=>{
    choices.push(['Tab · '+t.name,()=>selectTab(i)]);
    for(const g of t.groups)for(const site of g.sites){
      choices.push([site.name+' — '+t.name+' / '+g.name,()=>openSite(site),[site.url,site.notes,site.description,...(site.tags||[])].join(' ')]);
    }
  });
  let selected=0;
  function highlight(){
    Array.from(list.children).forEach((b,i)=>b.classList.toggle('selected',i===selected));
    list.children[selected]?.scrollIntoView({block:'nearest'});
  }
  input.oninput=()=>{
    list.replaceChildren();selected=0;
    const q=input.value.trim().toLowerCase();
    for(const [name,run,more=''] of [...actions,...choices]){
      if((name+' '+more).toLowerCase().includes(q))list.append(button(name,done(run)));
    }
    highlight();
  };
  input.onkeydown=e=>{
    if(e.key==='Enter')list.children[selected]?.click();
    if(['ArrowUp','ArrowDown'].includes(e.key)&&list.children.length){
      e.preventDefault();
      selected=(selected+(e.key==='ArrowUp'?-1:1)+list.children.length)%list.children.length;
      highlight();
    }
  };
  input.oninput();input.focus();
}
$('quick').onclick=command;
document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&data){e.preventDefault();command()}
});

// Entries carry their original location and can be restored even after a parent is deleted.
function pruneBin(){
  if(data?.bin)data.bin=data.bin.filter(e=>Date.now()-e.time<30*86400000);
}
function recycle(type,item,index,group){
  (data.bin??=[]).unshift({type,item,index,time:Date.now(),tab:tab().name,group:tab().groups[group]?.name});
}
function bin(){
  pruneBin();
  const body=panel('Recycle bin');
  const entries=data.bin||[];
  body.textContent=entries.length?'Recover items for 30 days.':'No deleted items.';
  for(const entry of entries){
    const line=document.createElement('div');line.className='binRow';
    const label=document.createElement('span');
    label.textContent=entry.item.name+' · '+entry.type+' · '+new Date(entry.time).toLocaleDateString();
    line.append(label,button('Restore',done(()=>{
      const {type,item,index}=entry;
      const t=data.tabs.find(t=>t.name===entry.tab)||tab();
      const g=t.groups.find(g=>g.name===entry.group)||t.groups[0];
      const list=type==='tab'?data.tabs:type==='group'?t.groups:g.sites;
      list.splice(index,0,item);
      current=data.tabs.indexOf(type==='tab'?item:t);
      entries.splice(entries.indexOf(entry),1);
      collapsed.delete(g);showFavorites(false);$('filter').value=$('query').value='';
      save();refresh();
    })));
    body.append(line);
  }
  if(entries.length)body.append(button('Empty bin',()=>{
    if(confirm('Remove all deleted items from this collection?')){
      data.bin=[];$('panel').close();save();
    }
  }));
}
$('trash').onclick=bin;
function widgets(){
  const body=panel('Notes & tasks');
  const tasks=structuredClone(data.tasks||[]);
  const note=document.createElement('textarea');
  note.rows=5;note.placeholder='Quick notes';note.value=data.memo||'';
  const list=document.createElement('div');
  const field=document.createElement('input');field.placeholder='Add a task';
  function draw(){
    list.replaceChildren();
    tasks.forEach((task,i)=>{
      const row=document.createElement('div');row.className='task';
      const label=document.createElement('label');
      const checkbox=document.createElement('input');
      checkbox.type='checkbox';checkbox.checked=task.done;
      checkbox.onchange=()=>task.done=checkbox.checked;
      label.append(checkbox,task.text);
      row.append(label,button('Remove',()=>{tasks.splice(i,1);draw()}));
      list.append(row);
    });
  }
  function append(){
    if(!field.value.trim())return;
    tasks.push({text:field.value.trim(),done:false});
    field.value='';draw();field.focus();
  }
  field.onkeydown=e=>{if(e.key==='Enter')append()};
  const row=document.createElement('div');row.className='row';
  row.append(field,button('Add',append));
  const submit=button('Save notes & tasks',done(()=>{
    append();data.memo=note.value;data.tasks=tasks;save();
  }));
  submit.className='primary';
  body.append(note,row,list,submit);draw();
}
$('widgets').onclick=widgets;
function attachOrdering(parent,items,selector){
  const nodes=Array.from(parent.querySelectorAll(selector));
  nodes.forEach((node,i)=>{
    const handle=document.createElement('span');
    handle.className='sortHandle';handle.textContent='⠿';
    handle.title='Drag to reorder. Use Alt + arrow keys on the heading.';
    const heading=selector==='[data-tab]'?node:node.querySelector('.fold');
    heading.prepend(handle);
    function move(index){
      if(index<0||index>=items.length||i===index||busy||dirty)return;
      const active=tab();
      items.splice(index,0,items.splice(i,1)[0]);
      current=data.tabs.indexOf(active);
      save();
    }
    heading.onkeydown=e=>{
      if(!e.altKey||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
      e.preventDefault();
      move(i+(['ArrowUp','ArrowLeft'].includes(e.key)?-1:1));
    };
    handle.onclick=e=>e.stopPropagation();
    handle.onpointerdown=e=>{
      if(e.button!==0||dragging||busy||dirty)return;
      e.preventDefault();dragging=true;
      handle.setPointerCapture(e.pointerId);
      let target;
      node.classList.add('moving');
      handle.onpointermove=event=>{
        const {clientX:x,clientY:y}=event;
        if(selector==='[data-tab]'){
          const bounds=parent.getBoundingClientRect();
          if(x<bounds.left+32)parent.scrollLeft-=22;
          if(x>bounds.right-32)parent.scrollLeft+=22;
        }else if(y<55||y>innerHeight-55)scrollBy(0,y<55?-25:25);
        target?.classList.remove('dropHere');
        target=document.elementFromPoint(x,y)?.closest(selector);
        if(target!==node)target?.classList.add('dropHere');
      };
      handle.onpointerup=handle.onlostpointercapture=event=>{
        dragging=false;
        node.classList.remove('moving');
        target?.classList.remove('dropHere');
        handle.onpointerup=handle.onpointermove=handle.onlostpointercapture=null;
        if(event.type==='pointerup')move(nodes.indexOf(target));
      };
    };
  });
}
function exportHTML(){
  const folder=(name,body)=>'<DT><H3>'+escapeHTML(name)+'</H3>\n<DL><p>\n'+body+'</DL><p>\n';
  const output='<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Out Book</TITLE>\n<H1>Out Book</H1>\n<DL><p>\n'+
    data.tabs.map(t=>folder(t.name,t.groups.map(g=>folder(g.name,g.sites.map(site=>
      '<DT><A HREF="'+escapeHTML(site.url)+'">'+escapeHTML(site.name)+'</A>\n').join(''))).join(''))).join('')+'</DL><p>';
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([output],{type:'text/html;charset=utf-8'}));
  link.download='outbook.html';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1500);
}
async function importHTML(event){
  const file=event.target.files[0];if(!file)return;
  event.target.value='';
  try{
    if(file.size>10000000)throw Error('File exceeds 10 MB.');
    const template=document.createElement('template');
    template.innerHTML=await file.text();
    const groups=new Map(),urls=new Set(all().map(s=>s.url));
    let added=0,skipped=0;
    for(const a of template.content.querySelectorAll('a[href]')){
      const raw=a.getAttribute('href').trim();
      let url;
      try{
        if(!/^https?:\/\//i.test(raw))throw Error();
        url=address(raw);
        if(urls.has(url))throw Error();
      }catch{skipped++;continue}
      const path=[];
      for(let p=a.parentElement;p;p=p.parentElement){
        if(p.tagName==='DL'&&p.previousElementSibling?.tagName==='H3')path.unshift(p.previousElementSibling.textContent.trim());
      }
      const name=path.filter(Boolean).join(' / ')||'Imported';
      if(!groups.has(name))groups.set(name,{name,sites:[]});
      groups.get(name).sites.push({name:a.textContent.trim()||new URL(url).hostname,url});
      urls.add(url);added++;
    }
    if(!added)throw Error('No new HTTP or HTTPS bookmarks found.');
    const imported={name:'Imported '+new Date().toLocaleDateString(),groups:[...groups.values()]};
    const next={...data,tabs:[...data.tabs,imported]};
    if(new Blob([JSON.stringify(next,null,2)]).size>=950000)throw Error('Import would exceed the collection limit.');
    if(!$('modal').open||!confirm('Add '+added+' websites in a new tab and start checks? '+skipped+' duplicate or unsupported links skipped.'))return;
    $('modal').close();data=next;selectTab(data.tabs.length-1);save();refresh();
  }catch(err){$('error').textContent=err.message}
}

function applyAccent(hex){
  const root=document.documentElement.style;
  if(/^#[0-9a-f]{6}$/i.test(hex)){
    root.setProperty('--accent',hex);$('accent').value=hex;
    const [r,g,b]=hex.slice(1).match(/../g).map(c=>parseInt(c,16));
    root.setProperty('--onAccent',r*.299+g*.587+b*.114>152?'#101620':'#fff');
  }else{
    root.removeProperty('--accent');root.removeProperty('--onAccent');
  }
  orbit.setTheme();
}
function wallpaper(value){
  document.body.style.setProperty('--photo',value?.startsWith('data:image/jpeg;base64,')?'url("'+value+'")':'none');
}
try{
  applyAccent(localStorage.getItem('outbook-accent'));
  wallpaper(localStorage.getItem('outbook-wall'));
}catch{}
$('accent').oninput=e=>applyAccent(e.target.value);
$('accent').onchange=e=>localStorage.setItem('outbook-accent',e.target.value);
$('resetAccent').onclick=()=>{localStorage.removeItem('outbook-accent');applyAccent(null)};
$('clearWall').onclick=()=>{localStorage.removeItem('outbook-wall');wallpaper(null);$('wall').value=''};
$('wall').onchange=async event=>{
  const file=event.target.files[0];if(!file)return;
  try{
    if(file.size>15000000||!/^image\/(png|jpeg|webp)$/.test(file.type))throw Error();
    const image=await createImageBitmap(file);
    const canvas=document.createElement('canvas');
    const scale=Math.min(1,1800/Math.max(image.width,image.height));
    canvas.width=image.width*scale;canvas.height=image.height*scale;
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
    image.close();
    const url=canvas.toDataURL('image/jpeg',.78);
    localStorage.setItem('outbook-wall',url);wallpaper(url);
  }catch{alert('Choose a smaller JPEG, PNG or WebP image under 15 MB.')}
};
let installPrompt;
window.addEventListener('beforeinstallprompt',event=>{
  event.preventDefault();installPrompt=event;$('install').hidden=false;
});
$('install').onclick=async()=>{
  $('install').hidden=true;await installPrompt.prompt();installPrompt=null;
};
if('serviceWorker' in navigator && location.protocol==='https:'){
  navigator.serviceWorker.register('/sw.js').catch(()=>toast('App installation unavailable.'));
}
setInterval(()=>{if(data&&!busy&&!dirty)pruneBin()},60000);
loadCollection();
