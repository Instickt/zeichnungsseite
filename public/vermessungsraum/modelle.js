// Baut die Teile aus einfachen Körpern. Mitte des Teils = 0/0, Bedienseite zeigt nach +z.
const MAT={};
const stoff=(c,o=1)=>MAT[c+'/'+o]||(MAT[c+'/'+o]=new THREE.MeshLambertMaterial({color:c,transparent:o<1,opacity:o,depthWrite:o>=1}));
const WUERFEL=new THREE.BoxGeometry(1,1,1),ROHR=new THREE.CylinderGeometry(1,1,1,20),KUGEL=new THREE.SphereGeometry(1,20,14);
function koerper(geo,gr,x,y,z,w,h,d,m){const k=new THREE.Mesh(geo,typeof m=='number'?stoff(m):m);k.position.set(x,y+h/2,z);k.scale.set(w,h,d);k.castShadow=!k.material.transparent;k.receiveShadow=true;gr.add(k);return k}
const kiste=(gr,...a)=>koerper(WUERFEL,gr,...a), rohr=(gr,x,y,z,r,h,m)=>koerper(ROHR,gr,x,y,z,r,h,r,m);
// Fasst gleiche Körper zu je einem Zeichenauftrag zusammen. So bleiben große Hallen und volle Räume flüssig
function buendeln(g){g.updateMatrixWorld(true);const um=new THREE.Matrix4().copy(g.matrixWorld).invert(),z=new Map(),n=new THREE.Group();g.traverse(k=>{if(!k.isMesh)return;const i=k.geometry.uuid+k.material.uuid+k.castShadow;let l=z.get(i);if(!l)z.set(i,l=[]);l.push(k)});
 for(const l of z.values()){const k=l[0],m=new THREE.InstancedMesh(k.geometry,k.material,l.length);l.forEach((q,i)=>m.setMatrixAt(i,new THREE.Matrix4().multiplyMatrices(um,q.matrixWorld)));m.castShadow=k.castShadow;m.receiveShadow=k.receiveShadow;m.renderOrder=k.renderOrder;m.frustumCulled=false;n.add(m)}return n}
const freigeben=o=>o.traverse(k=>{if(k.isInstancedMesh)k.dispose()});
// Mitarbeiter mit Gelenken, Blick nach -z. stellung(m,art,t,kiste) setzt die Haltung: 'sitzt', 'arbeitet', 'geht'
function arbeiter(i){const g=new THREE.Group(),hemd=[0x2b5a8f,0x4a5257,0x1f6b52,0x8a3b2c][i%4],hose=0x2a3442,haut=[0xe0b594,0xc98f68,0xf0cdb0][i%3],haar=[0x4a3526,0x1f1a17,0xa67c48,0x6d6a66][(i*7)%4],leib=new THREE.Group(),beine=[],arme=[],zu=(o,x,y,z)=>{const n=new THREE.Group();n.position.set(x,y,z);o.add(n);return n};g.add(leib);
 for(const x of[-.1,.1]){const h=zu(leib,x,.88,0);rohr(h,0,-.43,0,.078,.45,hose);const k=zu(h,0,-.42,0);rohr(k,0,-.4,0,.062,.42,hose);kiste(k,0,-.46,-.05,.1,.07,.27,0x1c1c1e);beine.push([h,k])}
 koerper(ROHR,leib,0,.84,0,.19,.6,.13,hemd);for(const x of[-.225,.225]){const h=zu(leib,x,1.38,0);rohr(h,0,-.3,0,.05,.32,hemd);const k=zu(h,0,-.28,0);rohr(k,0,-.28,0,.04,.29,haut);arme.push([h,k])}
 rohr(leib,0,1.42,0,.05,.1,haut);koerper(KUGEL,leib,0,0,0,.1,.13,.115,haut).position.y=1.62;koerper(KUGEL,leib,0,0,.018,.108,.125,.118,haar).position.y=1.675;
 const last=zu(leib,0,1.02,-.4);kiste(last,0,0,0,.36,.2,.26,F.kiste);const s=koerper(ROHR,g,0,.012,0,.26,.004,.22,0x000000);s.material=stoff(0x15181b,.28);g.traverse(k=>{k.castShadow=false});return{g,leib,beine,arme,last}}
