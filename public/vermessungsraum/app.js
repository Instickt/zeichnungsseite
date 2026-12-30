{
const $=i=>document.getElementById(i),box=$('bild'),RAD=Math.PI/180;let L=RAUM.l,B=RAUM.b;
const klemm=(v,a,b)=>Math.min(b,Math.max(a,v)),rund=v=>Math.round(v*100)/100,cm=v=>Math.round(v*100),meter=v=>v.toFixed(2).replace('.',',')+' m';
const eng=()=>innerWidth<760;
const el=(t,o={},...k)=>{const e=document.createElement(t);for(const[a,v]of Object.entries(o))a.startsWith('on')||a in e&&a!='list'?e[a]=v:e.setAttribute(a,v);e.append(...k);return e};

// ---------- Stand, Rückgängig, Speichern ----------
const sauber=(t,l=L,b=B)=>{if(!t||!BAU[t.typ]||typeof t.id!='string'||t.typ=='db'&&!DB[t.k])return null;const z=(v,a,b,s)=>Number.isFinite(+v)?klemm(+v,a,b):s;
 const e={id:t.id.slice(0,40),typ:t.typ,n:String(t.n??'Teil').slice(0,40),x:z(t.x,0,l,1),y:z(t.y,0,b,1),b:z(t.b,.1,100,1),t:z(t.t,.1,100,1),h:z(t.h,.05,15,1),dreh:((Math.round(z(t.dreh,-3600,3600,0))%360)+360)%360};
 for(const k of['pc','stuhl','holz','sp','aus'])if(t[k])e[k]=1;if(t.typ=='db')e.k=t.k;if(t.g&&GERAETE[t.g])e.g=t.g;if(t.w!=null&&t.w!==''&&Number.isFinite(+t.w))e.w=klemm(+t.w,0,50000);return e};
const MEHR_RAEUME=30,MEHR_TEILE=200;
const saubere=(a,r)=>Array.isArray(a)?a.slice(0,MEHR_TEILE).map(t=>sauber(t,r.l,r.b)).filter(Boolean):null;
// Jeder Raum hat eigene Maße, Türen, Teile und Kühlwerte. teile und klima gehören zum offenen Raum. Gerechnet wird ab dessen Ecke, x und y sind die Lage auf dem gemeinsamen Plan.
const start0=()=>({...raumSauber(STARTRAUM),teile:saubere(AUSGANG,STARTRAUM),klima:Kuehlung.sauber(null)});
const leseRaeume=d=>{if(!d)return null;if(!Array.isArray(d.raeume)){const t=saubere(d.teile,STARTRAUM);return t&&[{...start0(),teile:t,klima:Kuehlung.sauber(d.klima)}]}
 const ids=new Set(),r=d.raeume.slice(0,MEHR_RAEUME).map(x=>{const e=raumSauber(x);if(!e||ids.has(e.id))return null;ids.add(e.id);return{...e,teile:saubere(x.teile,e)||[],klima:Kuehlung.sauber(x.klima)}}).filter(Boolean);if(!r.length)return null;if(!ids.has('start'))r.unshift(start0());r.forEach((x,i)=>{if(x.x==null||x.y==null){const v=r.slice(0,i);x.x=v.length?Math.ceil(Math.max(...v.map(o=>o.x+o.l))+1):0;x.y=0}});return r};
let raeume=[start0()],aktiv='start',teile=raeume[0].teile,klima=raeume[0].klima,zur=[],vorw=[],wahl=null,ansicht=null; // ansicht: null | 'teil' | 'teile' | 'kuehl' | 'raeume'
let spaeter=null,db=null,dbBereit=false,offen=false,schreibt=false,uhr=0,speicherText='Stand wird geladen';
const KEY='vermessungsraum3d';
const kern=()=>raumSauber(RAUM);
const ablegen=()=>{raeume=raeume.map(r=>r.id==aktiv?{...kern(),teile,klima}:r)};
const alles=()=>{ablegen();return JSON.stringify(raeume)};
const merkt=()=>{try{ablegen();localStorage.setItem(KEY,JSON.stringify({raeume,aktiv,offen,zeit:Date.now()}))}catch{}};
// PLAN: alle Räume mit ihrer Lage gegenüber der Ecke des offenen Raums. FELD ist der Umriss von allem.
const TUERWEG=[],TORWEG=[];let PLAN=[],FELD={x0:0,y0:0,x1:L,y1:B};
function planen(){ablegen();PLAN=raeume.map(r=>({r,x:r.x-RAUM.x,y:r.y-RAUM.y,teile:r.teile}));FELD={x0:Math.min(...PLAN.map(e=>e.x)),y0:Math.min(...PLAN.map(e=>e.y)),x1:Math.max(...PLAN.map(e=>e.x+e.r.l)),y1:Math.max(...PLAN.map(e=>e.y+e.r.b))}}
function wege(){TUERWEG.length=TORWEG.length=0;const dazu=(z,x,y)=>{if(x>-.01&&y>-.01&&x<L+.01&&y<B+.01)z.push([x,y])};for(const e of PLAN)for(const t of e.r.tueren){if(t.zu)continue;const q=tuerLage(e.r,t);
 if(t.tor){for(let s=.1;s<t.breite;s+=.2)for(let n=-.8;n<=.8;n+=.2)dazu(TORWEG,e.x+q.a[0]+q.u[0]*s+q.n[0]*n,e.y+q.a[1]+q.u[1]*s+q.n[1]*n);continue}
 for(let w=0;w<=q.w;w+=5)for(let s=.1;s<=t.breite;s+=.085)dazu(TUERWEG,e.x+q.h[0]+s*(q.d[0]*Math.cos(w*RAD)+q.s[0]*Math.sin(w*RAD)),e.y+q.h[1]+s*(q.d[1]*Math.cos(w*RAD)+q.s[1]*Math.sin(w*RAD)))}}
// Macht einen Raum zum offenen Raum, ohne zu zeichnen
function stelleRaum(r){delete RAUM.halle;Object.assign(RAUM,raumSauber(r));L=RAUM.l;B=RAUM.b}
let lokal=null;try{lokal=JSON.parse(localStorage.getItem(KEY))}catch{}
{const a=leseRaeume(lokal);if(a){raeume=a;offen=!!lokal.offen;if(a.some(r=>r.id==lokal.aktiv))aktiv=lokal.aktiv}const r=raeume.find(r=>r.id==aktiv);teile=r.teile;klima=r.klima;stelleRaum(r)}
const abbild=alles;
let vorher=abbild();
// Rückgängig gilt für alle Räume zusammen und führt in den Raum zurück, in dem geändert wurde
function fest(){const j=abbild();if(j==vorher)return;zur.push([vorher,aktiv]);if(zur.length>100)zur.shift();vorw=[];vorher=j;speichern();zeichne()}
function setze(j,a){const alt=aktiv;raeume=JSON.parse(j);const r=raeume.find(r=>r.id==a)||raeume.find(r=>r.id==aktiv)||raeume[0];if(r.id!=alt)oeffneRaum(r.id,true);else{teile=r.teile;klima=r.klima;stelleRaum(r);baueRaum();ziel=null;if(mann.x>L||mann.y>B)anTuer()}vorher=j;if(wahl&&!teile.some(t=>t.id==wahl&&!t.aus)){wahl=null;if(ansicht=='teil')ansicht=null}zeichne();blatt()}
function schritt(von,nach){if(!von.length)return;const[j,a]=von.pop();nach.push([abbild(),a]);setze(j,a);speichern()}
function speichern(){offen=true;merkt();clearTimeout(uhr);uhr=setTimeout(schreibe,600)}
async function schreibe(){if(!offen||!dbBereit||schreibt)return;schreibt=true;const j=alles();let gut=false;
 try{await db.doc('plan/aktuell').set({raeume:JSON.parse(j),zeit:Date.now()});gut=true;speicherText='Gespeichert, auf Handy und PC derselbe Stand';if(alles()==j){offen=false;merkt()}}
 catch(e){speicherText='Nur auf diesem Gerät gespeichert'}
 schreibt=false;const s=$('stand');if(s)s.textContent=speicherText;if(offen&&gut)uhr=setTimeout(schreibe,300)}
// Stand vom anderen Gerät übernehmen. Der offene Raum bleibt offen, solange es ihn gibt.
function uebernimm(fern){if(JSON.stringify(fern)==alles())return;zur=[];vorw=[];raeume=fern;if(!fern.some(r=>r.id==aktiv)){oeffneRaum('start',true);vorher=abbild();return}setze(JSON.stringify(fern),aktiv);merkt()}
// Kam ein Stand an, während man zog oder das Raumfenster offen war, wird er danach übernommen. Eigene neue Änderungen im offenen Raum bleiben.
function nachholen(){const f=spaeter;spaeter=null;if(!f)return;if(!offen)return uebernimm(f);ablegen();const ich=raeume.find(r=>r.id==aktiv);raeume=f.some(r=>r.id==aktiv)?f.map(r=>r.id==aktiv?ich:r):[...f,ich];zur=[];vorw=[];baueRaum();vorher=abbild();zeichne();merkt()}
(async()=>{const nur=()=>{if(!dbBereit){speicherText='Nur auf diesem Gerät gespeichert';const s=$('stand');if(s)s.textContent=speicherText}};const t=setTimeout(nur,10000);
 try{db=await window.claude?.use?.('db')}catch{}if(!db)return nur();
 db.doc('plan/aktuell').onSnapshot(s=>{if(s.metadata.fromCache||s.metadata.hasPendingWrites)return;clearTimeout(t);const erst=!dbBereit;dbBereit=true;const d=s.exists?s.data():null,fern=leseRaeume(d);
  speicherText='Gespeichert, auf Handy und PC derselbe Stand';const st=$('stand');if(st)st.textContent=speicherText;
  spaeter=null;if(offen){if(erst&&fern&&lokal?.offen&&lokal.zeit<(d.zeit||0)&&!zur.length){offen=false}else{if(erst&&fern){const g=JSON.stringify(fern);if(g!=abbild())zur.unshift([g,aktiv])}schreibe();return}}
  if(fern){if(greift||entwurf||hochgeladen)spaeter=fern;else uebernimm(fern)}},()=>{dbBereit=false;nur()})})();

// ---------- Geometrie ----------
const ecken=e=>{const c=Math.cos(e.dreh*RAD),s=Math.sin(e.dreh*RAD);return[[1,1],[1,-1],[-1,-1],[-1,1]].map(([i,k])=>{const u=i*e.b/2,v=k*e.t/2;return[e.x+u*c+v*s,e.y-u*s+v*c]})};
const huelle=e=>{const p=ecken(e),x=p.map(q=>q[0]),y=p.map(q=>q[1]);return{x0:Math.min(...x),x1:Math.max(...x),y0:Math.min(...y),y1:Math.max(...y)}};
function schneidet(a,b){const P=ecken(a),Q=ecken(b);for(const d of[a.dreh,a.dreh+90,b.dreh,b.dreh+90]){const nx=Math.cos(d*RAD),ny=-Math.sin(d*RAD),f=p=>p[0]*nx+p[1]*ny,p=P.map(f),q=Q.map(f);if(Math.min(...p)>=Math.max(...q)-.004||Math.min(...q)>=Math.max(...p)-.004)return false}return true}
const drin=(e,x,y,r=0)=>{const c=Math.cos(e.dreh*RAD),s=Math.sin(e.dreh*RAD),dx=x-e.x,dy=y-e.y;const u=Math.max(0,Math.abs(dx*c-dy*s)-e.b/2),v=Math.max(0,Math.abs(dx*s+dy*c)-e.t/2);return r?u*u+v*v<r*r:u==0&&v==0};
const imTuerweg=e=>TUERWEG.some(p=>drin(e,...p));
// Räume, die im offenen Raum stehen oder ihn schneiden, als Flächen
const bloecke=()=>PLAN.filter(e=>e.r.id!=aktiv&&!enthaelt(e.r,RAUM)&&e.x<L-.01&&e.y<B-.01&&e.x+e.r.l>.01&&e.y+e.r.b>.01).map(e=>({n:e.r.n,x:e.x+e.r.l/2,y:e.y+e.r.b/2,b:e.r.l,t:e.r.b,dreh:0}));
const sichtbar=()=>teile.filter(t=>!t.aus);
function probleme(e){const o=sichtbar().filter(t=>t.id!=e.id&&schneidet(e,t)).map(t=>t.n),r=[];if(o.length)r.push('Überschneidet sich mit '+o.join(' und '));for(const b of bloecke())if(schneidet(e,b))r.push('Steht im Weg von '+b.n);if(imTuerweg(e))r.push('Eine Tür geht nicht mehr ganz auf');if(TORWEG.some(p=>drin(e,...p)))r.push('Steht vor dem Tor');if(hoehe(e)>RAUM.h)r.push('Höher als der Raum');const h=huelle(e);if(h.x0<-.004||h.y0<-.004||h.x1>L+.004||h.y1>B+.004)r.push('Passt so nicht in den Raum');return r}
const paare=()=>{const s=sichtbar(),r=[];for(const b of bloecke())for(const a of s)if(schneidet(a,b))r.push([a,b]);s.forEach((a,i)=>s.slice(i+1).forEach(b=>{if(schneidet(a,b))r.push([a,b])}));return r};
function halten(e){const h=huelle(e),bx=h.x1-h.x0,by=h.y1-h.y0;e.x=bx>L?L/2:e.x+Math.max(0,-h.x0)-Math.max(0,h.x1-L);e.y=by>B?B/2:e.y+Math.max(0,-h.y0)-Math.max(0,h.y1-B)}
function einrasten(e){if(e.dreh%90)return;const h=huelle(e),n=sichtbar().filter(t=>t.id!=e.id).map(huelle);
 for(const[a,b,m,g]of[['x','y',L],['y','x',B]]){let best=.06;const kand=[0,m];for(const q of n)if(q[b+0]<h[b+1]+.3&&q[b+1]>h[b+0]-.3)kand.push(q[a+0],q[a+1]);for(const k of kand)for(const r of[h[a+0],h[a+1]])if(Math.abs(k-r)<Math.abs(best))best=k-r;if(best<.06)e[a]+=best}}
function abstaende(e){const h=huelle(e),r={l:h.x0,r:L-h.x1,o:h.y0,u:B-h.y1};for(const t of sichtbar()){if(t.id==e.id)continue;const q=huelle(t),qx=q.y0<h.y1-.01&&q.y1>h.y0+.01,qy=q.x0<h.x1-.01&&q.x1>h.x0+.01;
 if(qx){if(q.x1<=h.x0+.01)r.l=Math.min(r.l,h.x0-q.x1);if(q.x0>=h.x1-.01)r.r=Math.min(r.r,q.x0-h.x1)}if(qy){if(q.y1<=h.y0+.01)r.o=Math.min(r.o,h.y0-q.y1);if(q.y0>=h.y1-.01)r.u=Math.min(r.u,q.y0-h.y1)}}return[h,r]}

// ---------- Szene ----------
let rend;try{rend=new THREE.WebGLRenderer({antialias:true})}catch{$('warte').textContent='Dieses Gerät kann die 3D-Ansicht nicht anzeigen. Bitte in Chrome oder am PC öffnen.';throw new Error('WebGL fehlt')}
rend.setPixelRatio(Math.min(devicePixelRatio,2));rend.shadowMap.enabled=true;rend.shadowMap.type=THREE.PCFSoftShadowMap;rend.shadowMap.autoUpdate=false;$('warte').remove();box.append(rend.domElement);
const sz=new THREE.Scene(),cam=new THREE.PerspectiveCamera(60,1,.1,600);sz.background=new THREE.Color(0xaeb7bc);
sz.add(new THREE.HemisphereLight(0xffffff,0xdedcd8,.8));const sonne=new THREE.DirectionalLight(0xffffff,.34);{const s=sonne;s.castShadow=true;s.shadow.mapSize.set(2048,2048);s.shadow.bias=-.0008;sz.add(s,s.target)}
const wandSchilder=new THREE.Group(),haus=new THREE.Group(),nachbarn=new THREE.Group(),raumNamen=new THREE.Group();sz.add(wandSchilder,haus,nachbarn,raumNamen);
const aussenBoden=new THREE.Mesh(new THREE.PlaneGeometry(1,1),stoff(0x8d9498));aussenBoden.rotation.x=-Math.PI/2;aussenBoden.position.y=-.05;sz.add(aussenBoden);
const raster=new THREE.LineSegments(new THREE.BufferGeometry(),new THREE.LineBasicMaterial({color:0x2b3338,transparent:true,opacity:.35,depthTest:false}));raster.visible=false;raster.renderOrder=3;sz.add(raster);
const huellen=new Map(),fremd=new Map(); // gebaute Wände und Teile der Räume, bleiben beim Wechseln erhalten
const alleTore=()=>PLAN.flatMap(e=>(huellen.get(e.r.id)?.tore||[]).map(t=>[t,e.x+t.x,e.y+t.y]));
function stelleRaeume(){for(const e of PLAN){for(const m of[huellen,fremd,leute])m.get(e.r.id)?.g.position.set(e.x,0,e.y)}for(const s of raumNamen.children){const e=PLAN.find(e=>e.r.id==s.userData.raum);if(e)s.position.set(e.x+(e.r.halle?Math.min(e.r.l/2,3.5):e.r.l/2),.3,e.y+(e.r.halle?.9:e.r.b/2))}
 const m=Math.max(FELD.x1-FELD.x0,FELD.y1-FELD.y0)*3+200;aussenBoden.scale.set(m,m,1);aussenBoden.position.x=(FELD.x0+FELD.x1)/2;aussenBoden.position.z=(FELD.y0+FELD.y1)/2;const o=rasterMass();raster.position.set(-(RAUM.x%o),.02,-(RAUM.y%o));rend.shadowMap.needsUpdate=true}
// Linien im Meter, bei sehr großen Hallen alle 5, 10 oder 50 Meter
const rasterMass=()=>{const m=Math.max(FELD.x1-FELD.x0,FELD.y1-FELD.y0);return m<=150?1:m<=500?5:m<=1500?10:50};
function rasterBauen(){const p=[],o=rasterMass(),x0=(Math.floor(FELD.x0/o)-12)*o,x1=(Math.ceil(FELD.x1/o)+12)*o,y0=(Math.floor(FELD.y0/o)-12)*o,y1=(Math.ceil(FELD.y1/o)+12)*o;for(let x=x0;x<=x1;x+=o)p.push(x,0,y0,x,0,y1);for(let y=y0;y<=y1;y+=o)p.push(x0,0,y,x1,0,y);raster.geometry.dispose();raster.geometry=new THREE.BufferGeometry();raster.geometry.setAttribute('position',new THREE.Float32BufferAttribute(p,3))}
function sicht(){const g=modus=='gehen';for(const h of huellen.values())h.decke.visible=h.hoch.visible=g;ich.visible=!g;wandSchilder.visible=!g&&ansicht!='ordnen';raster.visible=ansicht=='ordnen';for(const s of raumNamen.children)s.visible=!g&&(ansicht=='ordnen'||s.userData.raum!=aktiv&&!s.userData.drum)}
function baueRaum(){planen();wege();const alle=raeume.map(raumSauber),da=new Set();
 for(const e of PLAN){const id=e.r.id,r=raumSauber(e.r),key=JSON.stringify([r.l,r.b,r.h,r.halle,r.tueren,fremdeTueren(alle,r).map(t=>[t.wand,t.von,t.breite,t.hoch])]);da.add(id);let h=huellen.get(id);if(h?.key!=key){if(h)abriss(h);h={...raumBauen(r,alle),key};huellen.set(id,h);haus.add(h.g)}
  if(id==aktiv)continue;const t=e.teile.filter(t=>!t.aus),k=JSON.stringify(t);let f=fremd.get(id);if(f?.key!=k){if(f){nachbarn.remove(f.g);freigeben(f.g)}f={key:k,g:new THREE.Group()};for(const x of t){const m=modell(x);m.position.set(x.x,0,x.y);const q=new THREE.Group();q.add(m);m.rotation.y=x.dreh*RAD;f.g.add(q)}f.g=buendeln(f.g);fremd.set(id,f);nachbarn.add(f.g)}f.g.visible=true}
 for(const[id,h]of huellen)if(!da.has(id)){abriss(h);huellen.delete(id)}for(const[id,f]of fremd)if(!da.has(id)){nachbarn.remove(f.g);freigeben(f.g);fremd.delete(id)}else if(id==aktiv)f.g.visible=false;
 for(const k of[...raumNamen.children])weg(k);if(PLAN.length>1)for(const e of PLAN){const s=schild(e.r.n);s.userData.raum=e.r.id;s.userData.drum=enthaelt(e.r,RAUM)&&!e.r.halle;raumNamen.add(s)}
 schattenOrt=null;stelleLeute();
 for(const k of[...wandSchilder.children])weg(k);const N=wandNamen(RAUM);if(RAUM.id!='start')for(const[w,x,y]of[['o',L/2,-.32],['u',L/2,B+.32],['l',-.32,B/2],['r',L+.32,B/2]]){const s=schild(N[w]);s.position.set(x,.1,y);wandSchilder.add(s)}
 stelleRaeume();sicht();document.querySelector('h1').textContent=RAUM.n;groesse()}
// Schatten nur dort, wo man hinsieht. So bleiben sie auch in einer sehr großen Halle scharf
let schattenOrt=null;
function schatten(){const l=FELD.x1-FELD.x0,b=FELD.y1-FELD.y0,ganzR=Math.hypot(l,b)/2+1.2,nah=modus=='gehen'?40:Math.max(40,abstand()*.8),R=Math.min(ganzR,nah),[x,y]=R==ganzR?[(FELD.x0+FELD.x1)/2,(FELD.y0+FELD.y1)/2]:modus=='gehen'?[mann.x,mann.y]:[flug.x,flug.y],s=schattenOrt;
 if(s&&Math.hypot(s.x-x,s.y-y)<R*.3&&R<s.R*1.3&&R>s.R*.6)return;schattenOrt={x,y,R};const c=sonne.shadow.camera,H=20+R*.6;sonne.position.set(x-H*.14,H,y+H*.2);sonne.target.position.set(x,0,y);sonne.target.updateMatrixWorld();Object.assign(c,{left:-R,right:R,top:R,bottom:-R,near:1,far:30+R*2});c.updateProjectionMatrix();sonne.shadow.normalBias=.02+R*.0015;rend.shadowMap.needsUpdate=true}
// ---------- Mitarbeiter ----------
// Die Zahl gilt je Raum und zählt auch bei der Kühlung. Ohne eigene Angabe ist es einer je Stuhl
const zahlLeute=(t,k)=>k?.personen??t.filter(e=>!e.aus&&e.stuhl).length,leute=new Map();
const BANK=new Set(['werkbank','montage','schweisstisch','platte','becken','einstellstand','smartline','saege','drehbank']),KEINER=new Set(['trafo','aggregat','kessel','absaug','spind2','tank','server','kuehlschrank','schirm','spaene','bandfilter','stapler','hochhub','lift','geraetklein','drucker']),
 ABLAGE=new Set(['lager','kragarm','langgut','schub','scheiben','kleinteil','lift','schwerlast','palettevoll','palettestahl','gitter','klt','wzwagen','vitrine','lochwand','drucker','rollen','fassregal','kuehlschrank','spruehwasch']);
// Plätze im Raum: Stühle, Maschinen und Bänke, Regale. Zu jedem gehört die Stelle davor, an die man herangeht
function plaetze(t){const s=[],m=[],a=[];for(const e of t){if(e.aus)continue;const w=e.dreh*RAD,an=(l,sitzt)=>({x:e.x+Math.sin(w)*(e.t/2+l),y:e.y+Math.cos(w)*(e.t/2+l),w,sitzt,id:e.id,rx:Math.cos(w),ry:-Math.sin(w)}),f=e.typ=='db'?DB[e.k].f:e.typ;
 if(e.stuhl)s.push({...an(.14,1),vor:an(.62,0)});else if(e.typ=='contura'||e.typ=='oinspect'||e.typ=='kasten'||e.typ=='tisch'&&(e.g||e.pc||e.holz)||e.typ=='db'&&(DB[e.k].w&&!KEINER.has(f)&&f!='spruehwasch'||BANK.has(f)))m.push(an(.36,0));else if(['regal','status','wasch','schrank','side','wagen'].includes(f)||ABLAGE.has(f))a.push(an(.34,0))}return[s,m,a]}
const inTeil=(t,x,y,r)=>t.some(e=>!e.aus&&drin(e,x,y,r));
function leuteOrte(r,t,n){let[s,m,a]=plaetze(t);const rein=(x,y)=>x>.25&&y>.25&&x<r.l-.25&&y<r.b-.25&&!inTeil(t,x,y,.2),steh=p=>{for(const q of[0,.35,-.35,.7,-.7]){const x=p.x+p.rx*q,y=p.y+p.ry*q;if(rein(x,y))return{...p,x,y}}};m=m.map(steh).filter(Boolean);a=a.map(steh).filter(Boolean);
 const o=[...s,...m].slice(0,n),frei=(x,y)=>rein(x,y)&&!o.some(p=>Math.hypot(p.x-x,p.y-y)<.6);
 for(let i=1;i<n*12+60&&o.length<n;i++){const F=30+n,d=r.tueren[0],q=d?tuerLage(r,d).a:[0,0],lx=Math.min(r.l,F),ly=Math.min(r.b,F),x=klemm(q[0]-lx/2,0,r.l-lx)+.5+(lx-1)*((i*.61803)%1),y=klemm(q[1]-ly/2,0,r.b-ly)+.5+(ly-1)*((i*.7548777)%1);if(frei(x,y)&&!r.tueren.some(d=>{const q=tuerLage(r,d);return Math.hypot(q.a[0]+q.u[0]*d.breite/2-x,q.a[1]+q.u[1]*d.breite/2-y)<d.breite/2+.7}))o.push({x,y,w:i*2.4,sitzt:0,los:1})}return{orte:o,m,a}}
// Weg im Raum um alles herum, auf einem Raster um Start und Ziel
function leuteWegSuche(r,t,von,nach){const R=.2,W=6,x0=Math.max(R,Math.min(von.x,nach.x)-W),y0=Math.max(R,Math.min(von.y,nach.y)-W),x9=Math.min(r.l-R,Math.max(von.x,nach.x)+W),y9=Math.min(r.b-R,Math.max(von.y,nach.y)+W),S=Math.max(.1,Math.sqrt((x9-x0)*(y9-y0)/25000)),NX=Math.floor((x9-x0)/S)+1,NY=Math.floor((y9-y0)/S)+1,zu=new Uint8Array(NX*NY);
 for(const e of t){if(e.aus)continue;const h=huelle(e);for(let i=Math.max(0,Math.floor((h.x0-R-x0)/S)),i9=Math.min(NX-1,Math.ceil((h.x1+R-x0)/S));i<=i9;i++)for(let k=Math.max(0,Math.floor((h.y0-R-y0)/S)),k9=Math.min(NY-1,Math.ceil((h.y1+R-y0)/S));k<=k9;k++)if(drin(e,x0+i*S,y0+k*S,R-.02))zu[k*NX+i]=1}
 const nah=p=>{const a=Math.round((p.x-x0)/S),b=Math.round((p.y-y0)/S);let c=-1,d0=99;for(let i=-5;i<=5;i++)for(let k=-5;k<=5;k++){const u=a+i,v=b+k,d=i*i+k*k;if(u>=0&&v>=0&&u<NX&&v<NY&&d<d0&&!zu[v*NX+u]){d0=d;c=v*NX+u}}return c},s=nah(von),z=nah(nach);if(s<0||z<0)return null;
 const vor=new Int32Array(NX*NY).fill(-1),q=[z];vor[z]=z;for(let p=0;p<q.length&&vor[s]<0;p++){const c=q[p],i=c%NX,k=(c-i)/NX;for(const[a,b]of[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){const u=i+a,v=k+b;if(u<0||v<0||u>=NX||v>=NY)continue;const m=v*NX+u;if(vor[m]>=0||zu[m]||a&&b&&(zu[k*NX+u]||zu[v*NX+i]))continue;vor[m]=c;q.push(m)}}if(vor[s]<0)return null;
 const w=[];for(let c=s;;c=vor[c]){w.push([x0+c%NX*S,y0+(c-c%NX)/NX*S]);if(vor[c]==c)break}
 const sicht=(a,b)=>{const n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/S*2);for(let i=1;i<=n;i++)if(zu[Math.round((a[1]+(b[1]-a[1])*i/n-y0)/S)*NX+Math.round((a[0]+(b[0]-a[0])*i/n-x0)/S)])return false;return true};
 const o=[w[0]];for(let i=0;i<w.length-1;){let j=w.length-1;while(j>i+1&&!sicht(w[i],w[j]))j=i+(j-i>>1);o.push(w[j]);i=j}return o}
const zufall=(a,b)=>a+Math.random()*(b-a);
// Der Ablauf: am eigenen Platz arbeiten, ein Teil aus dem Regal holen, zurück an die Maschine, ab und zu bei einem Kollegen oder am Rechner vorbei
function leuteNaechstes(h,p){const weit=q=>Math.hypot(q.x-p.x,q.y-p.y),besetztV=new Set(h.alle.filter(o=>o!=p).map(o=>o.ziel)),wahlAus=l=>{const k=l.filter(q=>q!=p.ziel&&q!=p.heim&&!besetztV.has(q)&&!h.orte.some(o=>o!=p.heim&&o.id&&o.id==q.id)&&weit(q)<30).sort((a,b)=>weit(a)-weit(b)).slice(0,5);return k[Math.random()*k.length|0]};
 let z,kiste=false;if(p.ziel==p.heim&&!p.heim.los){p.dran=(p.dran||0)+1;z=p.heim.sitzt&&p.dran%2?wahlAus(h.m)||wahlAus(h.a):wahlAus(h.a)||wahlAus(h.m)}else if(p.heim.los){z=h.a.includes(p.ziel)?wahlAus(h.m)||wahlAus(h.a):wahlAus(h.a)||wahlAus(h.m)}else z=p.heim;
 kiste=h.a.includes(p.ziel)&&!!z;if(!z&&p.heim.los)for(let i=0;i<20&&!z;i++){const x=p.x+zufall(-12,12),y=p.y+zufall(-12,12);if(x>.4&&y>.4&&x<h.r.l-.4&&y<h.r.b-.4&&!inTeil(h.t,x,y,.3))z={x,y,w:zufall(0,6.28),sitzt:0,los:1}}
 if(!z){p.bis=zufall(8,16);return}const w=leuteWegSuche(h.r,h.t,p,z.vor||z);if(!w){p.bis=zufall(5,10);if(p.ziel!=p.heim&&p.heim==z){p.x=z.x;p.y=z.y;p.ziel=z;p.w=z.w}return}p.weg=[...w,[z.x,z.y]];p.ziel=z;p.kiste=kiste;p.warte=0}
const dreh=(a,b,s)=>{const d=Math.atan2(Math.sin(b-a),Math.cos(b-a));return a+klemm(d,-s,s)};
function leutePerson(h,p,dt,suche){p.t+=dt;if(!p.weg.length){p.w=dreh(p.w,p.ziel.w,4*dt);p.bis-=dt;if(p.bis<=0&&suche.n>0){suche.n--;leuteNaechstes(h,p)}return p.ziel.sitzt?'sitzt':'arbeitet'}
 const[x,y]=p.weg[0],dx=x-p.x,dy=y-p.y,d=Math.hypot(dx,dy),s=1.15*dt;if(d>.02){const r=Math.atan2(-dx,-dy);p.w=dreh(p.w,r,6*dt);
  const ux=dx/d,uy=dy/d;if(p.warte<1.2&&h.alle.some((o,i)=>o!=p&&(o.weg.length?i<p.i:1)&&(o.x-p.x)*ux+(o.y-p.y)*uy>0&&Math.hypot(o.x-p.x,o.y-p.y)<.5)){p.warte+=dt;return'arbeitet'}if(Math.cos(p.w-r)<.3)return'geht'}
 if(d<=s){p.x=x;p.y=y;p.weg.shift();p.warte=Math.max(0,p.warte-.4);if(!p.weg.length){p.kiste=false;p.bis=p.ziel.los?zufall(3,7):h.a.includes(p.ziel)?zufall(2.5,5):p.ziel==p.heim?p.ziel.sitzt?zufall(16,40):zufall(10,24):zufall(6,12)}}else{p.x+=dx/d*s;p.y+=dy/d*s}return'geht'}
function leuteSetzen(h,p,art){stellung(p.m,art,p.t,p.kiste);const g=p.m.g,nah=h.r.id&&modus=='gehen'&&Math.hypot(p.x+h.ex-mann.x,p.y+h.ey-mann.y)<.75;g.position.set(p.x,0,p.y);g.rotation.y=p.w;g.scale.setScalar(nah?.0001:1);g.updateMatrixWorld(true);for(const[m,i,k]of p.teile){m.setMatrixAt(i,k.matrixWorld);m.instanceMatrix.needsUpdate=true}}
function stelleLeute(){const da=new Set();for(const e of PLAN){const id=e.r.id,ich=id==aktiv,t=ich?teile:e.teile,n=zahlLeute(t,ich?klima:e.r.klima);da.add(id);let h=leute.get(id);
  const innen=PLAN.filter(o=>enthaelt(e.r,o.r)).map(o=>({x:o.x-e.x+o.r.l/2,y:o.y-e.y+o.r.b/2,b:o.r.l,t:o.r.b,dreh:0})),k=JSON.stringify([n,e.r.l,e.r.b,e.r.tueren,innen,t.map(t=>[t.typ,t.k,t.g,t.pc,t.stuhl,t.holz,t.aus,t.x,t.y,t.b,t.t,t.dreh])]);
  if(h?.k!=k){const alt=h?.alle||[];if(h)leuteWeg(h);const hind=[...t,...innen];h={k,r:e.r,t:hind,g:new THREE.Group(),...leuteOrte(e.r,hind,n)};leute.set(id,h);
   h.alle=h.orte.map((o,i)=>{const v=alt[i],p={i,heim:o,ziel:o,x:o.x,y:o.y,w:o.w,t:i*1.7,bis:zufall(2,14),weg:[],warte:0,kiste:false,dran:i};if(v&&!(v.heim.id==o.id&&v.ziel==v.heim&&!v.weg.length&&v.heim.sitzt)&&!inTeil(hind,v.x,v.y,.2)&&v.x>.2&&v.y>.2&&v.x<e.r.l-.2&&v.y<e.r.b-.2){const w=leuteWegSuche(e.r,hind,v,o.vor||o);if(w)Object.assign(p,{x:v.x,y:v.y,w:v.w,weg:[...w,[o.x,o.y]]})}p.m=arbeiter(i);p.teile=[];return p});
   const z=new Map();for(const p of h.alle)p.m.g.traverse(q=>{if(!q.isMesh)return;const i=q.geometry.uuid+q.material.uuid;let l=z.get(i);if(!l)z.set(i,l=[]);l.push([p,q])});for(const l of z.values()){const m=new THREE.InstancedMesh(l[0][1].geometry,l[0][1].material,l.length);m.frustumCulled=false;m.receiveShadow=true;l.forEach(([p,q],i)=>p.teile.push([m,i,q]));h.g.add(m)}
   nachbarn.add(h.g)}h.r=e.r;h.ex=e.x;h.ey=e.y;h.g.position.set(e.x,0,e.y);for(const p of h.alle)leuteSetzen(h,p,p.weg.length?'geht':p.ziel.sitzt?'sitzt':'arbeitet')}
 for(const[id,h]of leute)if(!da.has(id)){leuteWeg(h);leute.delete(id)}}
function leuteWeg(h){nachbarn.remove(h.g);freigeben(h.g)}
const leuteAn=()=>!ruhig.matches&&!document.hidden&&!greift&&$('db').hidden&&$('rd').hidden&&$('hl').hidden&&$('plan').hidden&&PLAN.some(e=>leute.get(e.r.id)?.alle.length);
// Bewegt alle, die nah genug sind, um sie zu sehen
function leuteTakt(dt){const suche={n:2};let da=false;for(const e of PLAN){const h=leute.get(e.r.id);if(!h)continue;h.ex=e.x;h.ey=e.y;for(const p of h.alle){if(Math.hypot(p.x+e.x-cam.position.x,p.y+e.y-cam.position.z,cam.position.y)>90)continue;da=true;leuteSetzen(h,p,leutePerson(h,p,dt,suche))}}return da}
function abriss(h){haus.remove(h.g);freigeben(h.g);h.g.traverse(k=>{if(k.isMesh&&k.material.map){k.material.map.dispose();k.material.dispose()}if(k.isMesh&&k.geometry.type=='PlaneGeometry')k.geometry.dispose()})}
const grup=new THREE.Group();sz.add(grup);const karte=new Map();
const rahmen=new THREE.LineSegments(new THREE.EdgesGeometry(WUERFEL),new THREE.LineBasicMaterial({color:0x0a6cff,depthTest:false,transparent:true}));rahmen.renderOrder=8;
const platte=new THREE.Mesh(WUERFEL,new THREE.MeshBasicMaterial({color:0x0a6cff,transparent:true,opacity:.28,depthWrite:false}));const wg=new THREE.Group();wg.add(rahmen,platte);wg.visible=false;sz.add(wg);
const RM=c=>new THREE.MeshBasicMaterial({color:c,depthTest:false,transparent:true,side:THREE.DoubleSide});
const ring=new THREE.Group(),reif=new THREE.Mesh(new THREE.RingGeometry(.955,1.045,96),RM(0x0a6cff)),griff=new THREE.Group();reif.renderOrder=12;ring.add(reif,griff);ring.rotation.order='YXZ';ring.rotation.x=-Math.PI/2;
{const s=new THREE.Mesh(new THREE.CircleGeometry(.25,40),RM(0x0a6cff));s.renderOrder=13;griff.add(s);const f=new THREE.Shape();[[-.19,0],[-.08,.1],[-.08,.04],[.08,.04],[.08,.1],[.19,0],[.08,-.1],[.08,-.04],[-.08,-.04],[-.08,-.1]].forEach((p,i)=>i?f.lineTo(...p):f.moveTo(...p));const p=new THREE.Mesh(new THREE.ShapeGeometry(f),RM(0xffffff));p.renderOrder=14;griff.add(p)}
ring.visible=false;const winkel=new THREE.Group();const radius=e=>Math.hypot(e.b,e.t)/2+.3;
const linien=new THREE.Group(),rote=new THREE.Group(),ROT=new THREE.MeshBasicMaterial({color:0xe0002d,transparent:true,opacity:.45,depthWrite:false}),ROTL=new THREE.LineBasicMaterial({color:0xe0002d,depthTest:false,transparent:true}),KANTEN=new THREE.EdgesGeometry(WUERFEL);sz.add(rote);sz.add(linien,ring,winkel);
const ich=new THREE.Group();{const k=new THREE.Mesh(new THREE.ConeGeometry(.2,.55,4),new THREE.MeshBasicMaterial({color:0xd4002a,depthTest:false}));k.rotation.z=-Math.PI/2;k.renderOrder=9;ich.add(k)}sz.add(ich);
function schild(text,rot){const c=document.createElement('canvas'),g=c.getContext('2d'),f='700 40px Archivo,Arial';g.font=f;const w=Math.ceil(g.measureText(text).width)+32;c.width=w;c.height=60;g.fillStyle=rot?'#0a4fc0':'#111';g.fillRect(0,0,w,60);g.font=f;g.fillStyle='#fff';g.fillText(text,16,44);
 const t=new THREE.CanvasTexture(c);t.minFilter=THREE.LinearFilter;const s=new THREE.Sprite(new THREE.SpriteMaterial({map:t,depthTest:false,sizeAttenuation:false}));s.userData={w:w/60,schild:1};s.renderOrder=rot?11:10;return s}
const weg=o=>{freigeben(o);o.traverse(k=>{if(k.isSprite){k.material.map.dispose();k.material.dispose()}});o.parent?.remove(o)};
const art=e=>JSON.stringify([e.typ,e.k,e.n,e.b,e.t,e.h,e.g,e.pc,e.stuhl,e.holz,e.sp]);
function stelle(e){const g=karte.get(e.id);g.position.set(e.x,0,e.y);g.rotation.y=e.dreh*RAD}
function zeichne(){const da=new Set();for(const e of sichtbar()){da.add(e.id);let g=karte.get(e.id);if(!g||g.userData.art!=art(e)){if(g)weg(g);g=new THREE.Group();g.userData={id:e.id,art:art(e)};{const q=new THREE.Group();q.add(modell(e));g.add(buendeln(q))}const s=schild(e.n);s.position.y=hoehe(e)+.16;g.add(s);g.userData.schild=s;grup.add(g);karte.set(e.id,g)}stelle(e)}
 for(const[id,g]of karte)if(!da.has(id)){weg(g);karte.delete(id)}
 stelleLeute();$('zurueck').disabled=!zur.length;$('vor').disabled=!vorw.length;markiere();groesse();kuehlKnopf();rend.shadowMap.needsUpdate=true;neu()}
// Teile, die ineinander liegen: rot im Raum und als Hinweis, bis sie wieder frei stehen
function konflikte(){const p=paare();rote.clear();const doppelt=raeume.flatMap((a,i)=>raeume.slice(i+1).filter(b=>ueberlappt(a,b)).map(b=>[a,b]));for(const e of new Set(p.flat())){if(!e.id||e.id==wahl)continue;const g=new THREE.Group(),h=hoehe(e);g.position.set(e.x,0,e.y);g.rotation.y=e.dreh*RAD;const f=new THREE.Mesh(WUERFEL,ROT),l=new THREE.LineSegments(KANTEN,ROTL);f.scale.set(e.b+.06,.012,e.t+.06);f.position.y=.012;l.scale.set(e.b+.02,h+.02,e.t+.02);l.position.y=h/2;l.renderOrder=8;g.add(f,l);rote.add(g)}
 const k=$('konflikt');k.hidden=!p.length&&!doppelt.length;if(doppelt.length){const[a,b]=doppelt[0];k.textContent=`Achtung: ${a.n} und ${b.n} überschneiden sich. Zieh einen Raum zur Seite.`;k.onclick=ordne;return}if(!p.length)return;const[a,b]=p[0];k.textContent=`Achtung: ${a.n} und ${b.n} liegen ineinander`+(p.length>1?`. Dazu ${p.length-1} weitere${p.length>2?' Stellen':' Stelle'}`:'');k.onclick=()=>waehle(b.id&&wahl==a.id?b.id:a.id)}
function markiere(){konflikte();const e=teile.find(t=>t.id==wahl&&!t.aus);wg.visible=!!e;ring.visible=!!e&&modus=='oben';for(const k of[...linien.children,...winkel.children])weg(k);if(!e)return neu();
 const schlecht=probleme(e).length,f=schlecht?0xe0002d:0x0a6cff;rahmen.material.color.set(f);platte.material.color.set(f);const h=hoehe(e);wg.position.set(e.x,0,e.y);wg.rotation.y=e.dreh*RAD;rahmen.scale.set(e.b+.02,h+.02,e.t+.02);rahmen.position.y=h/2;platte.scale.set(e.b+.06,.012,e.t+.06);platte.position.y=.012;
 if(ring.visible){const R=radius(e),o=h+.03;ring.position.set(e.x,o,e.y);ring.rotation.y=e.dreh*RAD;reif.scale.set(R,R,1);griff.position.set(0,-R,0);if(greift?.ring){const s=schild(e.dreh+'°',1),w=e.dreh*RAD;s.position.set(e.x+Math.sin(w)*(R+.55),o,e.y+Math.cos(w)*(R+.55));winkel.add(s);groesse();return neu()}}
 const[q,a]=abstaende(e),mx=(q.x0+q.x1)/2,my=(q.y0+q.y1)/2;for(const[d,x,y,w,t]of[[a.l,q.x0-a.l/2,my,a.l,0],[a.r,q.x1+a.r/2,my,a.r,0],[a.o,mx,q.y0-a.o/2,0,a.o],[a.u,mx,q.y1+a.u/2,0,a.u]]){if(d<.03)continue;const k=new THREE.Mesh(WUERFEL,new THREE.MeshBasicMaterial({color:0x0a4fc0,depthTest:false,transparent:true}));k.renderOrder=7;k.scale.set(w||.025,.01,t||.025);k.position.set(x,.03,y);const s=schild(meter(d),1);let sx=x,sy=y;if(ring.visible){const R=radius(e),gx=e.x+Math.sin(e.dreh*RAD)*R,gy=e.y+Math.cos(e.dreh*RAD)*R;if(Math.hypot(sx-gx,sy-gy)<.75){const u=[gx-e.x,gy-e.y].map(v=>v/R);sx=gx+u[0]*.75;sy=gy+u[1]*.75}}s.position.set(sx,.06,sy);linien.add(k,s)}
 groesse();neu()}

// ---------- Kamera ----------
const mann={x:1,y:1,a:0,n:-.13,h:1.65},flug={a:0,e:1.25,x:L/2,y:B/2,z:1};let modus='gehen';
// Man startet innen vor der ersten offenen Tür mit Blick in den Raum
function anTuer(){mann.n=-.13;if(RAUM.id=='start'&&L==11.9&&B==3.8)return Object.assign(mann,{x:4.45,y:1.45,a:.16});const t=RAUM.tueren.find(t=>!t.zu)||RAUM.tueren[0],q=t&&tuerLage(RAUM,t);let x=L/2,y=B/2;if(q){const m=t.wand=='o'||t.wand=='u'?B:L,s=Math.min(1.3,m/2);x=klemm(q.a[0]+q.u[0]*t.breite/2+q.n[0]*s,.4,L-.4);y=klemm(q.a[1]+q.u[1]*t.breite/2+q.n[1]*s,.4,B-.4)}
 if(besetzt(x,y)){let b=1e9,z=[x,y];const i0=Math.max(.3,x-15),i9=Math.min(L-.2,x+15),k0=Math.max(.3,y-15),k9=Math.min(B-.2,y+15);for(let i=i0;i<i9;i+=.15)for(let k=k0;k<k9;k+=.15){const d=Math.hypot(i-x,k-y);if(d<b&&!besetzt(i,k)){b=d;z=[i,k]}}[x,y]=z}
 mann.x=x;mann.y=y;const dx=L/2-x,dy=B/2-y;mann.a=Math.hypot(dx,dy)>.3?Math.atan2(dy,dx):L>=B?0:Math.PI/2}
if(eng())flug.a=Math.PI/2;
// Ausschnitt von oben: der offene Raum oder alles zusammen
const nahAuf=(l,b)=>{const m=flug.z;flug.z=1;const g=abstand();flug.z=m;return g/weite(l,b)};
const mitte=()=>Object.assign(flug,{x:L/2,y:B/2,z:nahAuf(L,B)}),ganz=()=>Object.assign(flug,{x:(FELD.x0+FELD.x1)/2,y:(FELD.y0+FELD.y1)/2,z:1}),zMax=()=>Math.max(5*nahAuf(L,B),weite(FELD.x1-FELD.x0,FELD.y1-FELD.y0)/7);
function weite(l,b){const as=cam.aspect,t=Math.tan(cam.fov/2*RAD),q=Math.abs(Math.cos(flug.a)),lx=l*q+b*(1-q)+.6,lz=b*q+l*(1-q)+1.2;return Math.max(lx/2/t/as,lz/2/t)*1.2}
const abstand=()=>weite(FELD.x1-FELD.x0,FELD.y1-FELD.y0)/flug.z;
function kamera(){{const D=Math.hypot(FELD.x1-FELD.x0,FELD.y1-FELD.y0),a=abstand(),n=modus=='gehen'?.1:Math.max(.5,a*.04),f=modus=='gehen'?Math.max(600,D+100):a*3+D*2+300;if(cam.near!=n||cam.far!=f){cam.near=n;cam.far=f;cam.updateProjectionMatrix()}}
 if(modus=='gehen'){cam.position.set(mann.x,mann.h,mann.y);const c=Math.cos(mann.n);cam.lookAt(mann.x+Math.cos(mann.a)*c,mann.h+Math.sin(mann.n),mann.y+Math.sin(mann.a)*c)}
 else{const d=abstand(),c=Math.cos(flug.e);cam.position.set(flug.x+d*Math.sin(flug.a)*c,d*Math.sin(flug.e),flug.y+d*Math.cos(flug.a)*c);cam.lookAt(flug.x,0,flug.y);ich.position.set(mann.x,1.2,mann.y);ich.rotation.y=-mann.a}}
const ruhig=matchMedia('(prefers-reduced-motion:reduce)');let fahrt=null,vonGehen=false;
function fahre(){fahrt=ruhig.matches?null:{p:cam.position.clone(),q:cam.quaternion.clone(),t:0}}
function zeigeVonOben(e){flug.e=1.5707;flug.a=box.clientWidth<box.clientHeight?Math.PI/2:0;flug.x=klemm(e.x,1,L-1);flug.y=klemm(e.y,.8,B-.8);flug.z=1;const d=hoehe(e)+(radius(e)+1.5)/Math.tan(cam.fov/2*RAD)/Math.min(1,cam.aspect);flug.z=klemm(abstand()/d,nahAuf(L,B),Math.max(5,zMax()))}
let ueber=null; // Übersicht, zu der „Fertig“ zurückführt
function zurueckGehen(){if(ueber&&modus=='oben'){fahre();Object.assign(flug,ueber);ueber=null;return neu()}ueber=null;if(!vonGehen||modus!='oben')return;vonGehen=false;setModus('gehen')}
function groesse(){const H=box.clientHeight,p=2*Math.tan(cam.fov/2*RAD)*(eng()?21:25)/H;sz.traverse(o=>{if(o.userData.schild===1)o.scale.set(o.userData.w*p,p,1)})}
function passen(){const w=box.clientWidth,h=box.clientHeight;if(!w||!h)return;rend.setSize(w,h);cam.aspect=w/h;cam.fov=modus=='gehen'?(w<h?76:60):42;cam.updateProjectionMatrix();groesse();neu()}
function setModus(m){if(m!=modus)fahre();modus=m;$('gehen').setAttribute('aria-pressed',m=='gehen');$('oben').setAttribute('aria-pressed',m=='oben');$('pad').hidden=m!='gehen';$('tat').className=m=='gehen'?'':'breit';if(m=='gehen'&&ansicht=='ordnen'){ansicht=null;blatt()}sicht();ziel=null;tasten.clear();passen();markiere()}
let bildNr=0,alt=0;const neu=()=>{if(!bildNr)bildNr=requestAnimationFrame(bild)};

// Drehpunkt: kleine Kugel mit Ring auf dem Boden, zeigt sich kurz beim Setzen und beim Drehen und verschwindet dann
const marker={t:9,g:new THREE.Group()};{const k=new THREE.Mesh(new THREE.SphereGeometry(1,24,16),new THREE.MeshPhongMaterial({color:0xc48f00,emissive:0x2a1c00,shininess:60,transparent:true,depthTest:false})),q=new THREE.Mesh(new THREE.RingGeometry(1.9,2.25,40),new THREE.MeshBasicMaterial({color:0x2f9e58,transparent:true,depthTest:false,side:THREE.DoubleSide}));k.position.y=1;q.rotation.x=-Math.PI/2;q.position.y=.02;q.renderOrder=90;k.renderOrder=91;marker.g.add(q,k);marker.g.visible=false;sz.add(marker.g)}
const zeigeDrehpunkt=()=>{if(marker.t>=1.5)marker.t=0;else marker.t=Math.min(marker.t,.2);neu()};
function drehpunkt(dt){if(modus!='oben')marker.t=9;marker.t+=dt;const t=marker.t,o=t<.15?t/.15:t<1.5?1:Math.max(0,1-(t-1.5)/.7);marker.g.visible=o>0;if(!o)return false;const p=2*abstand()*Math.tan(cam.fov/2*RAD)/box.clientHeight*(eng()?6:5.5);marker.g.position.set(flug.x,0,flug.y);marker.g.scale.setScalar(p);marker.g.children[0].material.opacity=o*.7;marker.g.children[1].material.opacity=o*.95;return true}
function setzeDrehpunkt(x,y){kamera();fahre();flug.x=klemm(x,FELD.x0,FELD.x1);flug.y=klemm(y,FELD.y0,FELD.y1);marker.t=0;neu()}

// ---------- Gehen ----------
// In großen Hallen wird man schneller, wenn man die Taste hält
const schnell=()=>Math.max(L,B)<25?1:1+Math.min(Math.max(L,B)/25,9)*Math.min(1,Math.max(0,haelt-1.5)/3);
const tasten=new Set();let ziel=null,haelt=0;
// Wände aller Räume halten auf, offene Türen und Tore lassen durch, draußen ist bis 3 m um alles herum Platz
const imTor=(x,y,r)=>PLAN.some(e=>e.r.tueren.some(t=>{if(t.zu)return false;const q=tuerLage(e.r,t),dx=x-e.x-q.a[0],dy=y-e.y-q.a[1],s=dx*q.u[0]+dy*q.u[1],n=dx*q.n[0]+dy*q.n[1];return s>.12&&s<t.breite-.12&&n>-r-.2&&n<r+.15}));
const inRaum=(e,x,y,r=0)=>x>=e.x+r&&y>=e.y+r&&x<=e.x+e.r.l-r&&y<=e.y+e.r.b-r;
const besetzt=(x,y,r=.2)=>{if(x<FELD.x0-3||y<FELD.y0-3||x>FELD.x1+3||y>FELD.y1+3)return true;if(PLAN.some(e=>inRaum(e,x,y,-r-.05)&&!inRaum(e,x,y,r))&&!imTor(x,y,r))return true;
 return PLAN.some(e=>inRaum(e,x,y,-r)&&(e.r.id==aktiv?teile:e.teile).some(t=>!t.aus&&drin(t,x-e.x,y-e.y,r)))};
// In welchem Raum steht man? Der kleinste zählt, damit ein Raum in der Halle vorgeht
const raumBei=(x,y)=>PLAN.filter(e=>inRaum(e,x,y)).sort((a,b)=>a.r.l*a.r.b-b.r.l*b.r.b)[0];
function raumWechsel(){if(PLAN.length<2)return;const e=raumBei(mann.x,mann.y);if(e&&e.r.id!=aktiv)oeffneRaum(e.r.id,false,e)}
// Weite Schritte (Finger, Mausrad) in kleine teilen, sonst springt man durch Wände
function geh(dx,dy){const n=Math.ceil(Math.hypot(dx,dy)/.08)||1;let ok=false;for(let i=0;i<n;i++){if(!schrittchen(dx/n,dy/n))break;ok=true}return ok}
function schrittchen(dx,dy){const n=[mann.x+dx,mann.y+dy];const jetzt=besetzt(mann.x,mann.y);if(jetzt){mann.x=klemm(n[0],FELD.x0-2.9,FELD.x1+2.9);mann.y=klemm(n[1],FELD.y0-2.9,FELD.y1+2.9);const w=mann.x-dx,v=mann.y-dy;if(raumBei(w,v)!=raumBei(mann.x,mann.y)&&!imTor(mann.x,mann.y,.2)){mann.x=w;mann.y=v;return false}return true}
 if(!besetzt(...n)){[mann.x,mann.y]=n;return true}if(Math.abs(dx)>1e-4&&!besetzt(n[0],mann.y)){mann.x=n[0];return true}if(Math.abs(dy)>1e-4&&!besetzt(mann.x,n[1])){mann.y=n[1];return true}return false}
function wegSuchen(zx,zy){const X0=Math.max(FELD.x0,mann.x-60)-3,Y0=Math.max(FELD.y0,mann.y-60)-3,X9=Math.min(FELD.x1,mann.x+60)+3,Y9=Math.min(FELD.y1,mann.y+60)+3,S=Math.max(.1,Math.sqrt((X9-X0)*(Y9-Y0)/150000)),NX=Math.round((X9-X0)/S)+1,NY=Math.round((Y9-Y0)/S)+1,ix=v=>Math.round((v-X0)/S),iy=v=>Math.round((v-Y0)/S),frei=new Int8Array(NX*NY).fill(-1);
 const ok=(i,k)=>{if(i<0||k<0||i>=NX||k>=NY)return 0;const c=k*NX+i;if(frei[c]<0)frei[c]=besetzt(X0+i*S,Y0+k*S,.2)?0:1;return frei[c]};
 let s0=null,bd=9;for(let i=-4;i<=4;i++)for(let k=-4;k<=4;k++){const a=ix(mann.x)+i,b=iy(mann.y)+k,d=i*i+k*k;if(ok(a,b)&&(!s0||d<bd)){bd=d;s0=[a,b]}}if(!s0)return null;
 const vor=new Int32Array(NX*NY).fill(-1),q=[s0[1]*NX+s0[0]];vor[q[0]]=q[0];let best=q[0],b0=1e9;
 for(let p=0;p<q.length;p++){const c=q[p],i=c%NX,k=(c-i)/NX,d=Math.hypot(X0+i*S-zx,Y0+k*S-zy);if(d<b0-1e-9){b0=d;best=c}for(const[a,b]of[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]])if(ok(i+a,k+b)&&(!a||!b||ok(i+a,k)&&ok(i,k+b))){const m=(k+b)*NX+i+a;if(vor[m]<0){vor[m]=c;q.push(m)}}}
 const w=[];for(let c=best;;c=vor[c]){const i=c%NX;w.unshift([X0+i*S,Y0+(c-i)/NX*S]);if(vor[c]==c)break}
 const sicht=(a,b)=>{const n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.05);for(let i=1;i<=n;i++)if(besetzt(a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n,.2))return false;return true};
 const r=[];let von=[mann.x,mann.y];for(let i=0;i<w.length;){let j=w.length-1;while(j>i&&!sicht(von,w[j]))j--;r.push(w[j]);von=w[j];i=j+1}return r}
