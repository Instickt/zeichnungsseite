{
const $=i=>document.getElementById(i),box=$('bild'),{l:L,b:B}=RAUM,RAD=Math.PI/180;
const klemm=(v,a,b)=>Math.min(b,Math.max(a,v)),rund=v=>Math.round(v*100)/100,cm=v=>Math.round(v*100),meter=v=>v.toFixed(2).replace('.',',')+' m';
const eng=()=>innerWidth<760;
const el=(t,o={},...k)=>{const e=document.createElement(t);for(const[a,v]of Object.entries(o))a.startsWith('on')||a in e&&a!='list'?e[a]=v:e.setAttribute(a,v);e.append(...k);return e};

// ---------- Stand, Rückgängig, Speichern ----------
const sauber=t=>{if(!t||!BAU[t.typ]||typeof t.id!='string'||t.typ=='db'&&!DB[t.k])return null;const z=(v,a,b,s)=>Number.isFinite(+v)?klemm(+v,a,b):s;
 const e={id:t.id.slice(0,40),typ:t.typ,n:String(t.n??'Teil').slice(0,40),x:z(t.x,0,L,1),y:z(t.y,0,B,1),b:z(t.b,.1,6,1),t:z(t.t,.1,3.8,1),h:z(t.h,.1,4,1),dreh:((Math.round(z(t.dreh,-3600,3600,0))%360)+360)%360};
 for(const k of['pc','stuhl','holz','sp','aus'])if(t[k])e[k]=1;if(t.typ=='db')e.k=t.k;if(t.g&&GERAETE[t.g])e.g=t.g;if(t.w!=null&&t.w!==''&&Number.isFinite(+t.w))e.w=klemm(+t.w,0,50000);return e};
const saubere=a=>Array.isArray(a)?a.slice(0,200).map(sauber).filter(Boolean):null;
let klima=Kuehlung.sauber(null),teile=saubere(AUSGANG),zur=[],vorw=[],wahl=null,ansicht=null; // ansicht: null | 'teil' | 'teile' | 'kuehl'
let db=null,dbBereit=false,offen=false,geschrieben='',schreibt=false,uhr=0,speicherText='Stand wird geladen';
const KEY='vermessungsraum3d';
const merkt=()=>{try{localStorage.setItem(KEY,JSON.stringify({teile,klima,offen,zeit:Date.now()}))}catch{}};
let lokal=null;try{lokal=JSON.parse(localStorage.getItem(KEY))}catch{}
if(lokal){const a=saubere(lokal.teile);if(a){teile=a;klima=Kuehlung.sauber(lokal.klima);offen=!!lokal.offen}}
const abbild=()=>JSON.stringify(teile);
let vorher=abbild();
function fest(){const j=abbild();if(j==vorher)return;zur.push(vorher);if(zur.length>100)zur.shift();vorw=[];vorher=j;speichern();zeichne()}
function setze(j){teile=JSON.parse(j);vorher=j;if(wahl&&!teile.some(t=>t.id==wahl&&!t.aus)){wahl=null;if(ansicht=='teil')ansicht=null}zeichne();blatt()}
function schritt(von,nach){if(!von.length)return;nach.push(abbild());setze(von.pop());speichern()}
function speichern(){offen=true;merkt();clearTimeout(uhr);uhr=setTimeout(schreibe,600)}
async function schreibe(){if(!offen||!dbBereit||schreibt)return;schreibt=true;const j=abbild(),kj=JSON.stringify(klima);
 try{await db.doc('plan/aktuell').set({teile:JSON.parse(j),klima:JSON.parse(kj),zeit:Date.now()});geschrieben=j;speicherText='Gespeichert, auf Handy und PC derselbe Stand';if(abbild()==j&&JSON.stringify(klima)==kj){offen=false;merkt()}}
 catch(e){speicherText='Nur auf diesem Gerät gespeichert'}
 schreibt=false;const s=$('stand');if(s)s.textContent=speicherText;if(offen&&geschrieben==j)uhr=setTimeout(schreibe,300)}
(async()=>{const nur=()=>{if(!dbBereit){speicherText='Nur auf diesem Gerät gespeichert';const s=$('stand');if(s)s.textContent=speicherText}};const t=setTimeout(nur,10000);
 try{db=await window.claude?.use?.('db')}catch{}if(!db)return nur();
 db.doc('plan/aktuell').onSnapshot(s=>{if(s.metadata.fromCache||s.metadata.hasPendingWrites)return;clearTimeout(t);const erst=!dbBereit;dbBereit=true;const d=s.exists?s.data():null,fern=d&&saubere(d.teile);
  speicherText='Gespeichert, auf Handy und PC derselbe Stand';const st=$('stand');if(st)st.textContent=speicherText;
  if(offen){if(erst&&fern&&lokal?.offen&&lokal.zeit<(d.zeit||0)&&!zur.length){offen=false}else{if(erst&&fern){const f=JSON.stringify(fern);if(f!=abbild())zur.unshift(f)}schreibe();return}}
  if(fern&&!greift){const kf=Kuehlung.sauber(d.klima);if(JSON.stringify(kf)!=JSON.stringify(klima)){klima=kf;kuehlKnopf();if(ansicht=='kuehl')blatt();merkt()}const j=JSON.stringify(fern);if(j!=abbild()){setze(j);merkt()}}},()=>{dbBereit=false;nur()})})();

// ---------- Geometrie ----------
const ecken=e=>{const c=Math.cos(e.dreh*RAD),s=Math.sin(e.dreh*RAD);return[[1,1],[1,-1],[-1,-1],[-1,1]].map(([i,k])=>{const u=i*e.b/2,v=k*e.t/2;return[e.x+u*c+v*s,e.y-u*s+v*c]})};
const huelle=e=>{const p=ecken(e),x=p.map(q=>q[0]),y=p.map(q=>q[1]);return{x0:Math.min(...x),x1:Math.max(...x),y0:Math.min(...y),y1:Math.max(...y)}};
function schneidet(a,b){const P=ecken(a),Q=ecken(b);for(const d of[a.dreh,a.dreh+90,b.dreh,b.dreh+90]){const nx=Math.cos(d*RAD),ny=-Math.sin(d*RAD),f=p=>p[0]*nx+p[1]*ny,p=P.map(f),q=Q.map(f);if(Math.min(...p)>=Math.max(...q)-.004||Math.min(...q)>=Math.max(...p)-.004)return false}return true}
const drin=(e,x,y,r=0)=>{const c=Math.cos(e.dreh*RAD),s=Math.sin(e.dreh*RAD),dx=x-e.x,dy=y-e.y;const u=Math.max(0,Math.abs(dx*c-dy*s)-e.b/2),v=Math.max(0,Math.abs(dx*s+dy*c)-e.t/2);return r?u*u+v*v<r*r:u==0&&v==0};
const TUERWEG=[];for(let a=0;a<=105;a+=5)for(let r=.1;r<=TUER.breite;r+=.085)TUERWEG.push([TUER.band-r*Math.cos(a*RAD),r*Math.sin(a*RAD)]);
const imTuerweg=e=>TUERWEG.some(p=>drin(e,...p));
const sichtbar=()=>teile.filter(t=>!t.aus);
function probleme(e){const o=sichtbar().filter(t=>t.id!=e.id&&schneidet(e,t)).map(t=>t.n),r=[];if(o.length)r.push('Überschneidet sich mit '+o.join(' und '));if(imTuerweg(e))r.push('Die Hallentür geht nicht mehr ganz auf');if(hoehe(e)>RAUM.h)r.push('Höher als der Raum');const h=huelle(e);if(h.x0<-.004||h.y0<-.004||h.x1>L+.004||h.y1>B+.004)r.push('Passt so nicht in den Raum');return r}
const paare=()=>{const s=sichtbar(),r=[];s.forEach((a,i)=>s.slice(i+1).forEach(b=>{if(schneidet(a,b))r.push([a,b])}));return r};
function halten(e){const h=huelle(e),bx=h.x1-h.x0,by=h.y1-h.y0;e.x=bx>L?L/2:e.x+Math.max(0,-h.x0)-Math.max(0,h.x1-L);e.y=by>B?B/2:e.y+Math.max(0,-h.y0)-Math.max(0,h.y1-B)}
function einrasten(e){if(e.dreh%90)return;const h=huelle(e),n=sichtbar().filter(t=>t.id!=e.id).map(huelle);
 for(const[a,b,m,g]of[['x','y',L],['y','x',B]]){let best=.06;const kand=[0,m];for(const q of n)if(q[b+0]<h[b+1]+.3&&q[b+1]>h[b+0]-.3)kand.push(q[a+0],q[a+1]);for(const k of kand)for(const r of[h[a+0],h[a+1]])if(Math.abs(k-r)<Math.abs(best))best=k-r;if(best<.06)e[a]+=best}}
function abstaende(e){const h=huelle(e),r={l:h.x0,r:L-h.x1,o:h.y0,u:B-h.y1};for(const t of sichtbar()){if(t.id==e.id)continue;const q=huelle(t),qx=q.y0<h.y1-.01&&q.y1>h.y0+.01,qy=q.x0<h.x1-.01&&q.x1>h.x0+.01;
 if(qx){if(q.x1<=h.x0+.01)r.l=Math.min(r.l,h.x0-q.x1);if(q.x0>=h.x1-.01)r.r=Math.min(r.r,q.x0-h.x1)}if(qy){if(q.y1<=h.y0+.01)r.o=Math.min(r.o,h.y0-q.y1);if(q.y0>=h.y1-.01)r.u=Math.min(r.u,q.y0-h.y1)}}return[h,r]}

// ---------- Szene ----------
let rend;try{rend=new THREE.WebGLRenderer({antialias:true})}catch{$('warte').textContent='Dieses Gerät kann die 3D-Ansicht nicht anzeigen. Bitte in Chrome oder am PC öffnen.';throw new Error('WebGL fehlt')}
rend.setPixelRatio(Math.min(devicePixelRatio,2));rend.shadowMap.enabled=true;rend.shadowMap.type=THREE.PCFSoftShadowMap;rend.shadowMap.autoUpdate=false;$('warte').remove();box.append(rend.domElement);
const sz=new THREE.Scene(),cam=new THREE.PerspectiveCamera(60,1,.05,80);sz.background=new THREE.Color(0xaeb7bc);
sz.add(new THREE.HemisphereLight(0xffffff,0xdedcd8,.8));{const s=new THREE.DirectionalLight(0xffffff,.34);s.position.set(4,10,4.5);s.target.position.set(6,0,1.7);s.castShadow=true;s.shadow.mapSize.set(2048,2048);s.shadow.bias=-.0008;s.shadow.normalBias=.02;Object.assign(s.shadow.camera,{left:-8,right:8,top:6,bottom:-6,near:1,far:20});sz.add(s,s.target)}
const raum=raumBauen();sz.add(raum.g);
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
const weg=o=>{o.traverse(k=>{if(k.isSprite){k.material.map.dispose();k.material.dispose()}});o.parent?.remove(o)};
const art=e=>JSON.stringify([e.typ,e.k,e.n,e.b,e.t,e.h,e.g,e.pc,e.stuhl,e.holz,e.sp]);
function stelle(e){const g=karte.get(e.id);g.position.set(e.x,0,e.y);g.rotation.y=e.dreh*RAD}
function zeichne(){const da=new Set();for(const e of sichtbar()){da.add(e.id);let g=karte.get(e.id);if(!g||g.userData.art!=art(e)){if(g)weg(g);g=new THREE.Group();g.userData={id:e.id,art:art(e)};g.add(modell(e));const s=schild(e.n);s.position.y=hoehe(e)+.16;g.add(s);g.userData.schild=s;grup.add(g);karte.set(e.id,g)}stelle(e)}
 for(const[id,g]of karte)if(!da.has(id)){weg(g);karte.delete(id)}
 $('zurueck').disabled=!zur.length;$('vor').disabled=!vorw.length;markiere();kuehlKnopf();rend.shadowMap.needsUpdate=true;neu()}
// Teile, die ineinander liegen: rot im Raum und als Hinweis, bis sie wieder frei stehen
function konflikte(){const p=paare();rote.clear();for(const e of new Set(p.flat())){if(e.id==wahl)continue;const g=new THREE.Group(),h=hoehe(e);g.position.set(e.x,0,e.y);g.rotation.y=e.dreh*RAD;const f=new THREE.Mesh(WUERFEL,ROT),l=new THREE.LineSegments(KANTEN,ROTL);f.scale.set(e.b+.06,.012,e.t+.06);f.position.y=.012;l.scale.set(e.b+.02,h+.02,e.t+.02);l.position.y=h/2;l.renderOrder=8;g.add(f,l);rote.add(g)}
 const k=$('konflikt');k.hidden=!p.length;if(!p.length)return;const[a,b]=p[0];k.textContent=`Achtung: ${a.n} und ${b.n} liegen ineinander`+(p.length>1?`. Dazu ${p.length-1} weitere${p.length>2?' Stellen':' Stelle'}`:'');k.onclick=()=>waehle(wahl==a.id?b.id:a.id)}
function markiere(){konflikte();const e=teile.find(t=>t.id==wahl&&!t.aus);wg.visible=!!e;ring.visible=!!e&&modus=='oben';for(const k of[...linien.children,...winkel.children])weg(k);if(!e)return neu();
 const schlecht=probleme(e).length,f=schlecht?0xe0002d:0x0a6cff;rahmen.material.color.set(f);platte.material.color.set(f);const h=hoehe(e);wg.position.set(e.x,0,e.y);wg.rotation.y=e.dreh*RAD;rahmen.scale.set(e.b+.02,h+.02,e.t+.02);rahmen.position.y=h/2;platte.scale.set(e.b+.06,.012,e.t+.06);platte.position.y=.012;
 if(ring.visible){const R=radius(e),o=h+.03;ring.position.set(e.x,o,e.y);ring.rotation.y=e.dreh*RAD;reif.scale.set(R,R,1);griff.position.set(0,-R,0);if(greift?.ring){const s=schild(e.dreh+'°',1),w=e.dreh*RAD;s.position.set(e.x+Math.sin(w)*(R+.55),o,e.y+Math.cos(w)*(R+.55));winkel.add(s);groesse();return neu()}}
 const[q,a]=abstaende(e),mx=(q.x0+q.x1)/2,my=(q.y0+q.y1)/2;for(const[d,x,y,w,t]of[[a.l,q.x0-a.l/2,my,a.l,0],[a.r,q.x1+a.r/2,my,a.r,0],[a.o,mx,q.y0-a.o/2,0,a.o],[a.u,mx,q.y1+a.u/2,0,a.u]]){if(d<.03)continue;const k=new THREE.Mesh(WUERFEL,new THREE.MeshBasicMaterial({color:0x0a4fc0,depthTest:false,transparent:true}));k.renderOrder=7;k.scale.set(w||.025,.01,t||.025);k.position.set(x,.03,y);const s=schild(meter(d),1);let sx=x,sy=y;if(ring.visible){const R=radius(e),gx=e.x+Math.sin(e.dreh*RAD)*R,gy=e.y+Math.cos(e.dreh*RAD)*R;if(Math.hypot(sx-gx,sy-gy)<.75){const u=[gx-e.x,gy-e.y].map(v=>v/R);sx=gx+u[0]*.75;sy=gy+u[1]*.75}}s.position.set(sx,.06,sy);linien.add(k,s)}
 groesse();neu()}

// ---------- Kamera ----------
const mann={x:4.45,y:1.45,a:.16,n:-.13,h:1.65},flug={a:0,e:1.25,x:L/2,y:B/2,z:1};let modus='gehen',grenz=0;
if(eng())flug.a=Math.PI/2;
function abstand(){const as=cam.aspect,t=Math.tan(cam.fov/2*RAD),q=Math.abs(Math.cos(flug.a)),lx=L*q+B*(1-q)+.6,lz=B*q+L*(1-q)+1.2;return Math.max(lx/2/t/as,lz/2/t)*1.2/flug.z}
function kamera(){if(modus=='gehen'){cam.position.set(mann.x,mann.h,mann.y);const c=Math.cos(mann.n);cam.lookAt(mann.x+Math.cos(mann.a)*c,mann.h+Math.sin(mann.n),mann.y+Math.sin(mann.a)*c)}
 else{const d=abstand(),c=Math.cos(flug.e);cam.position.set(flug.x+d*Math.sin(flug.a)*c,d*Math.sin(flug.e),flug.y+d*Math.cos(flug.a)*c);cam.lookAt(flug.x,0,flug.y);ich.position.set(mann.x,1.2,mann.y);ich.rotation.y=-mann.a}}
const ruhig=matchMedia('(prefers-reduced-motion:reduce)');let fahrt=null,vonGehen=false;
function fahre(){fahrt=ruhig.matches?null:{p:cam.position.clone(),q:cam.quaternion.clone(),t:0}}
function zeigeVonOben(e){flug.e=1.5707;flug.a=box.clientWidth<box.clientHeight?Math.PI/2:0;flug.x=klemm(e.x,1,L-1);flug.y=klemm(e.y,.8,B-.8);flug.z=1;const d=hoehe(e)+(radius(e)+1.5)/Math.tan(cam.fov/2*RAD)/Math.min(1,cam.aspect);flug.z=klemm(abstand()/d,1,5)}
let ueber=null; // Übersicht, zu der „Fertig“ zurückführt
function zurueckGehen(){if(ueber&&modus=='oben'){fahre();Object.assign(flug,ueber);ueber=null;return neu()}ueber=null;if(!vonGehen||modus!='oben')return;vonGehen=false;setModus('gehen')}
function groesse(){const H=box.clientHeight,p=2*Math.tan(cam.fov/2*RAD)*(eng()?21:25)/H;sz.traverse(o=>{if(o.userData.schild===1)o.scale.set(o.userData.w*p,p,1)})}
function passen(){const w=box.clientWidth,h=box.clientHeight;if(!w||!h)return;rend.setSize(w,h);cam.aspect=w/h;cam.fov=modus=='gehen'?(w<h?76:60):42;cam.updateProjectionMatrix();groesse();neu()}
function setModus(m){if(m!=modus)fahre();modus=m;$('gehen').setAttribute('aria-pressed',m=='gehen');$('oben').setAttribute('aria-pressed',m=='oben');$('pad').hidden=m!='gehen';raum.decke.visible=raum.hoch.visible=m=='gehen';ich.visible=m!='gehen';ziel=null;tasten.clear();passen();markiere()}
let bildNr=0,alt=0;const neu=()=>{if(!bildNr)bildNr=requestAnimationFrame(bild)};

// ---------- Gehen ----------
const tasten=new Set();let ziel=null;
const besetzt=(x,y,r=.2)=>{if(y>=.0){if(x<r||x>L-r||y>B-r)return true;if(y<r&&!(x>TUER.band-TUER.breite+.12&&x<TUER.band-.12))return true}
 else{if(y<-3||x<-1||x>L+1)return true;if(y>-r-.05&&!(x>TUER.band-TUER.breite+.12&&x<TUER.band-.12))return true}
 return sichtbar().some(t=>drin(t,x,y,r))};
// Weite Schritte (Finger, Mausrad) in kleine teilen, sonst springt man durch Wände
function geh(dx,dy){const n=Math.ceil(Math.hypot(dx,dy)/.08)||1;let ok=false;for(let i=0;i<n;i++){if(!schrittchen(dx/n,dy/n))break;ok=true}return ok}
function schrittchen(dx,dy){const n=[mann.x+dx,mann.y+dy];const jetzt=besetzt(mann.x,mann.y);if(jetzt){mann.x=klemm(n[0],.05,L-.05);mann.y=klemm(n[1],-3,B-.05);return true}
 if(!besetzt(...n)){[mann.x,mann.y]=n;return true}if(Math.abs(dx)>1e-4&&!besetzt(n[0],mann.y)){mann.x=n[0];return true}if(Math.abs(dy)>1e-4&&!besetzt(mann.x,n[1])){mann.y=n[1];return true}return false}
function wegSuchen(zx,zy){const S=.1,X0=-1,Y0=-3,NX=Math.round((L+2)/S)+1,NY=Math.round((B+3)/S)+1,ix=v=>Math.round((v-X0)/S),iy=v=>Math.round((v-Y0)/S),frei=new Int8Array(NX*NY).fill(-1);
 const ok=(i,k)=>{if(i<0||k<0||i>=NX||k>=NY)return 0;const c=k*NX+i;if(frei[c]<0)frei[c]=besetzt(X0+i*S,Y0+k*S,.2)?0:1;return frei[c]};
 let s0=null,bd=9;for(let i=-4;i<=4;i++)for(let k=-4;k<=4;k++){const a=ix(mann.x)+i,b=iy(mann.y)+k,d=i*i+k*k;if(ok(a,b)&&(!s0||d<bd)){bd=d;s0=[a,b]}}if(!s0)return null;
 const vor=new Int32Array(NX*NY).fill(-1),q=[s0[1]*NX+s0[0]];vor[q[0]]=q[0];let best=q[0],b0=1e9;
 for(let p=0;p<q.length;p++){const c=q[p],i=c%NX,k=(c-i)/NX,d=Math.hypot(X0+i*S-zx,Y0+k*S-zy);if(d<b0-1e-9){b0=d;best=c}for(const[a,b]of[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]])if(ok(i+a,k+b)&&(!a||!b||ok(i+a,k)&&ok(i,k+b))){const m=(k+b)*NX+i+a;if(vor[m]<0){vor[m]=c;q.push(m)}}}
 const w=[];for(let c=best;;c=vor[c]){const i=c%NX;w.unshift([X0+i*S,Y0+(c-i)/NX*S]);if(vor[c]==c)break}
 const sicht=(a,b)=>{const n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.05);for(let i=1;i<=n;i++)if(besetzt(a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n,.2))return false;return true};
 const r=[];let von=[mann.x,mann.y];for(let i=0;i<w.length;){let j=w.length-1;while(j>i&&!sicht(von,w[j]))j--;r.push(w[j]);von=w[j];i=j+1}return r}
