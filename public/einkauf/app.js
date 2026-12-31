'use strict';
const $=id=>document.getElementById(id);
const groups=[
 ['Obst & Gemüse',/apfel|äpfel|banan|tomat|gurk|salat|zwiebel|kartoff|beere|birne|paprika|möhre|karotte|traub|avocado|brokkoli|zitrone/i],
 ['Bäckerei',/brot|brötchen|toast|croissant|baguette/i],
 ['Kühlregal',/milch|käse|joghurt|quark|butter|sahne|eier|skyr|mozzarella/i],
 ['Fleisch & Fisch',/wurst|hackfleisch|hähnchen|lachs|fisch|schinken|salami|fleisch/i],
 ['Getränke',/wasser|saft|bier|cola|limo|kaffee|tee/i],
 ['Haushalt & Pflege',/windel|tücher|papier|seife|shampoo|zahn|waschmittel|reiniger|spül/i],
 ['Weitere Artikel',/.*/],['Erledigt',null]
];
const enc=new TextEncoder(),dec=new TextDecoder();
const b64=b=>btoa(String.fromCharCode(...b)).replaceAll('/','_').replaceAll('+','-').replaceAll('=','');
const bytes=s=>Uint8Array.from(atob(s.replaceAll('_','/').replaceAll('-','+')),c=>c.charCodeAt(0));
const random=n=>b64(crypto.getRandomValues(new Uint8Array(n)));
const prefix='unserEinkauf.1.';
let room=localStorage.getItem(prefix+'room')||'local';
const incoming=location.hash.slice(1);
if(incoming)history.replaceState(null,'',location.pathname);
let invite=/^[A-Za-z0-9_-]{43}$/.test(incoming)&&incoming!==room?incoming:null;
let data=JSON.parse(localStorage.getItem(prefix+room)||'{}');
let editing=null,timer,delay,version=0,dirty=true,busy=false,endpoint,key,last='all';
function toast(msg){
 $('toast').textContent=msg;$('toast').hidden=false;clearTimeout(timer);
 timer=setTimeout(()=>$('toast').hidden=true,3200);
}
function button(label,css,title,action){
 const el=document.createElement('button');el.className=css;el.textContent=label;
 el.setAttribute('aria-label',title);el.onclick=action;return el;
}
function render(){
 const rows=Object.entries(data).filter(([,v])=>v.name).sort((a,b)=>a[1].name.localeCompare(b[1].name,'de'));
 const done=rows.filter(([,v])=>v.done).length,open=rows.length-done;
 $('total').textContent=!rows.length?'Los geht’s!':open?open+' offen':'Alles drin!';
 $('count').textContent=done+' von '+rows.length+' im Korb';
 $('bar').max=rows.length||1;$('bar').value=done;
 $('empty').hidden=!!rows.length;$('clear').hidden=!done;
 $('list').replaceChildren();
 const buckets=groups.map(()=>[]);
 for(const [id,v] of rows){
  const row=document.createElement('div');row.className='row'+(v.done?' done':'');
  const tick=button('','tick',(v.done?'Zurücklegen: ':'Abhaken: ')+v.name,()=>change(id,{...v,done:!v.done}));
  tick.setAttribute('aria-pressed',String(v.done));
  row.append(tick,button(v.name,'edit',v.name+' bearbeiten',()=>{
   editing=id;$('name').value=v.name;$('qty').value=v.qty;$('name').focus();$('save').textContent='✓';$('cancel').hidden=false;
  }));
  if(v.qty){const q=document.createElement('span');q.className='amount';q.textContent=v.qty;row.append(q)}
  row.append(button('×','remove',v.name+' löschen',()=>{if(confirm(v.name+' entfernen?'))change(id,{})}));
  buckets[v.done?groups.length-1:groups.findIndex(([,re])=>re.test(v.name))].push(row);
 }
 buckets.forEach((items,i)=>{
  if(!items.length)return;
  const h=document.createElement('h2');h.textContent=groups[i][0]+' · '+items.length;$('list').append(h,...items);
 });
}
function store(){
 try{localStorage.setItem(prefix+room,JSON.stringify(data))}
 catch{alert('Speichern fehlgeschlagen. Prüfe den freien Speicher und die Browser-Einstellungen.')}
 render();
}
function change(id,values,batch=false){
 data[id]={...values,time:Math.max(Date.now(),(data[id]?.time||0)+1),tag:random(6)};
 if(batch)return;
 store();dirty=true;version++;
 if(key){$('status').textContent='Wird übertragen …';clearTimeout(delay);delay=setTimeout(exchange,600)}
}
function reset(){editing=null;$('add').reset();$('save').textContent='+';$('cancel').hidden=true}
function add(name,qty=''){
 name=name.trim();if(!name)return;
 const match=Object.keys(data).find(id=>data[id].name?.toLowerCase()===name.toLowerCase());
 if(!editing&&match&&!data[match].done&&!qty){toast('Schon auf der Liste');return}
 const id=editing||match||random(9);
 change(id,{name,qty:qty.trim(),done:editing?!!data[id]?.done:false});reset();
}
$('add').onsubmit=e=>{e.preventDefault();add($('name').value,$('qty').value);$('name').focus()};
$('cancel').onclick=reset;
for(const item of ['🥛 Milch','🍞 Brot','🍎 Äpfel','🥚 Eier','🍌 Bananen','🧀 Käse','🥒 Gurke','🧻 Toilettenpapier']){
 const name=item.split(' ')[1];$('quick').append(button(item,'',name+' hinzufügen',()=>{reset();add(name)}));
}
$('clear').onclick=()=>{
 if(!confirm('Alle erledigten Artikel entfernen?'))return;
 const ids=Object.keys(data).filter(id=>data[id].done);
 ids.forEach((id,i)=>change(id,{},i<ids.length-1));reset();
};
$('copy').onclick=async()=>{
 const text=Object.values(data).filter(v=>v.name&&!v.done).map(v=>'• '+[v.name,v.qty].filter(Boolean).join(' – ')).join('\n');
 if(!text)return toast('Keine offenen Artikel');
 try{await navigator.clipboard.writeText(text);toast('Offene Artikel kopiert')}catch{prompt('Liste kopieren',text)}
};
// Merge each item independently. Deletions keep a timestamp so stale devices cannot restore them.
function merge(records){
 let changed=false;
 for(const [id,v] of Object.entries(records)){
  if(!/^[a-zA-Z0-9_-]{12}$/.test(id)||!Number.isSafeInteger(v?.time)||typeof v.tag!=='string')continue;
  if(v.name!==undefined&&(typeof v.name!=='string'||typeof v.qty!=='string'||typeof v.done!=='boolean'))continue;
  const old=data[id];
  if(!old||v.time>old.time||(v.time===old.time&&v.tag>old.tag)){data[id]=v;changed=true}
 }
 if(changed)store();
}
window.addEventListener('storage',e=>{if(e.key===prefix+room&&e.newValue)merge(JSON.parse(e.newValue))});
async function init(){
 const raw=bytes(room);
 key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
 endpoint='https://ntfy.sh/ek-'+b64(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)));
 await exchange();
}
async function request(path,options={}){
 const res=await fetch(endpoint+path,{...options,signal:AbortSignal.timeout(12000),credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
 if(!res.ok)throw Error(res.status);
 return res;
}
async function send(batch){
 const iv=crypto.getRandomValues(new Uint8Array(12));
 const buf=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,enc.encode(JSON.stringify(batch)));
 await request('',{method:'POST',body:'ek1.'+b64(iv)+'.'+b64(new Uint8Array(buf))});
}
async function exchange(){
 if(!endpoint||busy||document.hidden)return;
 busy=true;
 try{
  const log=await (await request('/json?poll=1&since='+last)).text();
  const updates=[];
  for(const line of log.trim().split('\n').filter(Boolean)){
   const msg=JSON.parse(line);
   if(msg.event!=='message')continue;
   if(Number.isSafeInteger(msg.time))last=String(msg.time);
   try{
    const [format,nonce,cipher]=msg.message.split('.');
    if(format!=='ek1')continue;
    const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(nonce)},key,bytes(cipher));
    updates.push(JSON.parse(dec.decode(plain)));
   }catch{/* Ignore unrelated or unauthenticated messages. */}
  }
  for(const update of updates)merge(update);
  if(dirty){
   const start=version;
   let batch={};
   for(const [id,v] of Object.entries(data)){
    if(enc.encode(JSON.stringify({...batch,[id]:v})).length>2900){await send(batch);batch={}}
    batch[id]=v;
   }
   if(Object.keys(batch).length)await send(batch);
   dirty=start!==version;
  }
  $('status').textContent=dirty?'Übertragung offen':'Abgleich · '+new Date().toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'});
 }catch{$('status').textContent='Abgleich ausstehend ↻'}
 finally{busy=false}
}
function show(){
 $('info').textContent=invite?'Einladung annehmen? Deine bisherige Liste bleibt separat auf diesem Gerät.':room==='local'?'Verbinde diese Liste und schicke den privaten Link an das zweite Handy.':'Öffne den gleichen privaten Link auf dem zweiten Handy.';
 $('sync').hidden=!!invite||room==='local';$('link').hidden=true;
 $('connect').textContent=invite?'Einladung annehmen':room==='local'?'Verbinden und Link teilen':'Privaten Link teilen';
 $('modal').showModal();
}
$('share').onclick=$('status').onclick=show;
$('close').onclick=()=>$('modal').close();
$('sync').onclick=()=>{$('modal').close();dirty=true;version++;exchange()};
$('connect').onclick=async()=>{
 if(invite){
  localStorage.setItem(prefix+'room',invite);location.reload();return;
 }
 if(room==='local'){
  room=random(32);store();localStorage.setItem(prefix+'room',room);init();
  $('sync').hidden=false;$('connect').textContent='Privaten Link teilen';
 }
 const url=location.origin+location.pathname+'#'+room;
 $('link').value=url;$('link').hidden=false;
 try{
  if(navigator.share)await navigator.share({title:'Unser Einkauf',url});
  else{await navigator.clipboard.writeText(url);$('info').textContent='Link kopiert. Du kannst ihn jetzt verschicken.'}
 }catch{$('link').select()}
};
render();
if(invite)show();
else if(room!=='local'){
 $('status').textContent='Verbindung …';init();
 setInterval(exchange,10000);
 window.addEventListener('online',exchange);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden){dirty=true;version++;exchange()}});
}
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>toast('Offline-Modus nicht verfügbar'));