function bild(t){bildNr=0;const dt=Math.min(.05,(t-alt)/1000||.016);alt=t;let lauf=false;
 if(modus=='gehen'){let v=0,q=0,d=0;if(tasten.has('v'))v++;if(tasten.has('z'))v--;if(tasten.has('r'))q++;if(tasten.has('l'))q--;if(tasten.has('dr'))d++;if(tasten.has('dl'))d--;
  if(v||q||d){ziel=null;lauf=true;mann.a+=d*1.7*dt;haelt+=dt;const s=1.5*schnell()*dt/(v&&q?1.414:1),c=Math.cos(mann.a),n=Math.sin(mann.a);if(v||q)geh((c*v-n*q)*s,(n*v+c*q)*s)}
  else if(ziel){lauf=true;haelt=0;const[p]=ziel.weg,dx=p[0]-mann.x,dy=p[1]-mann.y,w=Math.hypot(dx,dy),s=Math.max(1.8,Math.min(12,ziel.weg.reduce((s,p,i,a)=>s+Math.hypot(p[0]-(i?a[i-1][0]:mann.x),p[1]-(i?a[i-1][1]:mann.y)),0)/3))*dt;if(ziel.dreht&&w>.15){let u=Math.atan2(dy,dx)-mann.a;u=Math.atan2(Math.sin(u),Math.cos(u));mann.a+=klemm(u,-2.6*dt,2.6*dt)}
   if(w<=s){mann.x=p[0];mann.y=p[1];ziel.weg.shift();if(!ziel.weg.length)ziel=null}else if(!geh(dx/w*s,dy/w*s))ziel=null}else haelt=0;
  raumWechsel();
  for(const g of karte.values()){const w=Math.hypot(g.position.x-mann.x,g.position.z-mann.y);g.userData.schild.visible=namen&&w<4.2&&w>.9}}
 else{const klein=box.clientHeight/(2*abstand()*Math.tan(cam.fov/2*RAD))<(eng()?22:34);for(const[id,g]of karte)g.userData.schild.visible=namen&&id!=wahl&&!klein;for(const s of raumNamen.children)s.visible=ansicht=='ordnen'||klein||s.userData.raum!=aktiv&&!s.userData.drum}
 for(const[t,x,y]of alleTore()){const a=t.zu?0:modus!='gehen'||Math.hypot(x-mann.x,y-mann.y)<5.5?1:0;if(t.auf!=a){t.auf=ruhig.matches?a:t.auf<a?Math.min(a,t.auf+dt/1.3):Math.max(a,t.auf-dt/1.6);t.stelle();lauf=true}}
 const arbeit=leuteAn()&&leuteTakt(dt);kamera();if(drehpunkt(dt))lauf=true;schatten();if(fahrt){fahrt.t=Math.min(1,fahrt.t+dt/.65);const k=fahrt.t,s=k*k*(3-2*k);cam.position.copy(fahrt.p.clone().lerp(cam.position,s));cam.quaternion.copy(fahrt.q.clone().slerp(cam.quaternion,s));if(k>=1)fahrt=null}
 rend.render(sz,cam);if(lauf||tasten.size||fahrt)neu();else if(arbeit){clearTimeout(taktUhr);taktUhr=setTimeout(neu,25)}else alt=0}