function bild(t){bildNr=0;const dt=Math.min(.05,(t-alt)/1000||.016);alt=t;let lauf=false;
 if(modus=='gehen'){let v=0,q=0,d=0;if(tasten.has('v'))v++;if(tasten.has('z'))v--;if(tasten.has('r'))q++;if(tasten.has('l'))q--;if(tasten.has('dr'))d++;if(tasten.has('dl'))d--;
  if(v||q||d){ziel=null;lauf=true;mann.a+=d*1.7*dt;const s=1.5*dt/(v&&q?1.414:1),c=Math.cos(mann.a),n=Math.sin(mann.a);if(v||q)geh((c*v-n*q)*s,(n*v+c*q)*s)}
  else if(ziel){lauf=true;const[p]=ziel.weg,dx=p[0]-mann.x,dy=p[1]-mann.y,w=Math.hypot(dx,dy),s=1.8*dt;if(ziel.dreht&&w>.15){let u=Math.atan2(dy,dx)-mann.a;u=Math.atan2(Math.sin(u),Math.cos(u));mann.a+=klemm(u,-2.6*dt,2.6*dt)}
   if(w<=s){mann.x=p[0];mann.y=p[1];ziel.weg.shift();if(!ziel.weg.length)ziel=null}else if(!geh(dx/w*s,dy/w*s))ziel=null}
  for(const g of karte.values()){const w=Math.hypot(g.position.x-mann.x,g.position.z-mann.y);g.userData.schild.visible=namen&&w<4.2&&w>.9}}
 else for(const[id,g]of karte)g.userData.schild.visible=namen&&id!=wahl;
 kamera();if(fahrt){fahrt.t=Math.min(1,fahrt.t+dt/.65);const k=fahrt.t,s=k*k*(3-2*k);cam.position.copy(fahrt.p.clone().lerp(cam.position,s));cam.quaternion.copy(fahrt.q.clone().slerp(cam.quaternion,s));if(k>=1)fahrt=null}
 rend.render(sz,cam);if(lauf||tasten.size||fahrt)neu();else alt=0}