function stellung(m,art,t,kiste){const s=Math.sin(t*6.2),[l,r]=m.beine,[a,b]=m.arme;m.last.scale.setScalar(kiste?1:.0001);m.leib.position.y=art=='sitzt'?-.38:art=='geht'?Math.abs(s)*.025-.02:0;m.leib.rotation.x=art=='arbeitet'?-.1:0;
 if(art=='sitzt'){for(const q of[l,r]){q[0].rotation.x=1.5;q[1].rotation.x=-1.45}}else if(art=='geht'){l[0].rotation.x=s*.5;r[0].rotation.x=-s*.5;l[1].rotation.x=-Math.max(0,-s)*.7;r[1].rotation.x=-Math.max(0,s)*.7}else for(const q of[l,r])q[0].rotation.x=q[1].rotation.x=0;
 if(kiste){for(const q of[a,b]){q[0].rotation.x=.35;q[1].rotation.x=1.15}}else if(art=='geht'){a[0].rotation.x=-s*.45;b[0].rotation.x=s*.45;a[1].rotation.x=b[1].rotation.x=.25}else{const u=Math.sin(t*2.1),v=Math.sin(t*1.3+1);a[0].rotation.x=.55+u*.08;b[0].rotation.x=.55+v*.1;a[1].rotation.x=.95+v*.14;b[1].rotation.x=.95-u*.14}}
const F={weiss:0xf4f4f1,creme:0xeceae2,dunkel:0x24282c,stahl:0x9ba1a6,schwarz:0x15181b,blau:0x1d3f8f,holz:0xb9794c,kiste:0x2f8fc0};
function bildschirm(g,x,y,z,b=.54){kiste(g,x,y,z,.24,.015,.18,F.schwarz);kiste(g,x,y,z-.03,.05,.16,.03,F.schwarz);kiste(g,x,y+.12,z,b,.33,.03,F.schwarz);kiste(g,x,y+.135,z+.017,b-.03,.3,.002,0x34495c)}
function stuhl(g,z){const s=new THREE.Group();s.position.set(0,0,z);g.add(s);for(let i=0;i<5;i++){const a=i*1.2566,k=kiste(s,Math.cos(a)*.15,.05,Math.sin(a)*.15,.3,.03,.045,F.stahl);k.rotation.y=-a}
 rohr(s,0,.06,0,.03,.38,F.stahl);kiste(s,0,.44,0,.48,.08,.46,F.dunkel);const l=kiste(s,0,.56,.24,.44,.58,.05,F.dunkel);l.rotation.x=.12;for(const x of[-.27,.27]){kiste(s,x,.66,.02,.05,.03,.26,F.dunkel);kiste(s,x,.46,.06,.03,.2,.03,F.stahl)}}