let taktUhr=0;setInterval(()=>{if(!bildNr&&leuteAn()&&performance.now()-alt>400)neu()},500);
let namen=true;

// ---------- Tippen, Ziehen, Umsehen ----------
const strahl=new THREE.Raycaster(),finger=new Map();let greift=null,start=null,zwei=null,startHinweis=false;
const richte=(x,y)=>strahl.setFromCamera(new THREE.Vector2(x/box.clientWidth*2-1,1-y/box.clientHeight*2),cam);
function trifft(x,y){richte(x,y);const o=[];grup.traverse(k=>{if(k.isMesh)o.push(k)});const h=strahl.intersectObjects(o)[0];if(!h)return null;let g=h.object;while(!g.userData.id)g=g.parent;return{id:g.userData.id,p:h.point,d:h.distance}}
const aufEbene=(x,y,h)=>{richte(x,y);const p=new THREE.Vector3();return strahl.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),-h),p)&&p.distanceTo(cam.position)<(modus=='oben'?cam.far:45)?p:null};
const px=v=>{v.project(cam);return[(v.x+1)/2*box.clientWidth,(1-v.y)/2*box.clientHeight]};
function amRing(x,y){const e=teil();if(!e||!ring.visible)return null;const R=radius(e),o=hoehe(e)+.03,w=e.dreh*RAD,g=px(new THREE.Vector3(e.x+Math.sin(w)*R,o,e.y+Math.cos(w)*R));const p=aufEbene(x,y,o);if(!p)return null;const d=Math.hypot(p.x-e.x,p.z-e.y);
 let nah=Math.hypot(g[0]-x,g[1]-y)<32;if(!nah&&Math.abs(d-R)<.4&&d>0){const q=px(new THREE.Vector3(e.x+(p.x-e.x)/d*R,o,e.y+(p.z-e.y)/d*R));nah=Math.hypot(q[0]-x,q[1]-y)<14}
 return nah?{e,ring:1,o,x:e.x,y:e.y,dreh:e.dreh,w:Math.atan2(p.x-e.x,p.z-e.y)}:null}