let namen=true;

// ---------- Tippen, Ziehen, Umsehen ----------
const strahl=new THREE.Raycaster(),finger=new Map();let greift=null,start=null,zwei=null;
const richte=(x,y)=>strahl.setFromCamera(new THREE.Vector2(x/box.clientWidth*2-1,1-y/box.clientHeight*2),cam);
function trifft(x,y){richte(x,y);const o=[];grup.traverse(k=>{if(k.isMesh)o.push(k)});const h=strahl.intersectObjects(o)[0];if(!h)return null;let g=h.object;while(!g.userData.id)g=g.parent;return{id:g.userData.id,p:h.point,d:h.distance}}
const aufEbene=(x,y,h)=>{richte(x,y);const p=new THREE.Vector3();return strahl.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),-h),p)&&p.distanceTo(cam.position)<30?p:null};
const px=v=>{v.project(cam);return[(v.x+1)/2*box.clientWidth,(1-v.y)/2*box.clientHeight]};
function amRing(x,y){const e=teil();if(!e||!ring.visible)return null;const R=radius(e),o=hoehe(e)+.03,w=e.dreh*RAD,g=px(new THREE.Vector3(e.x+Math.sin(w)*R,o,e.y+Math.cos(w)*R));const p=aufEbene(x,y,o);if(!p)return null;const d=Math.hypot(p.x-e.x,p.z-e.y);
 let nah=Math.hypot(g[0]-x,g[1]-y)<32;if(!nah&&Math.abs(d-R)<.4&&d>0){const q=px(new THREE.Vector3(e.x+(p.x-e.x)/d*R,o,e.y+(p.z-e.y)/d*R));nah=Math.hypot(q[0]-x,q[1]-y)<14}
 return nah?{e,ring:1,o,x:e.x,y:e.y,dreh:e.dreh,w:Math.atan2(p.x-e.x,p.z-e.y)}:null}