const GH={key:.95,mm1:.95,form:1.18,insp:.47};
const BAU={
tisch(g,e){const {b,t,h}=e,s=e.sp?-1:1,bein=e.holz?0xdfe2e2:F.dunkel;
 kiste(g,0,h-.04,0,b,.04,t,e.holz?F.holz:F.weiss);
 if(e.holz||b<1.1)for(const x of[-1,1]){for(const z of[-1,1])kiste(g,x*(b/2-.06),0,z*(t/2-.06),.06,h-.04,.06,bein);kiste(g,x*(b/2-.06),h-.14,0,.05,.08,t-.16,bein)}
 else for(const x of[-1,1]){kiste(g,x*(b/2-.16),0,0,.08,.05,t-.08,bein);kiste(g,x*(b/2-.16),.05,-.04,.07,h-.09,.09,bein)}
 let px=0;
 if(e.g){const G=new THREE.Group();const W=DB[e.g]?.b??{key:.9,mm1:.9,form:1,insp:.3}[e.g];G.position.set(s*(-b/2+W/2+.05),h,0);px=b<1.1?s*(b/2-.27):s*(b/2-.32);g.add(G);
  if(DB[e.g])forme(G,e.g,DB[e.g].b,DB[e.g].t,DB[e.g].h);
  if(e.g=='key'){kiste(G,0,0,-.03,.9,.14,.7,0xf0f0ee);kiste(G,0,.14,.08,.42,.03,.42,F.dunkel);kiste(G,0,.17,.08,.3,.01,.3,0xcfe6f2);kiste(G,0,.14,-.27,.34,.78,.2,0xf0f0ee);kiste(G,0,.52,-.03,.36,.43,.4,0xf0f0ee);rohr(G,0,.44,.08,.12,.08,F.schwarz);kiste(G,0,.8,.172,.2,.05,.003,0xd4002a)}
  if(e.g=='mm1'){kiste(G,0,0,-.03,.6,.15,.66,F.dunkel);kiste(G,0,.15,.05,.85,.05,.42,F.stahl);kiste(G,0,.2,.05,.44,.01,.32,0xbcd6e0);kiste(G,0,.15,-.29,.14,.8,.12,F.dunkel);kiste(G,0,.4,-.13,.2,.55,.22,0xe9ebec);kiste(G,0,.52,-.018,.08,.1,.003,0xf07818);rohr(G,0,.3,-.08,.05,.12,F.schwarz)}
  if(e.g=='form'){kiste(G,0,0,-.03,1,.14,.56,0x2a2c30);kiste(G,.3,.14,-.12,.16,1.02,.18,F.dunkel);kiste(G,-.14,.14,0,.34,.1,.26,F.stahl);rohr(G,-.14,.24,0,.09,.08,0xdedede);kiste(G,.02,.72,-.02,.66,.2,.22,0xe9e6dc);kiste(G,.02,.76,.092,.4,.08,.004,0x3a2430);kiste(G,-.02,.56,-.02,.42,.13,.16,0xe9e6dc);kiste(G,-.36,.6,-.02,.2,.012,.012,F.stahl)}
  if(e.g=='insp'){kiste(G,0,0,-.05,.3,.02,.3,F.dunkel);kiste(G,0,.02,-.17,.035,.45,.035,F.stahl);kiste(G,0,.4,-.1,.03,.03,.16,F.stahl);rohr(G,0,.26,-.03,.055,.17,0xc9ced2);rohr(G,0,.24,-.03,.06,.03,F.schwarz)}}
 if(e.pc){const z=-t/2+.2;if(e.stuhl&&b>1.4){bildschirm(g,px-.29,h,z);bildschirm(g,px+.29,h,z)}else bildschirm(g,px,h,z,b<1.1||e.g?.42:.54);kiste(g,px,h,z+.3,.4,.02,.14,F.schwarz);kiste(g,px+s*.26,h,z+.3,.06,.03,.1,F.schwarz)}
 if(e.stuhl){stuhl(g,t/2+.12);const c=-(b/2-.44);kiste(g,c,.03,.02,.4,h-.24,t-.24,0xe9e9e6);for(let i=0;i<4;i++)kiste(g,c,.14+i*.13,t/2-.098,.14,.015,.012,F.stahl)}},
contura(g){kiste(g,0,0,0,.98,.5,1.5,0x50565b);kiste(g,0,.5,0,1.12,.3,1.86,0x25282b);for(const x of[-.64,.64])kiste(g,x,.45,-.15,.2,1.2,.6,F.weiss);kiste(g,0,1.6,-.15,1.48,.32,.6,F.weiss);kiste(g,.05,1.3,-.1,.26,1.36,.32,F.weiss);kiste(g,.05,2.3,.062,.16,.16,.004,F.blau);kiste(g,-.45,1.68,.152,.26,.12,.004,F.blau);rohr(g,.05,1.08,-.1,.035,.22,F.schwarz);rohr(g,.05,.98,-.1,.006,.1,0xd4002a);kiste(g,0,.8,.45,.3,.16,.24,F.stahl)},
oinspect(g){kiste(g,0,0,0,.85,.62,1.1,F.stahl);kiste(g,0,.62,0,1.09,.28,1.35,F.weiss);kiste(g,0,.9,.15,.72,.02,.8,0x24427a);kiste(g,0,.92,.15,.34,.02,.34,F.stahl);for(const x of[-.46,.46])kiste(g,x,0,-.36,.17,2.03,.62,F.weiss);kiste(g,0,1.25,-.36,.76,.78,.62,F.weiss);kiste(g,0,1.72,-.048,.17,.17,.004,F.blau);kiste(g,0,1.05,-.2,.16,.2,.16,F.schwarz);kiste(g,-.36,.72,.677,.18,.1,.004,0xc4c8ca);const p=kiste(g,.4,.7,.78,.34,.06,.2,0xd8dbde);p.rotation.x=.4},
regal(g,e){pfosten(g);[.12,.55,.98,1.41,1.84].forEach((y,i)=>{kiste(g,0,y,0,.98,.03,.48,0x9fb0b3);if(i==4)return;const c=[F.kiste,0xb98a57,0xb98a57,F.kiste][i];for(const x of[-.24,.24])if(i<3||x<0)kiste(g,x,y+.03,.02,.4,.2+.03*(i%2),.36,c)})},
status(g){pfosten(g);[[.2,0xc8202a],[.85,0xf0c419],[1.5,0x2e9e5b]].forEach(([y,c],i)=>{kiste(g,0,y,0,.98,.03,.48,0x9fb0b3);kiste(g,0,y-.02,.245,.9,.07,.006,c);for(const x of[-.24,.24])kiste(g,x,y+.03,.02,.4,.2,.36,c)})},
schrank(g){kiste(g,0,0,0,.95,1.95,.47,0xcfd5d2);for(const x of[-.225,.225])kiste(g,x,.13,.237,.44,1.76,.02,0x2d343b);kiste(g,.05,.95,.252,.03,.12,.02,F.stahl)},
side(g){kiste(g,0,0,0,.76,.06,.41,F.schwarz);kiste(g,0,.06,0,.8,1.09,.43,F.creme);kiste(g,0,.1,.218,.004,1,.004,F.stahl);for(const x of[-.05,.05])kiste(g,x,.75,.222,.012,.14,.014,F.stahl)},
wasch(g){for(const x of[-.28,.28])for(const z of[-.28,.28]){rohr(g,x,0,z,.03,.05,F.schwarz);kiste(g,x,.05,z,.03,1.15,.03,F.stahl)}for(const y of[.1,.48,.86]){kiste(g,0,y,0,.58,.03,.58,F.stahl);kiste(g,0,y+.03,0,.54,.22,.4,F.kiste)}},
wagen(g){for(const x of[-.38,.38])for(const z of[-.23,.23])rohr(g,x,0,z,.05,.1,F.schwarz);kiste(g,0,.1,0,.9,.04,.6,0x6b7074);kiste(g,0,.6,0,.9,.04,.6,0x6b7074);for(const z of[-.27,.27]){kiste(g,-.42,.1,z,.03,.82,.03,F.stahl);kiste(g,.42,.1,z,.03,.52,.03,F.stahl)}kiste(g,-.42,.91,0,.035,.035,.6,0xd4002a);kiste(g,.1,.64,0,.5,.25,.4,0xb98a57)},
kasten(g){kiste(g,0,0,0,.94,.08,.94,F.schwarz);kiste(g,0,.08,0,1,1.42,1,F.weiss);kiste(g,0,.95,.502,.5,.3,.006,F.dunkel);kiste(g,.32,.8,.502,.08,.08,.006,0xd4002a)},
mensch(g){for(const x of[-.09,.09])koerper(ROHR,g,x,0,0,.075,.85,.08,0x2a3442);koerper(ROHR,g,0,.8,0,.19,.65,.13,0x2b5a8f);for(const x of[-.22,.22])koerper(ROHR,g,x,.78,0,.045,.62,.05,0x2b5a8f);koerper(KUGEL,g,0,1.41,0,.105,.26,.12,0xe0b594).position.y=1.66;koerper(KUGEL,g,0,0,-.01,.112,.14,.125,0x4a3526).position.y=1.73}};
function pfosten(g){for(const x of[-.48,.48])for(const z of[-.23,.23])kiste(g,x,0,z,.04,2,.04,0x30363c)}
const NORM={contura:[1.48,1.92,2.66],oinspect:[1.09,1.35,2.03],regal:[1,.5,2],status:[1,.5,2],schrank:[.95,.5,1.95],side:[.8,.45,1.15],wasch:[.6,.6,1.2],wagen:[.9,.6,.95],kasten:[1,1,1.5],mensch:[.5,.35,1.8]};
const hoehe=e=>e.typ=='tisch'?e.h+(e.g?Math.max(DB[e.g]?.h??GH[e.g],e.pc?.45:0):e.pc?.45:0):e.h;
function modell(e){const g=new THREE.Group();BAU[e.typ](g,e);const n=NORM[e.typ];if(n)g.scale.set(e.b/n[0],e.h/n[2],e.t/n[1]);return g}
// Bilder für Boden und Decke
function kachel(px,mal){const c=document.createElement('canvas');c.width=c.height=px;mal(c.getContext('2d'),px);const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=8;return t}
// loch: Öffnungen für Treppen im Boden und in der Decke, als Ecken im Raum
function mitLoch(l,b,loecher){const s=new THREE.Shape(),k=(v,m)=>Math.min(m-.01,Math.max(.01,v));s.moveTo(0,0);s.lineTo(l,0);s.lineTo(l,b);s.lineTo(0,b);s.closePath();for(const e of loecher){const p=new THREE.Path();e.forEach(([x,y],i)=>i?p.lineTo(k(x,l),k(y,b)):p.moveTo(k(x,l),k(y,b)));p.closePath();s.holes.push(p)}return s}
function raumBauen(r,alle,loch={boden:[],decke:[]}){const g=new THREE.Group(),glas=stoff(0xa9ccd8,.13),grau=stoff(0x9ea5a9),platte=stoff(r.halle?0xdfe2e2:0xf1efe9),{l,b,h}=r,H=r.halle;
 let z=7;const zuf=()=>(z=(z*16807)%2147483647)/2147483647;
 const boden=H?kachel(512,(c,p)=>{c.fillStyle='#b4b8b9';c.fillRect(0,0,p,p);for(let i=0;i<2600;i++){c.fillStyle=['#a9adaf','#bec1c2','#afb3b4'][i%3];c.fillRect(zuf()*p,zuf()*p,2+zuf()*6,2+zuf()*5)}c.strokeStyle='#a0a4a6';c.lineWidth=2;c.strokeRect(0,0,p,p)}):kachel(256,(c,p)=>{c.fillStyle='#d9dadb';c.fillRect(0,0,p,p);for(let i=0;i<1500;i++){c.fillStyle=['#c3c5c8','#eceded','#cfd1d4'][i%3];c.fillRect(zuf()*p,zuf()*p,3+zuf()*5,2+zuf()*4)}c.strokeStyle='#b0b3b6';c.lineWidth=2;c.strokeRect(0,0,p,p)});boden.repeat.set(l/(H?6:.6),b/(H?6:.6));
 const spiegeln=a=>a.map(p=>p.map(([x,y])=>[x,b-y]).reverse());if(loch.boden.length)boden.repeat.set(1/(H?6:.6),1/(H?6:.6));
 const fb=new THREE.Mesh(loch.boden.length?new THREE.ShapeGeometry(mitLoch(l,b,spiegeln(loch.boden))):new THREE.PlaneGeometry(l,b),new THREE.MeshLambertMaterial({map:boden}));fb.rotation.x=-Math.PI/2;if(loch.boden.length)fb.position.set(0,H?-.012:0,b);else fb.position.set(l/2,H?-.012:0,b/2);
 // Geschossdecke unter allem, was über dem Erdgeschoss liegt
 if(r.z>0||loch.boden.length){const p=new THREE.Mesh(new THREE.ExtrudeGeometry(mitLoch(l,b,spiegeln(loch.boden)),{depth:DECKE-.03,bevelEnabled:false}),stoff(0xaab0b3));p.rotation.x=-Math.PI/2;p.position.set(0,-DECKE+.01,b);p.receiveShadow=true;g.add(p)}fb.receiveShadow=true;g.add(fb);
 // Wandstück: unten Platte, oben Glas (Halle: Platte mit Fensterband), graue Pfosten; läuft in x (oder z bei quer)
 let hoch=new THREE.Group();const unten=new THREE.Group(); // alles über Brüstungshöhe, von oben ausgeblendet
 const paar=(x,y,dreh)=>[unten,hoch].map(z=>{const s=new THREE.Group();s.position.set(x,0,y);s.rotation.y=dreh;z.add(s);return s});
 const oben=(o,x,y0,len)=>{const y1=h-.08;if(y1-y0<.05)return;const f=y1-1.1;if(H&&f>y0+.4){kiste(o,x,y0,0,len,f-y0,.04,platte);kiste(o,x,f,0,len,y1-f,.012,glas)}else kiste(o,x,y0,0,len,y1-y0,.012,glas)};
 const wand=(x,y,len,quer)=>{const[s,o]=paar(x,y,quer?-Math.PI/2:0);const T=.06;
  kiste(s,len/2,0,0,len,.1,T+.01,grau);kiste(s,len/2,.1,0,len,.82,T-.02,platte);kiste(s,len/2,.92,0,len,.06,T+.01,grau);oben(o,len/2,.98,len);kiste(o,len/2,h-.08,0,len,.08,T+.01,grau);
  const n=Math.max(1,Math.round(len/Math.max(H?4:1.2,len/400))),p0=H?.14:.06;for(let i=0;i<=n;i++){const p=Math.min(len-.03,Math.max(.03,i*len/n));kiste(s,p,0,0,p0,.985,T+.012,grau);kiste(o,p,.985,0,p0,h-.985,T+.012,grau)}};
 const o=.035,tore=[];
 const tuer=t=>{if(t.tor)return tor(t);const g0=tuerLage(r,t),w=t.zu?0:g0.w*Math.PI/180,dx=g0.d[0]*Math.cos(w)+g0.s[0]*Math.sin(w),dy=g0.d[1]*Math.cos(w)+g0.s[1]*Math.sin(w),br=t.breite-(t.zu?0:.03),s=new THREE.Group();
  s.position.set(g0.h[0]+(t.zu?-g0.n[0]*o:g0.s[0]*.03-g0.d[0]*.02),0,g0.h[1]+(t.zu?-g0.n[1]*o:g0.s[1]*.03-g0.d[1]*.02));s.rotation.y=Math.atan2(-dy,dx);g.add(s);const f=stoff(0xb4babd);kiste(s,br/2,.02,0,br,.98,.045,f);kiste(s,br/2,1,0,br-.1,1,.01,glas);kiste(s,.04,1,0,.08,1.08,.045,f);kiste(s,br-.04,1,0,.08,1.08,.045,f);kiste(s,br/2,2.02,0,br,.06,.045,f);kiste(s,br-.07,1.02,0,.03,.03,.16,F.dunkel)};
 // Rolltor: Der Behang fährt nach oben in den Kasten
 const tor=t=>{const q=tuerLage(r,t),s=new THREE.Group(),b=t.breite,v=t.hoch;s.position.set(q.a[0]-q.n[0]*o,0,q.a[1]-q.n[1]*o);s.rotation.y=Math.atan2(-q.u[1],q.u[0]);g.add(s);for(const x of[.05,b-.05])kiste(s,x,0,0,.1,v,.13,0x5c646a);const k=new THREE.Group();s.add(k);kiste(k,b/2,v-.06,0,b,.34,.36,0x7d868b);
  const m=kachel(64,(c,p)=>{c.fillStyle='#c9ced1';c.fillRect(0,0,p,p);c.fillStyle='#9aa2a7';c.fillRect(0,p-9,p,9)});m.repeat.set(1,Math.round(v/.12));const B=new THREE.Mesh(WUERFEL,new THREE.MeshLambertMaterial({map:m})),L=kiste(s,b/2,0,0,b-.16,.08,.09,0xf0c419);s.add(B);
  const T={zu:!!t.zu,x:q.a[0]+q.u[0]*b/2,y:q.a[1]+q.u[1]*b/2,auf:t.zu?0:1,kasten:k,stelle(){const y=Math.max(.02,(v-.1)*(1-T.auf));B.scale.set(b-.14,y,.05);B.position.set(b/2,v-y/2,0);L.position.y=v-y+.02;L.visible=T.auf<.99}};T.stelle();tore.push(T)};
 const sturz=(x,y,len,q,v)=>{const s=paar(x,y,q?-Math.PI/2:0)[1];kiste(s,len/2,v,0,len,.06,.07,grau);oben(s,len/2,v+.06,len);kiste(s,len/2,h-.08,0,len,.08,.07,grau)};
 const loecher=[...r.tueren.map(t=>({wand:t.wand,von:t.von,breite:t.breite,hoch:tuerHoch(t)})),...fremdeTueren(alle,r)],loch0=w=>loecher.filter(t=>t.wand==w).sort((x,y)=>x.von-y.von);
 if(r.offen){const s=new THREE.Group();for(const w of'orul'){const W=wandLaenge(r,w),q=w=='l'||w=='r',f=w=='l'?.04:w=='o'?.04:q?l-.04:b-.04,P=v=>q?[f,0,v]:[v,0,f];let p=0;for(const t of loch0(w)){if(t.von-p>.05)gelaender(s,[P(p),P(t.von)]);p=Math.max(p,t.von+t.breite)}if(W-p>.05)gelaender(s,[P(p),P(W)])}
  if(r.z>0&&!loch.traegt)for(let i=0,n=Math.max(1,Math.round(l/5));i<=n;i++)for(let k=0,m=Math.max(1,Math.round(b/5));k<=m;k++)if(i==0||k==0||i==n||k==m)kiste(s,.12+i*(l-.24)/n,-r.z,.12+k*(b-.24)/m,.16,r.z-DECKE,.16,0x5c646a);
  g.add(buendeln(s));const leerG=()=>{const n=new THREE.Group();g.add(n);return n};return{g,decke:leerG(),hoch:leerG(),tore:[]}}
 for(const w of'orul'){const q=w=='l'||w=='r',W=wandLaenge(r,w),an=(p,len,f,v)=>f(q?(w=='l'?-o:l+o):p,q?p:(w=='o'?-o:b+o),len,q?1:0,v);let p=0;
  for(const t of loch0(w)){if(t.von-p>.02)an(p,t.von-p,wand);const a=Math.max(p,t.von),e=t.von+t.breite;if(e-a>.02&&t.hoch<h-.1)an(a,e-a,sturz,t.hoch);p=Math.max(p,e)}if(W-p>.02)an(p,W-p,wand)}
 r.tueren.forEach(tuer);
 // Decke mit Leuchten und Klimageräten, nur beim Durchgehen zu sehen
 let d=new THREE.Group();const dt=kachel(128,(c,p)=>{c.fillStyle=H?'#a9b0b4':'#f3f3f1';c.fillRect(0,0,p,p);c.strokeStyle=H?'#969da1':'#c9cbcb';c.lineWidth=3;c.strokeRect(0,0,p,p)});dt.repeat.set(l/(H?2:.6),b/(H?2:.6));
 if(loch.decke.length)dt.repeat.set(1/(H?2:.6),1/(H?2:.6));const dk=new THREE.Mesh(loch.decke.length?new THREE.ShapeGeometry(mitLoch(l,b,loch.decke)):new THREE.PlaneGeometry(l,b),new THREE.MeshBasicMaterial({map:dt}));dk.rotation.x=Math.PI/2;if(loch.decke.length)dk.position.set(0,h,0);else dk.position.set(l/2,h,b/2);d.add(dk);
 const licht=new THREE.MeshBasicMaterial({color:0xffffff}),rand=new THREE.MeshBasicMaterial({color:0xb9bdbf}),lam=new THREE.MeshBasicMaterial({color:0x7d8386}),kl=new THREE.MeshBasicMaterial({color:0xe6e7e6});
 const deck=(x,y,w,t,m,o,ho=.012)=>{if(loch.decke.some(p=>x+w/2>Math.min(...p.map(q=>q[0]))&&x-w/2<Math.max(...p.map(q=>q[0]))&&y+t/2>Math.min(...p.map(q=>q[1]))&&y-t/2<Math.max(...p.map(q=>q[1]))))return;const k=new THREE.Mesh(WUERFEL,m);k.scale.set(w,ho,t);k.position.set(x,h-o,y);d.add(k)};
 if(H){const nx=Math.min(70,Math.max(1,Math.round(l/6))),ny=Math.min(70,Math.max(1,Math.round(b/5)));for(let i=1;i<nx;i++)deck(i*l/nx,b/2,.2,b,lam,.2,.4);for(let i=0;i<nx;i++)for(let k=0;k<ny;k++)deck((i+.5)*l/nx,(k+.5)*b/ny,Math.min(3,l/nx*.6),.25,licht,.45,.05)}
 else{const klima=klimaOrte(r),f=Math.max(1,Math.sqrt(l*b/150)),nr=Math.max(1,Math.round(b/1.9/f)),reihen=b==3.8?[.9,2.7]:Array.from({length:nr},(_,i)=>b*(i+.5)/nr);for(let x=Math.min(1.2,l/2);x<l-.3;x+=2.4*f)for(const y of reihen){if(klima.some(k=>Math.hypot(k[0]-x,k[1]-y)<.9))continue;deck(x,y,.62,.62,rand,.004);deck(x,y,.57,.57,licht,.009)}
 for(const[x,y]of klima){deck(x,y,.9,.9,kl,.012);for(const s of[-1,1]){deck(x+s*.36,y,.05,.6,lam,.02);deck(x,y+s*.36,.6,.05,lam,.02)}deck(x,y,.5,.5,rand,.018)}}
 hoch.traverse(k=>k.castShadow=false);hoch=buendeln(hoch);d=buendeln(d);g.add(buendeln(unten),hoch,d);return{g,decke:d,hoch,tore}}