box.addEventListener('contextmenu',e=>e.preventDefault());
box.addEventListener('pointerdown',e=>{box.focus({preventScroll:true});try{box.setPointerCapture(e.pointerId)}catch{}finger.set(e.pointerId,[e.clientX,e.clientY]);
 if(finger.size==2){if(greift)loslassen();fahrt=null;start=null;zwei=paar();return}if(finger.size>2)return;
 start={x:e.clientX,y:e.clientY,zeit:performance.now(),weit:false,rechts:e.button==2};if(fahrt)fahrt=null;if(ansicht=='ordnen'){const p=aufEbene(e.clientX,e.clientY,0),r=p&&raumBei(p.x,p.z);if(r){const wx=p.x+RAUM.x,wy=p.z+RAUM.y;if(r.r.id!=aktiv)oeffneRaum(r.r.id,false,r);greift={raum:1,wx,wy,x:RAUM.x,y:RAUM.y,mit:raeume.filter(o=>enthaelt(RAUM,o)).map(o=>[o.id,o.x-RAUM.x,o.y-RAUM.y])}}return}const am=e.button!=2&&amRing(e.clientX,e.clientY);if(am){greift=am;start.treffer={id:wahl};markiere();return}const h=trifft(e.clientX,e.clientY);start.treffer=h;
 if(h&&h.id==wahl&&!start.rechts){const t=teile.find(k=>k.id==wahl);const ebene=modus=='oben'||h.p.y<mann.h-.45;const p=ebene&&aufEbene(e.clientX,e.clientY,h.p.y);greift={e:t,x:t.x,y:t.y,h:h.p.y,p,d:h.d,sx:e.clientX,sy:e.clientY}}});