box.addEventListener('contextmenu',e=>e.preventDefault());
box.addEventListener('pointerdown',e=>{box.focus({preventScroll:true});try{box.setPointerCapture(e.pointerId)}catch{}finger.set(e.pointerId,[e.clientX,e.clientY]);
 if(finger.size==2){if(greift)loslassen();fahrt=null;start=null;zwei=paar();return}if(finger.size>2)return;
 start={x:e.clientX,y:e.clientY,zeit:performance.now(),weit:false,rechts:e.button==2};if(fahrt)fahrt=null;const am=e.button!=2&&amRing(e.clientX,e.clientY);if(am){greift=am;start.treffer={id:wahl};markiere();return}const h=trifft(e.clientX,e.clientY);start.treffer=h;
 if(h&&h.id==wahl&&!start.rechts){const t=teile.find(k=>k.id==wahl);const ebene=modus=='oben'||h.p.y<mann.h-.45;const p=ebene&&aufEbene(e.clientX,e.clientY,h.p.y);greift={e:t,x:t.x,y:t.y,h:h.p.y,p,d:h.d,sx:e.clientX,sy:e.clientY}}});
const paar=()=>{const[a,b]=[...finger.values()];return{d:Math.hypot(a[0]-b[0],a[1]-b[1]),x:(a[0]+b[0])/2,y:(a[1]+b[1])/2}};
function schiebeBild(dx,dy){const k=2*abstand()*Math.tan(cam.fov/2*RAD)/box.clientHeight,c=Math.cos(flug.a),s=Math.sin(flug.a);flug.x=klemm(flug.x-(dx*c+dy*s)*k,0,L);flug.y=klemm(flug.y+(dx*s-dy*c)*k,0,B)}
box.addEventListener('pointermove',e=>{const f=finger.get(e.pointerId);if(!f){if(e.pointerType=='mouse')box.style.cursor=wahl&&amRing(e.clientX,e.clientY)?'grab':'';return}const dx=e.clientX-f[0],dy=e.clientY-f[1];finger.set(e.pointerId,[e.clientX,e.clientY]);
 if(finger.size==2&&zwei){const p=paar();if(modus=='oben'){flug.z=klemm(flug.z*p.d/zwei.d,.6,5);schiebeBild(p.x-zwei.x,p.y-zwei.y)}else{const s=(p.d-zwei.d)*.008;geh(Math.cos(mann.a)*s,Math.sin(mann.a)*s)}zwei=p;return neu()}
 if(!start)return;if(!start.weit&&Math.hypot(e.clientX-start.x,e.clientY-start.y)<7)return;start.weit=true;
 if(greift?.ring){const g=greift,p=aufEbene(e.clientX,e.clientY,g.o);if(!p)return;let w=Math.round(g.dreh+(Math.atan2(p.x-g.x,p.z-g.y)-g.w)/RAD);const f=Math.round(w/45)*45;if(Math.abs(w-f)<=3)w=f;g.e.dreh=((w%360)+360)%360;g.e.x=g.x;g.e.y=g.y;halten(g.e);stelle(g.e);markiere();warnung();rend.shadowMap.needsUpdate=true;return neu()}
 if(greift){const g=greift;let nx,ny;if(g.p){const p=aufEbene(e.clientX,e.clientY,g.h);if(!p)return;nx=g.x+p.x-g.p.x;ny=g.y+p.z-g.p.z}else{const k=2*g.d*Math.tan(cam.fov/2*RAD)/box.clientHeight,u=(e.clientX-g.sx)*k,v=-(e.clientY-g.sy)*k*2,c=Math.cos(mann.a),s=Math.sin(mann.a);nx=g.x+c*v-s*u;ny=g.y+s*v+c*u}
  g.e.x=klemm(nx,-2,L+2);g.e.y=klemm(ny,-2,B+2);halten(g.e);einrasten(g.e);g.e.x=rund(g.e.x*10)/10;g.e.y=rund(g.e.y*10)/10;halten(g.e);stelle(g.e);markiere();warnung();rend.shadowMap.needsUpdate=true;return neu()}
 if(modus=='gehen'){const k=cam.fov*RAD/box.clientHeight;mann.a-=dx*k*1.15;mann.n=klemm(mann.n+dy*k,-1.35,1.2);if(ziel)ziel.dreht=false}
 else if(start.rechts||e.shiftKey)schiebeBild(dx,dy);else{flug.a-=dx*.006;flug.e=klemm(flug.e+dy*.005,.2,1.5707)}neu()});
function loslassen(){if(!greift)return;const e=greift.e;greift=null;fest();blatt();markiere();
 if(modus=='oben'){const[x,y]=px(new THREE.Vector3(e.x,.5,e.y)),w=box.clientWidth,h=box.clientHeight;if(x<w*.15||x>w*.85||y<h*.18||y>h*.85){fahre();flug.x=klemm(e.x,1,L-1);flug.y=klemm(e.y,.8,B-.8);neu()}}}
function ende(e){if(!finger.delete(e.pointerId))return;zwei=null;const s=start;if(!s)return;start=null;if(greift&&s.weit)return loslassen();if(greift){greift=null;markiere()}if(e.type!='pointerup'||s.weit||s.rechts||performance.now()-s.zeit>700)return;
 if(s.treffer){if(s.treffer.id!=wahl)waehle(s.treffer.id);return}if(wahl||ansicht)return schliesse();
 if(modus=='gehen'){const p=aufEbene(e.clientX,e.clientY,0);if(p){const w=wegSuchen(p.x,p.z);if(w&&w.length){ziel={weg:w,dreht:true};neu()}}}}
box.addEventListener('pointerup',ende);box.addEventListener('pointercancel',ende);
box.addEventListener('wheel',e=>{e.preventDefault();if(modus=='oben')flug.z=klemm(flug.z*Math.exp(-e.deltaY*.0012),.6,5);else{const s=-klemm(e.deltaY,-120,120)*.003;geh(Math.cos(mann.a)*s,Math.sin(mann.a)*s)}neu()},{passive:false});
for(const b of $('pad').children){const t=b.dataset.t;b.onpointerdown=e=>{e.preventDefault();try{b.setPointerCapture(e.pointerId)}catch{}tasten.add(t);b.classList.add('an');neu()};b.onpointerup=b.onpointercancel=b.onlostpointercapture=()=>{tasten.delete(t);b.classList.remove('an')};b.oncontextmenu=e=>e.preventDefault();b.onclick=e=>{if(e.detail)return;tasten.add(t);neu();setTimeout(()=>tasten.delete(t),250)}}
const TASTE={ArrowUp:'v',ArrowDown:'z',ArrowLeft:'dl',ArrowRight:'dr',KeyW:'v',KeyS:'z',KeyA:'l',KeyD:'r',KeyQ:'dl',KeyE:'dr'};
addEventListener('keydown',e=>{if(!$('plan').hidden){if(e.key=='Escape')schliessePlan();return}if(/INPUT|SELECT/.test(e.target.tagName)){if(e.key=='Enter')e.target.blur();return}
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
function platz(e,zx,zy){const o=sichtbar(),k=[];for(let x=.1;x<L;x+=.1)for(let y=.1;y<B;y+=.1)k.push([Math.hypot(x-zx,y-zy),x,y]);k.sort((a,b)=>a[0]-b[0]);
 const probe=d=>{const p={...e,dreh:d};for(const[w,x,y]of k){p.x=x;p.y=y;halten(p);if(Math.hypot(p.x-x,p.y-y)>.25)continue;if(o.some(t=>schneidet(p,t))||imTuerweg(p)||modus=='gehen'&&drin(p,mann.x,mann.y,.35))continue;return{x:rund(p.x),y:rund(p.y),dreh:d,w}}};
 const r=[probe(e.dreh),probe((e.dreh+90)%360)].filter(Boolean).sort((a,b)=>a.w-b.w)[0];if(r){delete r.w;Object.assign(e,r);return true}e.x=zx;e.y=zy;halten(e);return false}
function dazu(v){const e=sauber({...v,id:'t'+Date.now().toString(36)+Math.random().toString(36).slice(2,6),x:1,y:1,dreh:v.dreh??0});const n=e.n;let i=2;while(teile.some(t=>t.n==e.n))e.n=n.replace(/ \d+$/,'')+' '+i++;
 const z=v.x!=null?[v.x,v.y]:modus=='gehen'?[klemm(mann.x+Math.cos(mann.a)*2,0,L),klemm(mann.y+Math.sin(mann.a)*2,0,B)]:[flug.x,flug.y];const frei=platz(e,...z);teile.push(e);fest();waehle(e.id);
 if(modus=='gehen'){const dx=e.x-mann.x,dy=e.y-mann.y;mann.a=Math.atan2(dy,dx);mann.n=-klemm(.9/Math.max(.8,Math.hypot(dx,dy)),.1,.6)}const heiz=Kuehlung.abwaerme(e)[0];melde(frei?e.n+' steht im Raum. '+(heiz?`Es gibt bis ${heiz} W Wärme ab, der Raum braucht jetzt ${Kuehlung.kw(Kuehlung.rechne(teile,klima).leistung*1000)} kW Kühlung.`:'Zieh es an seinen Platz.'):'Für '+e.n+' ist kein freier Platz da. Schieb es selbst hin.');neu()}
function kuehlKnopf(){$('kuehl').textContent=`Kühlung ${Kuehlung.kw(Kuehlung.rechne(teile,klima).leistung*1000)} kW`}
function stelleKlima(k,v){klima=Kuehlung.sauber({...klima,[k]:v});speichern();kuehlKnopf();blatt()}
function kuehlBlatt(b){const r=Kuehlung.rechne(teile,klima),K=Kuehlung.kw,da=sichtbar().filter(t=>Kuehlung.abwaerme(t)[0]).sort((x,y)=>Kuehlung.abwaerme(y)[0]-Kuehlung.abwaerme(x)[0]);
 b.append(el('div',{className:'grad',role:'group',ariaLabel:'Raumtemperatur'},...[20,21,22,23].map(g=>el('button',{ariaPressed:String(klima.soll==g),onclick:()=>stelleKlima('soll',g)},g+' °C'))),
  el('p',{className:'gross'},K(r.leistung*1000)+' kW'),el('p',{style:'margin:0'},`Kühlleistung braucht der Raum, um bei ${klima.halle.toLocaleString('de-DE')} °C in der Halle ${klima.soll} °C zu halten.`),
  el('p',{className:'klein'},`Darin stecken 15 % Reserve. Bei zwei Deckengeräten sind das je ${K(r.leistung*500)} kW. Im üblichen Betrieb fallen etwa ${K(r.normal)} kW an.`),
  ...Kuehlung.grenzen(teile,klima.soll).map(t=>el('p',{className:'warn'},t)));
 const top=Math.max(...r.zeilen.map(z=>Math.abs(z[1])),1);b.append(el('h3',{},'Woher die Wärme kommt'),...r.zeilen.map(([n,w])=>el('div',{className:'last'},el('span',{},n),el('b',{},K(w)+' kW'),el('i',{style:`width:${Math.max(0,w)/top*100}%`}))));
 const f=(k,t,w)=>el('label',{},t,el('input',{id:'k-'+k,inputMode:'decimal',value:String(w).replace('.',','),onchange(){const v=this.value.trim().replace(',','.');stelleKlima(k,k=='personen'&&v===''?null:Number.isFinite(+v)&&v!==''?+v:klima[k])}}));
 b.append(el('h3',{},'Anpassen'),el('div',{className:'masse',style:'grid-template-columns:1fr 1fr'},f('halle','Halle im Sommer °C',klima.halle),f('personen','Personen',r.pers),f('licht','Beleuchtung W',klima.licht),f('wechsel','Luftwechsel je Stunde',klima.wechsel)),
  el('h3',{},'Geräte'),el('ul',{},...da.map(e=>el('li',{},el('button',{onclick:()=>{massOffen=true;waehle(e.id)}},e.n),el('button',{ariaLabel:'Abwärme ändern: '+e.n,onclick:()=>{massOffen=true;waehle(e.id)}},(Kuehlung.belegt(e)?'':'ca. ')+Kuehlung.abwaerme(e)[0].toLocaleString('de-DE')+' W')))),
  el('p',{className:'klein'},'Überschlag, keine Berechnung nach VDI 2078. Werte mit „ca.“ sind angenommen, die anderen kommen vom Hersteller oder von dir. Beim O-Inspect ist es das Datenblatt vom Nachfolger. Angenommen sind auch Beleuchtung, Luftwechsel, Hallentemperatur und der Wärmedurchgang der Wände. Sonne auf den Raum ist nicht enthalten.'),
  el('p',{className:'klein'},'Zeiss erlaubt höchstens 1 Grad Schwankung je Stunde. Das Gerät muss dafür stufenlos regeln und darf nicht auf die Maschinen blasen.'))}
function warnung(){const w=$('warn'),e=teil();if(w&&e){const p=probleme(e);w.textContent=p.join('. ');w.hidden=!p.length}}
function blatt(){const b=$('blatt'),alt=b.dataset.a,roll=b.scrollTop;b.dataset.a=ansicht||'';b.hidden=!ansicht;b.className=ansicht=='teil'?'wahlblatt':'';document.body.className=ansicht=='teil'?'gewaehlt':ansicht?'liste':'';b.replaceChildren();
 const zu=el('button',{ariaLabel:'Schließen',title:'Schließen',onclick:schliesse});zu.innerHTML='<svg viewBox="0 0 24 24"><path d="m5 5 14 14M19 5 5 19"/></svg>';
 const kopf=t=>b.append(el('div',{className:'zeile'},el('h2',{},t),ansicht=='teil'?el('button',{className:'voll',onclick:schliesse},'Fertig'):zu));
 if(ansicht=='teil'){const e=teil();if(!e)return schliesse();kopf(e.n);b.append(el('p',{id:'warn',className:'warn'}),el('div',{className:'knoepfe'},
   el('button',{onclick:()=>drehe(90)},'90° drehen'),el('button',{onclick:()=>dazu({...e})},'Kopieren'),el('button',{onclick:()=>blende(e.id)},'Ausblenden'),el('button',{onclick:()=>entferne(e.id)},'Entfernen')));
  const m=el('button',{style:'width:100%;margin-top:6px;background:var(--grau)',ariaExpanded:String(massOffen),onclick:()=>{massOffen=!massOffen;blatt()}},massOffen?'Weniger anzeigen':'Name, Maße und Platz ändern');b.append(m);
  if(massOffen){const h=huelle(e),f=(id,t,w,tu)=>el('label',{},t,el('input',{id:'f-'+id,inputMode:'decimal',value:w,onchange(){const v=parseFloat(this.value.replace(',','.'));if(Number.isFinite(v)){tu(v);const s=sauber(e);if(s)Object.assign(e,s);halten(e);fest()}blatt()}}));
   const x=el('div',{className:'masse'},el('label',{className:'breit'},'Name',el('input',{id:'f-n',maxLength:40,value:e.n,onchange(){e.n=this.value.trim()||e.n;fest();blatt()}})),
    f('b','Breite cm',cm(e.b),v=>e.b=v/100),f('t','Tiefe cm',cm(e.t),v=>e.t=v/100),f('h',e.typ=='tisch'?'Tischhöhe cm':'Höhe cm',cm(e.h),v=>e.h=v/100),
    f('x','Bürowand cm',cm(h.x0),v=>e.x+=v/100-h.x0),f('y','Hallenwand cm',cm(h.y0),v=>e.y+=v/100-h.y0),f('d','Winkel Grad',e.dreh,v=>e.dreh=(Math.round(v)%360+360)%360),el('label',{className:'breit'},'Abwärme in Watt',el('input',{id:'f-w',inputMode:'numeric',value:Kuehlung.abwaerme(e)[0],onchange(){const v=parseFloat(this.value.replace(',','.'));if(Number.isFinite(v)&&v>=0)e.w=Math.min(50000,Math.round(v));else delete e.w;fest();blatt()}})));
   if(e.typ=='tisch'){const s=el('select',{id:'f-g',onchange(){if(this.value)e.g=this.value;else delete e.g;fest();blatt()}},...Object.entries(GERAETE).map(([k,n])=>el('option',{value:k,selected:(e.g||'')==k},n)));x.append(el('label',{className:'breit'},'Auf dem Tisch',s));
    const u=(k,a,z)=>el('button',{style:'background:var(--grau)',onclick(){if(e[k])delete e[k];else e[k]=1;fest();blatt()}},e[k]?a:z);x.append(el('div',{className:'knoepfe breit',style:'margin:0;grid-template-columns:1fr 1fr'},u('pc','Bildschirm weg','Bildschirm dazu'),u('stuhl','Stuhl weg','Stuhl dazu'),...(e.g?[u('sp','Gerät links/rechts tauschen','Gerät links/rechts tauschen')]:[])))}
   b.append(x)}warnung()}
 if(ansicht=='kuehl'){kopf('Kühlung');kuehlBlatt(b)}
 if(ansicht=='teile'){kopf('Teile im Raum');b.append(el('p',{id:'stand',className:'klein'},speicherText));b.append(el('ul',{},...teile.map(e=>el('li',{className:e.aus?'aus':''},el('button',{onclick:()=>{if(e.aus)return blende(e.id);waehle(e.id);if(modus=='gehen'){const w=wegSuchen(e.x+Math.sin(e.dreh*RAD)*(e.t/2+1.1),e.y+Math.cos(e.dreh*RAD)*(e.t/2+1.1));if(w&&w.length){[mann.x,mann.y]=w.at(-1)}mann.a=Math.atan2(e.y-mann.y,e.x-mann.x);mann.n=-.28;neu()}}},e.n),el('button',{onclick:()=>blende(e.id),ariaLabel:(e.aus?'Einblenden: ':'Ausblenden: ')+e.n},e.aus?'Einblenden':'Ausblenden'),el('button',{onclick:()=>entferne(e.id),ariaLabel:'Entfernen: '+e.n},'Entfernen')))),
  el('div',{className:'knoepfe'},el('button',{onclick(){namen=!namen;neu();blatt()}},namen?'Namen ausblenden':'Namen einblenden'),el('button',{onclick(){teile=saubere(AUSGANG);wahl=null;fest();blatt();melde('Der Ausgangsplan steht wieder. Oben mit dem Pfeil holst du deinen Stand zurück.')}},'Ausgangsplan')))}
 if(alt==b.dataset.a)b.scrollTop=roll;unten()}
function unten(){const b=$('blatt');document.body.style.setProperty('--b',!b.hidden&&eng()?b.offsetHeight+'px':'0px')}
new ResizeObserver(unten).observe($('blatt'));
$('zurueck').onclick=()=>schritt(zur,vorw);$('vor').onclick=()=>schritt(vorw,zur);$('gehen').onclick=()=>{vonGehen=false;ueber=null;setModus('gehen')};$('oben').onclick=()=>{vonGehen=false;ueber=null;if(modus=='oben'){fahre();flug.e=1.5707;flug.a=innerWidth<innerHeight?Math.PI/2:0;flug.x=L/2;flug.y=B/2;flug.z=1;neu()}else{flug.e=1.25;flug.a=innerWidth<innerHeight?Math.PI/2:0;flug.x=L/2;flug.y=B/2;flug.z=1;setModus('oben')}};
$('neu').onclick=oeffneDb;$('kuehl').onclick=()=>{wahl=null;markiere();ansicht=ansicht=='kuehl'?null:'kuehl';blatt()};$('teile').onclick=()=>{wahl=null;markiere();ansicht=ansicht=='teile'?null:'teile';blatt()};
// ---------- Gerätedatenbank ----------
const EIGEN={typ:'kasten',n:'Neues Gerät',b:1,t:1,h:1.5},glatt=s=>s.toLowerCase().replace(/ß/g,'ss').replace(/ae/g,'ä').replace(/oe/g,'ö').replace(/ue/g,'ü').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const zahlen=v=>[v.b,v.t,v.h].map(x=>(Math.round(x*1000)/10).toLocaleString('de-DE')).join('\u00a0× ')+'\u00a0cm';
let gruppe='',karten=null,bildUhr=0;
// Kleine Bilder aus denselben 3D-Formen, erst beim ersten Öffnen und Stück für Stück gemacht
function bilder(){let r;try{r=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true})}catch{return}r.setSize(300,210,false);const s=new THREE.Scene(),c=new THREE.PerspectiveCamera(28,300/210,.05,40),l=new THREE.DirectionalLight(0xffffff,.75);l.position.set(2,4,3);s.add(new THREE.HemisphereLight(0xffffff,0xb8bec4,.72),l);
 const los=karten.slice();const mach=()=>{const t=performance.now();do{const k=los.shift();if(!k){r.dispose();r.forceContextLoss();return}const v=k.v,g=new THREE.Group();if(v.auf)forme(g,v.k,v.b,v.t,v.h);else g.add(modell(teilAus(v)));s.add(g);
  const q=new THREE.Box3().setFromObject(g),m=q.getCenter(new THREE.Vector3()),R=q.getSize(new THREE.Vector3()).length()/2,d=R/Math.sin(14*RAD)*1.02;c.position.set(m.x+d*.5,m.y+d*.38,m.z+d*.78);c.lookAt(m);r.render(s,c);k.img.src=r.domElement.toDataURL('image/webp',.85);s.remove(g)}while(performance.now()-t<12);bildUhr=setTimeout(mach,0)};mach()}