const paar=()=>{const[a,b]=[...finger.values()];return{d:Math.hypot(a[0]-b[0],a[1]-b[1]),x:(a[0]+b[0])/2,y:(a[1]+b[1])/2}};
function schiebeBild(dx,dy){const k=2*abstand()*Math.tan(cam.fov/2*RAD)/box.clientHeight,c=Math.cos(flug.a),s=Math.sin(flug.a);flug.x=klemm(flug.x-(dx*c+dy*s)*k,FELD.x0,FELD.x1);flug.y=klemm(flug.y+(dx*s-dy*c)*k,FELD.y0,FELD.y1)}
box.addEventListener('pointermove',e=>{const f=finger.get(e.pointerId);if(!f){if(e.pointerType=='mouse')box.style.cursor=wahl&&amRing(e.clientX,e.clientY)?'grab':'';return}const dx=e.clientX-f[0],dy=e.clientY-f[1];finger.set(e.pointerId,[e.clientX,e.clientY]);
 if(finger.size==2&&zwei){const p=paar();if(modus=='oben'){flug.z=klemm(flug.z*p.d/zwei.d,.6,zMax());schiebeBild(p.x-zwei.x,p.y-zwei.y)}else{const s=(p.d-zwei.d)*.008;geh(Math.cos(mann.a)*s,Math.sin(mann.a)*s)}zwei=p;return neu()}
 if(!start)return;if(!start.weit&&Math.hypot(e.clientX-start.x,e.clientY-start.y)<7)return;start.weit=true;
 if(greift?.raum)return zieheRaum(e);if(ansicht=='ordnen'){schiebeBild(dx,dy);return neu()}
 if(greift?.ring){const g=greift,p=aufEbene(e.clientX,e.clientY,g.o);if(!p)return;let w=Math.round(g.dreh+(Math.atan2(p.x-g.x,p.z-g.y)-g.w)/RAD);const f=Math.round(w/45)*45;if(Math.abs(w-f)<=3)w=f;g.e.dreh=((w%360)+360)%360;g.e.x=g.x;g.e.y=g.y;halten(g.e);stelle(g.e);markiere();warnung();rend.shadowMap.needsUpdate=true;return neu()}
 if(greift){const g=greift;let nx,ny;if(g.p){const p=aufEbene(e.clientX,e.clientY,g.h);if(!p)return;nx=g.x+p.x-g.p.x;ny=g.y+p.z-g.p.z}else{const k=2*g.d*Math.tan(cam.fov/2*RAD)/box.clientHeight,u=(e.clientX-g.sx)*k,v=-(e.clientY-g.sy)*k*2,c=Math.cos(mann.a),s=Math.sin(mann.a);nx=g.x+c*v-s*u;ny=g.y+s*v+c*u}
  g.e.x=klemm(nx,-2,L+2);g.e.y=klemm(ny,-2,B+2);halten(g.e);einrasten(g.e);g.e.x=rund(g.e.x*10)/10;g.e.y=rund(g.e.y*10)/10;halten(g.e);stelle(g.e);markiere();warnung();rend.shadowMap.needsUpdate=true;return neu()}
 if(modus=='gehen'){const k=cam.fov*RAD/box.clientHeight;mann.a-=dx*k*1.15;mann.n=klemm(mann.n+dy*k,-1.35,1.2);if(ziel)ziel.dreht=false}
 else if(start.rechts||e.shiftKey)schiebeBild(dx,dy);else{flug.a-=dx*.006;flug.e=klemm(flug.e+dy*.005,.2,1.5707);zeigeDrehpunkt()}neu()});
// Raum auf dem Plan ziehen: rastet alle 0,5 m ein und an den Wänden der anderen Räume. Was in einer Halle steht, geht mit
function zieheRaum(e){const g=greift,p=aufEbene(e.clientX,e.clientY,0);if(!p)return;const fest=new Set([aktiv,...g.mit.map(m=>m[0])]),[x,y]=rasten(g.x+p.x+RAUM.x-g.wx,g.y+p.z+RAUM.y-g.wy,raeume.filter(r=>!fest.has(r.id)));if(x==RAUM.x&&y==RAUM.y)return;flug.x+=RAUM.x-x;flug.y+=RAUM.y-y;RAUM.x=x;RAUM.y=y;for(const[id,dx,dy]of g.mit){const r=raeume.find(r=>r.id==id);r.x=rund(x+dx);r.y=rund(y+dy)}planen();stelleRaeume();kamera();cam.updateMatrixWorld();neu()}
function rasten(x,y,andere){const f=(v,len,q,qlen,a,A,c,C)=>{let best=.4,w=Math.round(v*2)/2;for(const o of andere){if(q>o[c]+o[C]+1||q+qlen<o[c]-1)continue;for(const k of[o[a]+o[A]+WD,o[a]-WD-len,o[a],o[a]+o[A]-len])if(Math.abs(k-v)<best){best=Math.abs(k-v);w=k}}return rund(klemm(w,-WEIT,WEIT))};return[f(x,L,y,B,'x','l','y','b'),f(y,B,x,L,'y','b','x','l')]}
function loslassen(){if(!greift)return;if(greift.raum){greift=null;baueRaum();rasterBauen();fest();nachholen();blatt();return markiere()}const e=greift.e;greift=null;fest();nachholen();blatt();markiere();
 if(modus=='oben'){const[x,y]=px(new THREE.Vector3(e.x,.5,e.y)),w=box.clientWidth,h=box.clientHeight;if(x<w*.15||x>w*.85||y<h*.18||y>h*.85){fahre();flug.x=klemm(e.x,1,L-1);flug.y=klemm(e.y,.8,B-.8);neu()}}}
function ende(e){if(!finger.delete(e.pointerId))return;zwei=null;const s=start;if(!s)return;start=null;if(greift&&s.weit)return loslassen();if(greift){greift=null;nachholen();markiere()}if(ansicht=='ordnen')return blatt();if(e.type!='pointerup'||s.weit||s.rechts||performance.now()-s.zeit>700)return;
 if(s.treffer){if(s.treffer.id!=wahl)waehle(s.treffer.id);return}if(wahl||ansicht)return schliesse();
 if(modus=='oben'){const p=aufEbene(e.clientX,e.clientY,0),r=p&&raumBei(p.x,p.z);if(!r){if(p&&p.x>FELD.x0&&p.x<FELD.x1&&p.z>FELD.y0&&p.z<FELD.y1)setzeDrehpunkt(p.x,p.z);return}const neuR=r.r.id!=aktiv;if(neuR)oeffneRaum(r.r.id,false,r);const x=p.x-(neuR?r.x:0),y=p.z-(neuR?r.y:0);if(besetzt(x,y))anTuer();else{mann.x=x;mann.y=y}ziel=null;setzeDrehpunkt(x,y);if(neuR||!startHinweis)melde((neuR?r.r.n+' ist jetzt offen. ':'')+(startHinweis?'':'Mit „Durchgehen“ startest du am roten Pfeil.'));startHinweis=true}
 if(modus=='gehen'){const p=aufEbene(e.clientX,e.clientY,0);if(p){const w=wegSuchen(p.x,p.z);if(w&&w.length){ziel={weg:w,dreht:true};neu()}}}}
box.addEventListener('pointerup',ende);box.addEventListener('pointercancel',ende);
box.addEventListener('wheel',e=>{e.preventDefault();if(modus=='oben')flug.z=klemm(flug.z*Math.exp(-e.deltaY*.0012),.6,zMax());else{const s=-klemm(e.deltaY,-120,120)*.003;geh(Math.cos(mann.a)*s,Math.sin(mann.a)*s)}neu()},{passive:false});
for(const b of $('pad').children){const t=b.dataset.t;b.onpointerdown=e=>{e.preventDefault();try{b.setPointerCapture(e.pointerId)}catch{}tasten.add(t);b.classList.add('an');neu()};b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>{tasten.delete(t);b.classList.remove('an')};b.oncontextmenu=e=>e.preventDefault();b.onclick=e=>{if(e.detail)return;tasten.add(t);neu();setTimeout(()=>tasten.delete(t),250)}}
const TASTE={ArrowUp:'v',ArrowDown:'z',ArrowLeft:'dl',ArrowRight:'dr',KeyW:'v',KeyS:'z',KeyA:'l',KeyD:'r',KeyQ:'dl',KeyE:'dr'};
addEventListener('keydown',e=>{if(!$('plan').hidden){if(e.key=='Escape')schliessePlan();return}if(!$('db').hidden||!$('rd').hidden||!$('hl').hidden)return;if(/INPUT|SELECT/.test(e.target.tagName)){if(e.key=='Enter')e.target.blur();return}
 if(e.ctrlKey||e.metaKey){const k=e.key.toLowerCase();if(k=='z'){e.preventDefault();e.shiftKey?$('vor').click():$('zurueck').click()}if(k=='y'){e.preventDefault();$('vor').click()}return}
 const t=TASTE[e.code];if(t&&modus=='gehen'){e.preventDefault();tasten.add(t);neu()}else if(e.key=='Escape')schliesse();else if(e.key=='Delete'&&wahl)entferne(wahl);else if(e.code=='KeyR'&&wahl)drehe(e.shiftKey?-90:90)});
addEventListener('keyup',e=>tasten.delete(TASTE[e.code]));addEventListener('blur',()=>tasten.clear());

// ---------- Bearbeiten ----------
const teil=()=>teile.find(t=>t.id==wahl);let uhrM=0,massOffen=false;
function melde(t){const m=$('meldung');m.textContent=t;m.hidden=false;clearTimeout(uhrM);uhrM=setTimeout(()=>m.hidden=true,4500)}
function waehle(id){wahl=id;ansicht='teil';ziel=null;blatt();unten();if(modus=='gehen'){vonGehen=true;fahre();const h=fahrt;setModus('oben');fahrt=h;zeigeVonOben(teil())}else{if(!vonGehen&&!ueber)ueber={...flug};fahre();zeigeVonOben(teil())}markiere()}
function schliesse(){wahl=null;ansicht=null;markiere();blatt();zurueckGehen()}
function drehe(g){const e=teil();if(!e)return;e.dreh=(e.dreh+g+360)%360;halten(e);fest();blatt()}
function entferne(id){const e=teile.find(t=>t.id==id);teile=teile.filter(t=>t.id!=id);if(wahl==id){wahl=null;if(ansicht=='teil')ansicht=null}fest();blatt();if(!ansicht)zurueckGehen();melde(e.n+' ist entfernt. Oben mit dem Pfeil holst du es zurück.')}
function blende(id){const e=teile.find(t=>t.id==id);if(e.aus)delete e.aus;else e.aus=1;if(e.aus&&wahl==id){wahl=null;if(ansicht=='teil')ansicht=null}fest();blatt();if(!ansicht)zurueckGehen();if(e.aus&&ansicht!='teile')melde(e.n+' ist ausgeblendet. Unter „Teile“ blendest du es wieder ein.')}
function platz(e,zx,zy,weit=20,luft=RAUM.halle&&e.typ=='db'?1:0){const x0=Math.max(0,zx-weit),x9=Math.min(L,zx+weit),y0=Math.max(0,zy-weit),y9=Math.min(B,zy+weit),o=[...sichtbar(),...bloecke()],k=[],S=Math.max(.1,Math.sqrt((x9-x0)*(y9-y0)/5000));for(let x=x0+S;x<x9;x+=S)for(let y=y0+S;y<y9;y+=S)k.push([Math.hypot(x-zx,y-zy),x,y]);k.sort((a,b)=>a[0]-b[0]);
 const probe=d=>{const p={...e,dreh:d};for(const[w,x,y]of k){p.x=x;p.y=y;halten(p);if(Math.hypot(p.x-x,p.y-y)>.25)continue;if(o.some(t=>schneidet(luft?{...p,b:p.b+2*luft,t:p.t+2*luft}:p,t))||imTuerweg(p)||TORWEG.some(q=>drin(p,...q))||modus=='gehen'&&drin(p,mann.x,mann.y,.35))continue;return{x:rund(p.x),y:rund(p.y),dreh:d,w}}};
 const r=[probe(e.dreh),probe((e.dreh+90)%360)].filter(Boolean).sort((a,b)=>a.w-b.w)[0];if(r){delete r.w;Object.assign(e,r);return true}if(weit<Math.max(L,B))return platz(e,zx,zy,Infinity,luft);if(luft)return platz(e,zx,zy,20,0);e.x=zx;e.y=zy;halten(e);return false}