function baueDb(){karten=[];for(const[g,l]of GRUPPEN)for(const v of l){const w=Kuehlung.abwaerme({...teilAus(v),pc:0})[0],hoch=v.h>RAUM.h,img=el('img',{alt:'',width:300,height:210}),t=v.auf?teilAus(v):null;
  const k=el('button',{className:'karte',onclick:()=>{schliesseDb();dazu(teilAus(v))}},img,el('b',{},v.n),el('span',{},v.s+(t?`. Kommt mit Tisch ${cm(t.b)} × ${cm(t.t)} cm`:'')),el('small',{},(v.typ=='tisch'?'Tisch ':'')+(v.q?.includes('m')||v.typ=='tisch'||v.typ&&!v.q?'':'ca. ')+zahlen(v)+(w?`, ${v.q?.includes('w')?'':'ca. '}${w.toLocaleString('de-DE')}\u00a0W`:'')),...(hoch?[el('em',{},'Zu hoch für den Raum (2,70 m)')]:[]));
  karten.push({v,g,k,img,such:glatt([g,v.n,v.s].join(' '))})}
 $('dbchips').append(...['',...GRUPPEN.map(g=>g[0])].map(g=>el('button',{onclick(){gruppe=g;filter();$('dbliste').scrollTop=0}},g||'Alle')));bilder()}