function dazu(v){if(teile.length>=MEHR_TEILE)return melde('Mehr als '+MEHR_TEILE+' Teile passen nicht in einen Raum.');const e=sauber({...v,id:'t'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),x:1,y:1,dreh:v.dreh??0});const n=e.n;let i=2;while(teile.some(t=>t.n==e.n))e.n=n.replace(/ \d+$/,'')+' '+i++;
 const z=v.x!=null?[v.x,v.y]:modus=='gehen'?[klemm(mann.x+Math.cos(mann.a)*2,0,L),klemm(mann.y+Math.sin(mann.a)*2,0,B)]:[flug.x,flug.y];const frei=platz(e,...z);teile.push(e);fest();waehle(e.id);
 if(modus=='gehen'){const dx=e.x-mann.x,dy=e.y-mann.y;mann.a=Math.atan2(dy,dx);mann.n=-klemm(.9/Math.max(.8,Math.hypot(dx,dy)),.1,.6)}const heiz=Kuehlung.abwaerme(e)[0];melde(frei?e.n+' steht im Raum. '+(heiz&&!RAUM.halle?`Es gibt bis ${heiz} W Wärme ab, der Raum braucht jetzt ${Kuehlung.kw(Kuehlung.rechne(teile,klima).leistung*1000)} kW Kühlung.`:'Zieh es an seinen Platz.'):'Für '+e.n+' ist kein freier Platz da. Schieb es selbst hin.');neu()}
function kuehlKnopf(){$('kuehl').textContent=RAUM.halle?'Kühlung':`Kühlung ${Kuehlung.kw(Kuehlung.rechne(teile,klima).leistung*1000)} kW`}
function stelleKlima(k,v){klima=Kuehlung.sauber({...klima,[k]:v});fest();blatt()}
function kuehlBlatt(b){const r=Kuehlung.rechne(teile,klima),K=Kuehlung.kw,da=sichtbar().filter(t=>Kuehlung.abwaerme(t)[0]).sort((x,y)=>Kuehlung.abwaerme(y)[0]-Kuehlung.abwaerme(x)[0]);
 b.append(el('div',{className:'grad',role:'group',ariaLabel:'Raumtemperatur'},...[20,21,22,23].map(g=>el('button',{ariaPressed:String(klima.soll==g),onclick:()=>stelleKlima('soll',g)},g+' °C'))),
  el('p',{className:'gross'},K(r.leistung*1000)+' kW'),el('p',{style:'margin:0'},`Kühlleistung braucht der Raum, um bei ${klima.halle.toLocaleString('de-DE')} °C in der Halle ${klima.soll} °C zu halten.`),
  el('p',{className:'klein'},`Darin stecken 15 % Reserve. ${klimaOrte(RAUM).length>1?`Bei ${klimaOrte(RAUM).length} Deckengeräten sind das je ${K(r.leistung*1000/klimaOrte(RAUM).length)} kW. `:''}Im üblichen Betrieb fallen etwa ${K(r.normal)} kW an.`),
  ...Kuehlung.grenzen(teile,klima.soll).map(t=>el('p',{className:'warn'},t)));
 const top=Math.max(...r.zeilen.map(z=>Math.abs(z[1])),1);b.append(el('h3',{},'Woher die Wärme kommt'),...r.zeilen.map(([n,w])=>el('div',{className:'last'},el('span',{},n),el('b',{},K(w)+' kW'),el('i',{style:`width:${Math.max(0,w)/top*100}%`}))));
 const f=(k,t,w)=>el('label',{},t,el('input',{id:'k-'+k,inputMode:'decimal',value:String(w).replace('.',','),onchange(){const v=this.value.trim().replace(',','.');stelleKlima(k,(k=='personen'||k=='licht')&&v===''?null:Number.isFinite(+v)&&v!==''?+v:klima[k])}}));
 b.append(el('h3',{},'Anpassen'),el('div',{className:'masse',style:'grid-template-columns:1fr 1fr'},f('halle','Halle im Sommer °C',klima.halle),f('personen','Mitarbeiter',r.pers),f('licht','Beleuchtung W',r.licht),f('wechsel','Luftwechsel je Stunde',klima.wechsel)),
  el('h3',{},'Geräte'),el('ul',{},...da.map(e=>el('li',{},el('button',{onclick:()=>{massOffen=true;waehle(e.id)}},e.n),el('button',{ariaLabel:'Abwärme ändern: '+e.n,onclick:()=>{massOffen=true;waehle(e.id)}},(Kuehlung.belegt(e)?'':'ca. ')+Kuehlung.abwaerme(e)[0].toLocaleString('de-DE')+' W')))),
  el('p',{className:'klein'},'Überschlag, keine Berechnung nach VDI 2078. Werte mit „ca.“ sind angenommen, die anderen kommen vom Hersteller oder von dir. Beim O-Inspect ist es das Datenblatt vom Nachfolger. Angenommen sind auch Beleuchtung, Luftwechsel, Hallentemperatur und der Wärmedurchgang der Wände. Nachbarräume zählen so warm wie die Halle. Sonne auf den Raum ist nicht enthalten.'),
  el('p',{className:'klein'},'Zeiss erlaubt höchstens 1 Grad Schwankung je Stunde. Das Gerät muss dafür stufenlos regeln und darf nicht auf die Maschinen blasen.'))}
function warnung(){const w=$('warn'),e=teil();if(w&&e){const p=probleme(e);w.textContent=p.join('. ');w.hidden=!p.length}}
function blatt(){const b=$('blatt'),alt=b.dataset.a,roll=b.scrollTop;b.dataset.a=ansicht||'';sicht();b.hidden=!ansicht;b.className=ansicht=='teil'?'wahlblatt':'';document.body.className=ansicht=='teil'?'gewaehlt':ansicht?'liste':'';b.replaceChildren();
 const zu=el('button',{ariaLabel:'Schließen',title:'Schließen',onclick:schliesse});zu.innerHTML='<svg viewBox="0 0 24 24"><path d="m5 5 14 14M19 5 5 19"/></svg>';
 const kopf=t=>b.append(el('div',{className:'zeile'},el('h2',{},t),ansicht=='teil'?el('button',{className:'voll',onclick:schliesse},'Fertig'):zu));
 if(ansicht=='teil'){const e=teil();if(!e)return schliesse();kopf(e.n);b.append(el('p',{id:'warn',className:'warn'}),el('div',{className:'knoepfe'},
   el('button',{onclick:()=>drehe(90)},'90° drehen'),el('button',{onclick:()=>dazu({...e})},'Kopieren'),el('button',{onclick:()=>blende(e.id)},'Ausblenden'),el('button',{onclick:()=>entferne(e.id)},'Entfernen')));
  const m=el('button',{style:'width:100%;margin-top:6px;background:var(--grau)',ariaExpanded:String(massOffen),onclick:()=>{massOffen=!massOffen;blatt()}},massOffen?'Weniger anzeigen':'Name, Maße und Platz ändern');b.append(m);
  if(massOffen){const h=huelle(e),f=(id,t,w,tu)=>el('label',{},t,el('input',{id:'f-'+id,inputMode:'decimal',value:w,onchange(){const v=parseFloat(this.value.replace(',','.'));if(Number.isFinite(v)){tu(v);const s=sauber(e);if(s)Object.assign(e,s);halten(e);fest()}blatt()}}));
   const x=el('div',{className:'masse'},el('label',{className:'breit'},'Name',el('input',{id:'f-n',maxLength:40,value:e.n,onchange(){e.n=this.value.trim()||e.n;fest();blatt()}})),
    f('b','Breite cm',cm(e.b),v=>e.b=v/100),f('t','Tiefe cm',cm(e.t),v=>e.t=v/100),f('h',e.typ=='tisch'?'Tischhöhe cm':'Höhe cm',cm(e.h),v=>e.h=v/100),
    f('x',wandNamen(RAUM).l+' cm',cm(h.x0),v=>e.x+=v/100-h.x0),f('y',wandNamen(RAUM).o+' cm',cm(h.y0),v=>e.y+=v/100-h.y0),f('d','Winkel Grad',e.dreh,v=>e.dreh=(Math.round(v)%360+360)%360),el('label',{className:'breit'},'Abwärme in Watt',el('input',{id:'f-w',inputMode:'numeric',value:Kuehlung.abwaerme(e)[0],onchange(){const v=parseFloat(this.value.replace(',','.'));if(Number.isFinite(v)&&v>=0)e.w=Math.min(50000,Math.round(v));else delete e.w;fest();blatt()}})));
   if(e.typ=='tisch'){const s=el('select',{id:'f-g',onchange(){if(this.value)e.g=this.value;else delete e.g;fest();blatt()}},...Object.entries(GERAETE).map(([k,n])=>el('option',{value:k,selected:(e.g||'')==k},n)));x.append(el('label',{className:'breit'},'Auf dem Tisch',s));
    const u=(k,a,z)=>el('button',{style:'background:var(--grau)',onclick(){if(e[k])delete e[k];else e[k]=1;fest();blatt()}},e[k]?a:z);x.append(el('div',{className:'knoepfe breit',style:'margin:0;grid-template-columns:1fr 1fr'},u('pc','Bildschirm weg','Bildschirm dazu'),u('stuhl','Stuhl weg','Stuhl dazu'),...(e.g?[u('sp','Gerät links/rechts tauschen','Gerät links/rechts tauschen')]:[])))}
   b.append(x)}warnung()}
 if(ansicht=='ordnen'){kopf('Räume verschieben');ordnenBlatt(b)}
 if(ansicht=='raeume'){kopf('Räume');raumListe(b);sichern(b)}
 if(ansicht=='kuehl'){kopf('Kühlung');kuehlBlatt(b)}
 if(ansicht=='teile'){kopf('Teile im Raum');if(!teile.length)b.append(el('p',{},'Hier steht noch nichts. Mit „Hinzufügen“ stellst du Geräte und Möbel hinein.'));b.append(el('p',{id:'stand',className:'klein'},speicherText));b.append(el('ul',{},...teile.map(e=>el('li',{className:e.aus?'aus':''},el('button',{onclick:()=>{if(e.aus)return blende(e.id);waehle(e.id);if(modus=='gehen'){const w=wegSuchen(e.x+Math.sin(e.dreh*RAD)*(e.t/2+1.1),e.y+Math.cos(e.dreh*RAD)*(e.t/2+1.1));if(w&&w.length){[mann.x,mann.y]=w.at(-1)}mann.a=Math.atan2(e.y-mann.y,e.x-mann.x);mann.n=-.28;neu()}}},e.n),el('button',{onclick:()=>blende(e.id),ariaLabel:(e.aus?'Einblenden: ':'Ausblenden: ')+e.n},e.aus?'Einblenden':'Ausblenden'),el('button',{onclick:()=>entferne(e.id),ariaLabel:'Entfernen: '+e.n},'Entfernen')))),
  el('div',{className:'knoepfe'},el('button',{onclick(){namen=!namen;neu();blatt()}},namen?'Namen ausblenden':'Namen einblenden'),RAUM.id=='start'?el('button',{onclick(){const r={...start0(),x:RAUM.x,y:RAUM.y};stelleRaum(r);teile=r.teile;wahl=null;baueRaum();fest();blatt();melde('Der Ausgangsplan steht wieder. Oben mit dem Pfeil holst du deinen Stand zurück.')}},'Ausgangsplan'):el('button',{disabled:!teile.length,onclick(){teile=[];wahl=null;fest();blatt();melde('Der Raum ist leer. Oben mit dem Pfeil holst du alles zurück.')}},'Raum leeren')));sichern(b)}
 if(alt==b.dataset.a)b.scrollTop=roll;unten()}
function unten(){const b=$('blatt');document.body.style.setProperty('--b',!b.hidden&&eng()?b.offsetHeight+'px':'0px')}
new ResizeObserver(unten).observe($('blatt'));
$('zurueck').onclick=()=>schritt(zur,vorw);$('vor').onclick=()=>schritt(vorw,zur);$('gehen').onclick=()=>{vonGehen=false;ueber=null;setModus('gehen')};// Erst der offene Raum, noch einmal getippt alles zusammen gerade von oben
$('oben').onclick=()=>{vonGehen=false;ueber=null;const hoch=innerWidth<innerHeight?Math.PI/2:0;if(modus=='oben'){fahre();flug.e=1.5707;flug.a=hoch;ganz();neu()}else{setModus('oben');flug.e=1.25;flug.a=hoch;mitte();neu()}};
$('neu').onclick=()=>oeffneDb();$('kuehl').onclick=()=>{wahl=null;markiere();ansicht=ansicht=='kuehl'?null:'kuehl';blatt()};$('raeume').onclick=()=>{wahl=null;markiere();ansicht=ansicht=='raeume'?null:'raeume';blatt()};$('teile').onclick=()=>{wahl=null;markiere();ansicht=ansicht=='teile'?null:'teile';blatt()};
// ---------- Gerätedatenbank ----------
const EIGEN={typ:'kasten',n:'Neues Gerät',b:1,t:1,h:1.5},glatt=s=>s.toLowerCase().replace(/ß/g,'ss').replace(/ae/g,'ä').replace(/oe/g,'ö').replace(/ue/g,'ü').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const zahlen=v=>[v.b,v.t,v.h].map(x=>(Math.round(x*1000)/10).toLocaleString('de-DE')).join('\u00a0× ')+'\u00a0cm';
let gruppe='',karten=null,bildUhr=0;
// Kleine Bilder aus denselben 3D-Formen, erst beim ersten Öffnen und Stück für Stück gemacht
function bilder(){let r;try{r=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true})}catch{return}r.setSize(300,210,false);const s=new THREE.Scene(),c=new THREE.PerspectiveCamera(28,300/210,.05,40),l=new THREE.DirectionalLight(0xffffff,.75);l.position.set(2,4,3);s.add(new THREE.HemisphereLight(0xffffff,0xb8bec4,.72),l);
 const los=karten.slice();const mach=()=>{const t=performance.now();do{const k=los.shift();if(!k){r.dispose();r.forceContextLoss();return}const v=k.v,g=new THREE.Group();if(v.auf)forme(g,v.k,v.b,v.t,v.h);else g.add(modell(teilAus(v)));s.add(g);
  const q=new THREE.Box3().setFromObject(g),m=q.getCenter(new THREE.Vector3()),R=q.getSize(new THREE.Vector3()).length()/2,d=R/Math.sin(14*RAD)*1.02;c.position.set(m.x+d*.5,m.y+d*.38,m.z+d*.78);c.lookAt(m);r.render(s,c);k.img.src=r.domElement.toDataURL('image/webp',.85);s.remove(g)}while(performance.now()-t<12);bildUhr=setTimeout(mach,0)};mach()}
function baueDb(){karten=[];for(const[g,l]of GRUPPEN)for(const v of l){const w=Kuehlung.abwaerme({...teilAus(v),pc:0})[0],hoch=el('em',{hidden:true}),img=el('img',{alt:'',width:300,height:210}),t=v.auf?teilAus(v):null;
  const k=el('button',{className:'karte',onclick:()=>{schliesseDb();dazu(teilAus(v))}},img,el('b',{},v.n),el('span',{},v.s+(t?`. Kommt mit Tisch ${cm(t.b)} × ${cm(t.t)} cm`:'')),el('small',{},(v.typ=='tisch'?'Tisch ':'')+(v.q?.includes('m')||v.typ=='tisch'||v.typ&&!v.q?'':'ca. ')+zahlen(v)+(w?`, ${v.q?.includes('w')?'':'ca. '}${w.toLocaleString('de-DE')}\u00a0W`:'')),hoch);
  karten.push({v,g,k,img,hoch,such:glatt([g,v.n,v.s].join(' '))})}
 $('dbchips').append(...['',...GRUPPEN.map(g=>g[0])].map(g=>el('button',{onclick(){gruppe=g;filter();$('dbliste').scrollTop=0}},g||'Alle')));bilder()}
function filter(){const w=glatt($('dbsuche').value.trim()).split(/\s+/).filter(Boolean),li=$('dbliste');[...$('dbchips').children].forEach(c=>c.setAttribute('aria-pressed',String(c.textContent==(gruppe||'Alle'))));li.replaceChildren();let zahl=0;for(const k of karten){const e=k.v.h+(k.v.auf?.85:0)>RAUM.h;k.hoch.hidden=!e;k.hoch.textContent=e?`Zu hoch für den Raum (${meter(RAUM.h)})`:''}
 for(const[g]of GRUPPEN){if(gruppe&&g!=gruppe)continue;const t=karten.filter(k=>k.g==g&&w.every(x=>k.such.includes(x)));if(!t.length)continue;zahl+=t.length;li.append(el('h3',{},g),el('div',{className:'karten'},...t.map(k=>k.k)))}
 const s=$('dbsuche').value.trim().slice(0,40);if(!zahl)li.append(el('p',{},gruppe&&karten.some(k=>w.every(x=>k.such.includes(x)))?`In „${gruppe}“ gibt es dazu nichts, unter „Alle“ schon.`:'Das steht noch nicht in der Datenbank. Du kannst es als eigenes Gerät anlegen und Maße und Watt eintragen.'));
 $('dbeigen').textContent=s&&!zahl?`„${s}“ als eigenes Gerät anlegen`:'Eigenes Gerät anlegen';$('dbzahl').textContent=zahl==1?'1 Eintrag':zahl+' Einträge'}
function oeffneDb(){wahl=null;ansicht=null;markiere();blatt();if(!karten)baueDb();$('dbsuche').value='';gruppe='';$('db').hidden=false;filter();$('dbliste').scrollTop=0;if(matchMedia('(pointer:fine)').matches)$('dbsuche').focus()}
function schliesseDb(){$('db').hidden=true;box.focus({preventScroll:true})}
$('dbsuche').oninput=()=>{filter();$('dbliste').scrollTop=0};$('dbzu').onclick=schliesseDb;$('db').addEventListener('keydown',e=>{e.stopPropagation();if(e.key=='Escape')schliesseDb()});$('db').onclick=e=>{if(e.target==$('db'))schliesseDb()};
$('dbeigen').onclick=()=>{const s=$('dbsuche').value.trim().slice(0,40),leer=!$('dbliste').querySelector('.karte');schliesseDb();massOffen=true;dazu({...EIGEN,...(s&&leer?{n:s}:{})})};
// ---------- Räume ----------
let entwurf=null; // {r, neu, t = gewählte Tür}
const masz=r=>[r.l,r.b].map(v=>v.toFixed(2).replace('.',',')).join(' × ')+' m';
const verbunden=r=>raeume.filter(o=>o.id!=r.id&&(enthaelt(o,r)&&r.tueren.some(t=>!t.zu)||enthaelt(r,o)&&o.tueren.some(t=>!t.zu))||o.id!=r.id&&['o','r','u','l'].some(w=>beruehrt(r,w,o))&&(fremdeTueren([o],r).some(t=>!t.zu)||fremdeTueren([r],o).some(t=>!t.zu)));
const liste=n=>n.length>1?n.slice(0,-1).join(', ')+' und '+n.at(-1):n.join('');
function raumListe(b){ablegen();const ma=zahlLeute(teile,klima),gib=v=>stelleKlima('personen',klemm(v,0,500));b.append(el('div',{className:'zaehler'},el('span',{},'Mitarbeiter in '+RAUM.n),el('button',{ariaLabel:'Ein Mitarbeiter weniger',disabled:!ma,onclick:()=>gib(ma-1)},'−'),el('input',{id:'ma',ariaLabel:'Mitarbeiter in '+RAUM.n,inputMode:'numeric',value:ma,onchange(){const v=parseInt(this.value,10);if(Number.isFinite(v))gib(v);else blatt()}}),el('button',{ariaLabel:'Ein Mitarbeiter mehr',onclick:()=>gib(ma+1)},'+')),el('ul',{},...raeume.map(r=>{const v=verbunden(r);return el('li',{className:r.id==aktiv?'jetzt':''},el('button',{ariaCurrent:String(r.id==aktiv),onclick:()=>{if(r.id!=aktiv)oeffneRaum(r.id);schliesse()}},r.n,el('small',{},masz(r)+', '+zahlLeute(r.teile,r.klima)+' Mitarbeiter'+(r.id==aktiv?', gerade offen':'')+(v.length?', Durchgang zu '+liste(v.map(o=>o.n)):''))),el('button',{ariaLabel:'Ändern: '+r.n,onclick:()=>{if(r.id!=aktiv)oeffneRaum(r.id);oeffneRd(false)}},'Ändern'))})),
 el('div',{className:'knoepfe'},...[['Raum hinzufügen',0],['Halle hinzufügen',1]].map(([t,h])=>el('button',{onclick:()=>raeume.length<MEHR_RAEUME?oeffneRd(true,h):melde('Mehr als '+MEHR_RAEUME+' Räume gehen nicht. Lösch zuerst einen, den du nicht mehr brauchst.')},t))),
 el('button',{className:'voll',style:'width:100%;margin-top:6px',disabled:raeume.length<2,onclick:ordne},'Räume verschieben'))}
function ordne(){wahl=null;ueber=null;vonGehen=false;if(modus!='oben')setModus('oben');ansicht='ordnen';rasterBauen();fahre();flug.e=1.5707;flug.a=innerWidth<innerHeight?Math.PI/2:0;ganz();flug.z=.85;markiere();blatt()}
// Sagt beim Verschieben, ob man vom offenen Raum in den Nachbarn kommt
function ordnenBlatt(b){ablegen();const r=raeume.find(r=>r.id==aktiv),v=verbunden(r),an=raeume.filter(o=>o.id!=aktiv&&!v.includes(o)&&!enthaelt(o,r)&&!enthaelt(r,o)&&['o','r','u','l'].some(w=>beruehrt(r,w,o)));
 b.append(el('p',{style:'margin:6px 0 0'},'Zieh einen Raum an seinen Platz. Er rastet alle 50 cm ein und an den Wänden der anderen.'),el('p',{className:'klein',id:'ordnung'},v.length?`Von ${r.n} geht eine Tür zu ${liste(v.map(o=>o.n))}.`:an.length?`${r.n} liegt an ${liste(an.map(o=>o.n))}, aber ohne offene Tür dazwischen.`:`Gewählt: ${r.n}`),
  el('div',{className:'knoepfe'},el('button',{onclick:dreheRaum},'90° drehen'),el('button',{onclick:()=>oeffneRd(false)},'Maße und Türen')))}
// Dreht den offenen Raum im Uhrzeigersinn, samt Türen, Teilen und allem, was darin steht
function dreheRaum(){const l=RAUM.l,b=RAUM.b;const nach={o:'r',r:'u',u:'l',l:'o'},um=(r,x0,y0,b)=>{const alt=raumSauber(r),t=alt.tueren.map(t=>{const d={...t,wand:nach[t.wand]};if(t.wand=='l'||t.wand=='r'){d.von=wandLaenge(alt,t.wand)-t.von-t.breite;if(t.band)delete d.band;else d.band=1}return d});return{...raumSauber({...alt,l:alt.b,b:alt.l,tueren:t}),x:rund(x0+b-(alt.y-y0)-alt.b),y:rund(y0+alt.x-x0)}},teileUm=(a,b)=>a.map(t=>({...t,x:b-t.y,y:t.x,dreh:(t.dreh+270)%360}));
 ablegen();const mit=new Set(raeume.filter(o=>o.id==aktiv||enthaelt(RAUM,o)).map(o=>o.id)),x0=RAUM.x,y0=RAUM.y;raeume=raeume.map(r=>mit.has(r.id)?{...um(r,x0,y0,b),teile:teileUm(r.teile,r.b),klima:r.klima}:r);const r=raeume.find(r=>r.id==aktiv);teile=r.teile;klima=r.klima;stelleRaum(r);baueRaum();anTuer();fest();ganz();flug.z=.85;markiere();blatt()}
// lage: der Raum liegt schon im Bild, Person und Blick bleiben, wo sie sind
function oeffneRaum(id,ohneAblage,lage){if(!ohneAblage)ablegen();const r=raeume.find(r=>r.id==id)||raeume[0];aktiv=r.id;teile=r.teile;klima=r.klima;wahl=null;if(!lage||ansicht=='teil')ansicht=null;ueber=null;vonGehen=false;fahrt=null;stelleRaum(r);
 if(lage){for(const o of[mann,flug]){o.x-=lage.x;o.y-=lage.y}if(ziel)ziel.weg=ziel.weg.map(p=>[p[0]-lage.x,p[1]-lage.y])}else ziel=null;baueRaum();vorher=abbild();if(!lage){anTuer();mitte()}zeichne();if(!lage)passen();blatt();merkt()}
// Freier Platz für einen neuen Raum: in der größten Halle, sonst rechts neben allem. Eine Halle legt sich um alles, was schon da ist
function freierPlatz(r){ablegen();const x0=Math.min(...raeume.map(o=>o.x)),y1=Math.max(...raeume.map(o=>o.y+o.b)),x1=Math.max(...raeume.map(o=>o.x+o.l)),y0=Math.min(...raeume.map(o=>o.y));if(r.halle&&!raeume.some(o=>o.halle)&&r.l>=x1-x0+2&&r.b>=y1-y0+2)return[Math.floor(x0-1),Math.ceil(y1+1-r.b)];
 const h=raeume.filter(o=>o.halle).sort((a,b)=>b.l*b.b-a.l*a.b)[0];if(h&&!r.halle)for(let y=h.y+1,s=Math.ceil(Math.max(h.l,h.b)/75)/2;y+r.b<=h.y+h.b-1;y+=s)for(let x=h.x+1;x+r.l<=h.x+h.l-1;x+=s)if(!raeume.some(o=>o!=h&&!enthaelt(o,h)&&x<o.x+o.l+1&&o.x<x+r.l+1&&y<o.y+o.b+1&&o.y<y+r.b+1)&&!h.teile.some(t=>schneidet({x:x-h.x+r.l/2,y:y-h.y+r.b/2,b:r.l+.4,t:r.b+.4,dreh:0},t)))return[x,y];
 return[Math.ceil(x1+1),Math.round(y0*2)/2]}
// Eingaben in Metern. Wer Zentimeter oder Millimeter tippt, bekommt sie umgerechnet.
const inMeter=(s,cmAb)=>{let v=parseFloat(String(s).replace(',','.'));if(!Number.isFinite(v))return null;if(v>=1000&&v>=cmAb)v/=1000;else if(v>=cmAb)v/=100;return v};
const kommaM=v=>String(Math.round(v*1000)/1000).replace('.',',');
function oeffneRd(neu,halle){let i=2;while(raeume.some(r=>r.n=='Raum '+i))i++;const id='r'+Date.now().toString(36)+Math.random().toString(36).slice(2,5);ablegen();entwurf={neu,t:0,ma:neu?0:zahlLeute(teile,klima),r:neu?raumSauber(halle?{id,n:raeume.some(r=>r.n=='Halle')?'Halle '+i:'Halle',halle:1,l:Math.max(30,...raeume.map(r=>Math.ceil(r.l+4))),b:18,h:6,tueren:[{wand:'o',von:4,breite:4,tor:1,hoch:4},{wand:'o',von:9,breite:.95,aussen:1}]}:{id,n:'Raum '+i,l:6,b:4,h:2.7,tueren:[{wand:'u',von:1,breite:.95}]}):JSON.parse(JSON.stringify(kern()))};wahl=null;ansicht=null;markiere();blatt();$('rd').hidden=false;rdMalen();$('rdinhalt').scrollTop=0}
function schliesseRd(){entwurf=null;$('rd').hidden=true;box.focus({preventScroll:true});nachholen()}
function rdAendern(tu){tu(entwurf.r);entwurf.r=raumSauber(entwurf.r);rdMalen()}
// Nach einer Zahl nur die Werte nachziehen: Wer gerade das nächste Feld antippt, darf es nicht verlieren
let rdFelder=[];
function rdWerte(){for(const[i,w]of rdFelder)if(i!=document.activeElement)i.value=kommaM(w());rdSkizze()}
function rdMalen(){rdFelder=[];const{r,neu}=entwurf,N=wandNamen(r);entwurf.t=klemm(entwurf.t,0,Math.max(0,r.tueren.length-1));const t=r.tueren[entwurf.t],aktivId=document.activeElement?.id;
 const f=(id,name,w,tu,ab)=>{const i=el('input',{id:'r-'+id,inputMode:'decimal',value:kommaM(w()),onchange(){const v=inMeter(this.value,ab),z=entwurf.r;if(v!=null)tu(v);const s=raumSauber(z);Object.assign(z,{l:s.l,b:s.b,h:s.h});z.tueren.forEach((t,k)=>Object.assign(t,s.tueren[k]));this.value=kommaM(w());rdWerte()}});rdFelder.push([i,w]);return el('label',{},name,i)};
 const s=(id,name,w,o,tu)=>el('label',{},name,el('select',{id:'r-'+id,onchange(){const v=this.value;rdAendern(()=>tu(v))}},...o.map(([k,n])=>el('option',{value:k,selected:k==w},n))));
 const was=r.halle?'Halle':'Raum',tn=t=>t.tor?'Tor':'Tür';$('rdtitel').textContent=was+(neu?' hinzufügen':' ändern');$('rdok').textContent=neu?was+' anlegen':'Übernehmen';
 $('rdfelder').replaceChildren(el('div',{className:'masse'},el('label',{className:'breit'},'Name',el('input',{id:'r-n',maxLength:40,value:r.n,oninput(){r.n=this.value}})),el('label',{className:'breit'},'Mitarbeiter',el('input',{id:'r-ma',inputMode:'numeric',value:entwurf.ma,onchange(){const v=parseInt(this.value,10);if(Number.isFinite(v))entwurf.ma=klemm(v,0,500);this.value=entwurf.ma}})),f('l','Länge m',()=>r.l,v=>r.l=v,Infinity),f('b','Breite m',()=>r.b,v=>r.b=v,Infinity),f('h','Höhe m',()=>r.h,v=>r.h=v,101)));
 const q=t&&(t.wand=='o'||t.wand=='u'),x=$('rdtuer');x.replaceChildren(el('div',{className:'tuerwahl',role:'group',ariaLabel:'Türen'},...r.tueren.map((_,i)=>el('button',{ariaPressed:String(i==entwurf.t),onclick(){entwurf.t=i;rdMalen()}},tn(r.tueren[i])+' '+(i+1))),...(r.tueren.length<12?[0,1].map(tor=>el('button',{onclick(){rdAendern(r=>{const w=['u','o','r','l'].find(w=>!r.tueren.some(t=>t.wand==w))||'u',br=tor?Math.min(3,wandLaenge(r,w)-.2):.95;r.tueren.push({wand:w,von:Math.max(0,Math.round((wandLaenge(r,w)-br)*10)/20),breite:br,...(tor?{tor:1}:{})})});entwurf.t=entwurf.r.tueren.length-1;rdMalen()}},tor?'Tor dazu':'Tür dazu')):[])));
 if(t)x.append(el('div',{className:'masse zwei'},s('wand','Wand',t.wand,[...'orul'].map(w=>[w,N[w]]),v=>{t.wand=v}),f('von','Abstand '+N.zu+N[q?'l':'o']+' m',()=>t.von,v=>t.von=v,wandLaenge(r,t.wand)),f('breite',tn(t)+'breite m',()=>t.breite,v=>t.breite=v,21),
  ...(t.tor?[f('hoch','Torhöhe m',()=>t.hoch,v=>t.hoch=v,16),s('auf','Geht auf',t.zu?'zu':'innen',[['innen','nach oben'],['zu','bleibt zu']],v=>{if(v=='zu')t.zu=1;else delete t.zu})]:[
  s('band','Scharnier',t.band?'1':'0',[['0','Seite '+N[q?'l':'o']],['1','Seite '+N[q?'r':'u']]],v=>{if(v=='1')t.band=1;else delete t.band}),
  s('auf','Geht auf',t.zu?'zu':t.aussen?'aussen':'innen',[['innen','nach innen'],['aussen','nach außen'],['zu','bleibt zu']],v=>{delete t.zu;delete t.aussen;if(v!='innen')t[v]=1})]),
  el('button',{id:'rdtweg',onclick(){rdAendern(r=>r.tueren.splice(entwurf.t,1))}},tn(t)+' entfernen')));
 const loesch=$('rdweg');loesch.hidden=neu||r.id=='start';loesch.textContent=was+' löschen';loesch.dataset.j='';rdSkizze();if(aktivId?.startsWith('r-'))$(aktivId)?.focus({preventScroll:true})}