function filter(){const w=glatt($('dbsuche').value.trim()).split(/\s+/).filter(Boolean),li=$('dbliste');[...$('dbchips').children].forEach(c=>c.setAttribute('aria-pressed',String(c.textContent==(gruppe||'Alle'))));li.replaceChildren();let zahl=0;
 for(const[g]of GRUPPEN){if(gruppe&&g!=gruppe)continue;const t=karten.filter(k=>k.g==g&&w.every(x=>k.such.includes(x)));if(!t.length)continue;zahl+=t.length;li.append(el('h3',{},g),el('div',{className:'karten'},...t.map(k=>k.k)))}
 const s=$('dbsuche').value.trim().slice(0,40);if(!zahl)li.append(el('p',{},gruppe&&karten.some(k=>w.every(x=>k.such.includes(x)))?`In „${gruppe}“ gibt es dazu nichts, unter „Alle“ schon.`:'Das steht noch nicht in der Datenbank. Du kannst es als eigenes Gerät anlegen und Maße und Watt eintragen.'));
 $('dbeigen').textContent=s&&!zahl?`„${s}“ als eigenes Gerät anlegen`:'Eigenes Gerät anlegen';$('dbzahl').textContent=zahl==1?'1 Eintrag':zahl+' Einträge'}
function oeffneDb(){wahl=null;ansicht=null;markiere();blatt();if(!karten)baueDb();$('dbsuche').value='';gruppe='';$('db').hidden=false;filter();$('dbliste').scrollTop=0;if(matchMedia('(pointer:fine)').matches)$('dbsuche').focus()}
function schliesseDb(){$('db').hidden=true;box.focus({preventScroll:true})}
$('dbsuche').oninput=()=>{filter();$('dbliste').scrollTop=0};$('dbzu').onclick=schliesseDb;$('db').addEventListener('keydown',e=>{e.stopPropagation();if(e.key=='Escape')schliesseDb()});$('db').onclick=e=>{if(e.target==$('db'))schliesseDb()};
$('dbeigen').onclick=()=>{const s=$('dbsuche').value.trim().slice(0,40),leer=!$('dbliste').querySelector('.karte');schliesseDb();massOffen=true;dazu({...EIGEN,...(s&&leer?{n:s}:{})})};
// ---------- Lageplan ----------
let laden=null;(async()=>{try{laden=await window.claude?.use?.('downloads')}catch{}})();const eigenstaendig=!window.claude;let planSeiten=null;
function oeffnePlan(){planSeiten=Lageplan.zeichne(teile,{huelle,ecken,schneidet,kuehlung:`Kühlbedarf: ${Kuehlung.kw(Kuehlung.rechne(teile,klima).leistung*1000)} kW für ${klima.soll} °C im Raum bei ${klima.halle.toLocaleString('de-DE')} °C in der Halle, mit 15 % Reserve. Überschlag, keine Berechnung nach VDI 2078.`});$('seiten').innerHTML=planSeiten.map(Lageplan.svg).join('');$('drucken').hidden=!eigenstaendig;$('planinfo').textContent='';$('plan').hidden=false;$('planzu').focus()}
function schliessePlan(){$('plan').hidden=true;box.focus({preventScroll:true})}
async function sichere(){const d=new Date(),p=v=>String(v).padStart(2,'0'),name=`Lageplan-Vermessungsraum-${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}.pdf`,b=Lageplan.pdf(planSeiten),i=$('planinfo');
 if(eigenstaendig){const u=URL.createObjectURL(b);el('a',{href:u,download:name}).click();setTimeout(()=>URL.revokeObjectURL(u),60000);i.textContent='Das PDF liegt bei deinen Downloads.';return}
 if(!laden){i.textContent='Über den geteilten Link lässt sich kein PDF speichern. Das geht mit der Datei Vermessungsraum-3D.html.';return}
 try{await laden.save({filename:name,data:b});i.textContent='PDF gespeichert. Zum Drucken öffnen und 100 % wählen.'}catch(e){i.textContent=e.code=='declined'?'Nicht gespeichert.':e.code=='rate_limited'?'Bitte kurz warten und noch einmal tippen.':'Diese App kann das PDF nicht speichern. Öffne den Link in Chrome am PC.'}}
$('lageplan').onclick=oeffnePlan;$('planzu').onclick=schliessePlan;$('planpdf').onclick=sichere;$('drucken').onclick=()=>print();
addEventListener('resize',unten);new ResizeObserver(passen).observe(box);
setModus('gehen');zeichne();groesse();melde('Boden antippen und hingehen, wischen und umsehen. Ein Teil antippen, dann ziehen oder am Ring drehen.');
document.fonts?.ready.then(()=>{for(const g of karte.values())g.userData.art='';zeichne();groesse();neu()});
window.pruefung={geh,teile:()=>teile,mann,flug,probleme,karte,cam,wahl:()=>wahl,modus:()=>modus,flug,zeichne};
}