function rdSkizze(){const{r}=entwurf,N=wandNamen(r),g=Math.max(r.l/330,r.b/200),px=v=>+(v*g).toFixed(4),m=px(38);const P=p=>p.map(v=>+v.toFixed(3)).join(' ');let h=`<rect x="0" y="0" width="${r.l}" height="${r.b}" fill="var(--bg)" stroke="var(--ink)" stroke-width="${px(5)}"/>`;
 for(const o of raeume){if(o.id==r.id)continue;const x=o.x-(r.x??0),y=o.y-(r.y??0);if(r.x==null||enthaelt(o,r)||x>r.l+1||y>r.b+1||x+o.l<-1||y+o.b<-1)continue;h+=`<rect x="${x}" y="${y}" width="${o.l}" height="${o.b}" fill="var(--grau)" stroke="var(--mitte)" stroke-width="${px(2)}"/>`}
 r.tueren.forEach((t,i)=>{const q=tuerLage(r,t),e=[q.a[0]+q.u[0]*t.breite,q.a[1]+q.u[1]*t.breite],c=i==entwurf.t?'#0a6cff':'var(--mitte)';h+=`<path d="M${P(q.a)}L${P(e)}" stroke="var(--grau)" stroke-width="${px(7)}"/>`;
  if(t.tor)h+=`<path d="M${P(q.a)}L${P(e)}" stroke="${c}" stroke-width="${px(5)}" stroke-dasharray="${t.zu?'none':px(8)+' '+px(4)}"/>`;else if(t.zu)h+=`<path d="M${P(q.a)}L${P(e)}" stroke="${c}" stroke-width="${px(4)}"/>`;else{const o=[];for(let k=0;k<=12;k++){const w=k/12*Math.PI/2;o.push(P([q.h[0]+t.breite*(q.d[0]*Math.cos(w)+q.s[0]*Math.sin(w)),q.h[1]+t.breite*(q.d[1]*Math.cos(w)+q.s[1]*Math.sin(w))]))}h+=`<path d="M${P(q.h)}L${o.join('L')}Z" fill="${c}" fill-opacity=".15" stroke="${c}" stroke-width="${px(2)}"/>`}
  h+=`<circle cx="${q.a[0]+q.u[0]*t.breite/2}" cy="${q.a[1]+q.u[1]*t.breite/2}" r="${px(11)}" fill="${c}"/><text x="${q.a[0]+q.u[0]*t.breite/2}" y="${q.a[1]+q.u[1]*t.breite/2+px(4.5)}" font-size="${px(13)}" font-weight="700" fill="#fff" text-anchor="middle">${i+1}</text>`});
 const T=(t,x,y,d='')=>`<text x="${x}" y="${y}" font-size="${px(13)}" font-weight="600" fill="var(--ink)" stroke="var(--grau)" stroke-width="${px(4)}" paint-order="stroke" text-anchor="middle"${d}>${t}</text>`;
 h+=T(`${N.o}, ${kommaM(r.l)} m`,r.l/2,-px(20))+T(N.u,r.l/2,r.b+px(30))+T(`${N.l}, ${kommaM(r.b)} m`,-px(20),r.b/2,` transform="rotate(-90 ${-px(20)} ${r.b/2})"`)+T(N.r,r.l+px(30),r.b/2,` transform="rotate(-90 ${r.l+px(30)} ${r.b/2})"`);
 const s=$('rdskizze');s.setAttribute('viewBox',`${-m} ${-m} ${r.l+2*m} ${r.b+2*m}`);s.innerHTML=h}
{const s=$('rdskizze');let zieht=false;const ort=e=>{const m=s.getScreenCTM().inverse(),p=new DOMPoint(e.clientX,e.clientY).matrixTransform(m);return[p.x,p.y]};
 const setz=e=>{const{r}=entwurf,t=r.tueren[entwurf.t];if(!t)return;const[x,y]=ort(e),w=[['o',y],['u',r.b-y],['l',x],['r',r.l-x]].sort((a,b)=>Math.abs(a[1])-Math.abs(b[1]))[0][0],q=w=='o'||w=='u';t.wand=w;t.von=Math.round(((q?x:y)-t.breite/2)*20)/20;rdAendern(()=>{})};
 s.addEventListener('pointerdown',e=>{e.preventDefault();document.activeElement?.blur();if(!entwurf.r.tueren.length)return;const[x,y]=ort(e),g=Math.max(entwurf.r.l/330,entwurf.r.b/200);let d0=26*g,i0=-1;entwurf.r.tueren.forEach((t,i)=>{const q=tuerLage(entwurf.r,t),d=Math.hypot(q.a[0]+q.u[0]*t.breite/2-x,q.a[1]+q.u[1]*t.breite/2-y);if(d<d0){d0=d;i0=i}});zieht=true;try{s.setPointerCapture(e.pointerId)}catch{}if(i0>=0){entwurf.t=i0;rdMalen()}else setz(e)});
 s.addEventListener('pointermove',e=>{if(zieht&&entwurf)setz(e)});s.addEventListener('pointerup',()=>zieht=false);s.addEventListener('pointercancel',()=>zieht=false)}
$('rdok').onclick=()=>{document.activeElement?.blur();const{r,neu,ma}=entwurf,e=raumSauber(r);if(neu){schliesseRd();ablegen();if(raeume.length>=MEHR_RAEUME)return melde('Mehr als '+MEHR_RAEUME+' Räume gehen nicht.');[e.x,e.y]=freierPlatz(e);raeume.push({...e,teile:[],klima:Kuehlung.sauber({...klima,licht:null,personen:ma})});fest();oeffneRaum(e.id);if(e.halle){flug.e=1.25;flug.a=innerWidth<innerHeight?Math.PI/2:0;setModus('oben');mitte();melde(e.n+' ist angelegt. Mit „Hinzufügen“ stellst du Maschinen hinein.')}else{ordne();melde(e.n+' ist angelegt. Zieh ihn jetzt an seinen Platz.')}}
 else{schliesseRd();if(aktiv!=e.id)return melde(e.n+' wurde auf dem anderen Gerät gelöscht.');ziel=null;if(ma!=zahlLeute(teile,klima))klima=Kuehlung.sauber({...klima,personen:ma});stelleRaum(e);for(const t of teile)halten(t);baueRaum();if(mann.x>L||mann.y>B||besetzt(mann.x,mann.y))anTuer();mitte();fest();passen();markiere();melde(e.n+' ist geändert. Oben mit dem Pfeil nimmst du es zurück.')}};
$('rdzu').onclick=$('rdab').onclick=schliesseRd;$('rd').addEventListener('keydown',e=>{e.stopPropagation();if(e.key=='Escape')schliesseRd();if(e.key=='Enter'&&e.target.tagName=='INPUT')e.target.blur()});
$('rdweg').onclick=e=>{const k=e.target;if(!k.dataset.j){k.dataset.j=1;k.textContent='Wirklich löschen?';return}const id=entwurf.r.id,n=RAUM.n;schliesseRd();oeffneRaum('start');raeume=raeume.filter(r=>r.id!=id);baueRaum();mitte();fest();melde(n+' ist gelöscht.')};
// ---------- Lageplan ----------
let laden=null;(async()=>{try{laden=await window.claude?.use?.('downloads')}catch{}})();const eigenstaendig=!window.claude;let planSeiten=null;
function oeffnePlan(){planen();planSeiten=Lageplan.zeichne({huelle,ecken,schneidet,raeume:PLAN,leute:e=>zahlLeute(e.teile,e.r.klima),verbunden,kuehlung:({r,teile})=>{const k=Kuehlung.sauber(r.klima);return`Kühlbedarf: ${Kuehlung.kw(Kuehlung.rechne(teile,k,r).leistung*1000)} kW für ${k.soll} °C im Raum bei ${k.halle.toLocaleString('de-DE')} °C in der Halle, mit 15 % Reserve. Überschlag, keine Berechnung nach VDI 2078.`}});$('seiten').innerHTML=planSeiten.map(Lageplan.svg).join('');$('drucken').hidden=!eigenstaendig;$('seiten').classList.remove('gross');$('planinfo').textContent=innerWidth<800?'Tippe auf ein Blatt, um es groß zu sehen.':'';$('plan').hidden=false;$('plan').scrollTop=0;$('planzu').focus()}
function schliessePlan(){$('plan').hidden=true;box.focus({preventScroll:true})}
// ---------- Plan als Datei: herunterladen und wieder hochladen ----------
const heute=()=>{const d=new Date(),p=v=>String(v).padStart(2,'0');return`${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`};
async function planSpeichern(sag){const d=new Date(),zeit=String(d.getHours()).padStart(2,'0')+String(d.getMinutes()).padStart(2,'0'),name=`Plan-${heute()}-${zeit}.json`,b=new Blob([JSON.stringify({art:'hallenplan',fassung:1,gespeichert:d.toISOString(),aktiv,raeume:JSON.parse(alles())})],{type:'application/json'});
 if(eigenstaendig){const u=URL.createObjectURL(b);el('a',{href:u,download:name}).click();setTimeout(()=>URL.revokeObjectURL(u),60000);sag(`${name} liegt bei deinen Downloads.`);return true}
 if(!laden){sag('Hier lässt sich keine Datei speichern. Öffne den Plan im Browser über seine Internetadresse.');return false}
 try{await laden.save({filename:name,data:b});sag(name+' ist gespeichert.');return true}catch(e){sag(e.code=='declined'?'Nicht gespeichert.':e.code=='rate_limited'?'Bitte kurz warten und noch einmal tippen.':'Diese App kann die Datei nicht speichern. Öffne den Plan in Chrome.');return false}}
let hochgeladen=null;
const umfang=a=>`${a.length} ${a.length==1?'Raum':'Räume'} mit ${a.reduce((s,r)=>s+r.teile.length,0)} Teilen`;
async function planLesen(datei){if(!datei)return;let d=null;if(datei.size<2e7)try{d=JSON.parse(await datei.text())}catch{}const r=d&&d.art=='hallenplan'&&Array.isArray(d.raeume)&&d.raeume.length?leseRaeume(d):null;
 if(!r)return melde(/\.pdf$/i.test(datei.name)?'Das ist der Plan zum Drucken. Hochladen geht nur mit der Datei aus „Plan herunterladen“, sie endet auf .json.':'Diese Datei ist kein gespeicherter Plan. Nimm die Datei aus „Plan herunterladen“, sie endet auf .json.');
 ablegen();hochgeladen={r,aktiv:r.some(x=>x.id==d.aktiv)?d.aktiv:r[0].id};const t=new Date(d.gespeichert),wann=isNaN(t)?'':` vom ${t.toLocaleDateString('de-DE')}, ${t.toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})} Uhr`;
 $('hltext').textContent=`Jetzt hast du ${umfang(raeume)}. In der Datei${wann} sind ${umfang(r)}. Lade deinen alten Plan vorher herunter, wenn du ihn behalten willst.`;$('hlinfo').textContent='';$('hl').hidden=false;$('hlrunter').focus()}
function hlZu(){hochgeladen=null;$('hl').hidden=true;box.focus({preventScroll:true});nachholen()}
$('hldatei').onchange=e=>{const f=e.target.files[0];e.target.value='';planLesen(f)};
$('hlrunter').onclick=()=>planSpeichern(t=>$('hlinfo').textContent=t);$('hlnein').onclick=hlZu;$('hl').addEventListener('keydown',e=>{e.stopPropagation();if(e.key=='Escape')hlZu()});
$('hlja').onclick=()=>{const h=hochgeladen;if(!h)return;spaeter=null;hochgeladen=null;$('hl').hidden=true;const alt=[abbild(),aktiv];wahl=null;ansicht=null;ziel=null;raeume=h.r;oeffneRaum(h.aktiv,true);zur.push(alt);if(zur.length>100)zur.shift();vorw=[];speichern();zeichne();blatt();box.focus({preventScroll:true});melde('Dein Plan aus der Datei ist da. Oben mit dem Pfeil holst du den alten zurück.')};
const sichern=b=>b.append(el('h3',{},'Plan sichern'),el('p',{className:'klein',style:'margin:0'},'Die Datei enthält alle Räume, Teile und Mitarbeiter.'),el('div',{className:'knoepfe'},el('button',{onclick:()=>planSpeichern(melde)},'Plan herunterladen'),el('button',{onclick:()=>$('hldatei').click()},'Plan hochladen')));
async function sichere(){const name=`${PLAN.length>1?'Hallenplan':'Lageplan-'+(RAUM.n.replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'')||'Raum')}-${heute()}.pdf`,b=Lageplan.pdf(planSeiten),i=$('planinfo');
 if(eigenstaendig){const u=URL.createObjectURL(b);el('a',{href:u,download:name}).click();setTimeout(()=>URL.revokeObjectURL(u),60000);i.textContent='Das PDF liegt bei deinen Downloads.';return}
 if(!laden){i.textContent='Über den geteilten Link lässt sich kein PDF speichern. Das geht mit der Datei Vermessungsraum-3D.html.';return}
 try{await laden.save({filename:name,data:b});i.textContent='PDF gespeichert. Zum Drucken öffnen und 100 % wählen.'}catch(e){i.textContent=e.code=='declined'?'Nicht gespeichert.':e.code=='rate_limited'?'Bitte kurz warten und noch einmal tippen.':'Diese App kann das PDF nicht speichern. Öffne den Link in Chrome am PC.'}}
// Am Handy passt das ganze Blatt in die Breite, ein Tipp holt die Stelle groß heran
$('seiten').onclick=e=>{const v=e.target.closest('svg');if(!v||innerWidth>=800)return;const a=v.getBoundingClientRect(),fx=(e.clientX-a.left)/a.width,fy=(e.clientY-a.top)/a.height;$('seiten').classList.toggle('gross');const b=v.getBoundingClientRect(),p=$('plan');p.scrollLeft+=b.left+fx*b.width-innerWidth/2;p.scrollTop+=b.top+fy*b.height-innerHeight/2};
$('lageplan').onclick=oeffnePlan;$('planzu').onclick=schliessePlan;$('planpdf').onclick=sichere;$('drucken').onclick=()=>print();
addEventListener('resize',unten);new ResizeObserver(()=>{passen();cancelAnimationFrame(bildNr);bild(performance.now())}).observe(box);
baueRaum();anTuer();setModus('gehen');zeichne();groesse();melde('Boden antippen und hingehen, wischen und umsehen. Ein Teil antippen, dann ziehen oder am Ring drehen.');
document.fonts?.ready.then(()=>{baueRaum();for(const g of karte.values())g.userData.art='';zeichne();groesse();neu()});
window.pruefung={marker,leute,rend,geh,besetzt,raeume:()=>{ablegen();return raeume},raum:()=>RAUM,wegSuchen,teile:()=>teile,mann,flug,probleme,karte,cam,plan:()=>PLAN,feld:()=>FELD,tore:alleTore,ansicht:()=>ansicht,wahl:()=>wahl,modus:()=>modus,flug,zeichne};
}
