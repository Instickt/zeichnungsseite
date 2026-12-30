// Etagen, Treppen und Geländer. Ein Raum liegt mit z Metern über dem Erdgeschoss, eine Treppe führt von ihrem Raum in den darüber.
// Maße nach ASR A1.8 für gewerbliche Bauten: Steigung 16 bis 19 cm, Auftritt 26 bis 30 cm, Geländer mindestens 1 m
const DECKE=.25,AUFTRITT=.28; // Dicke der Geschossdecke, Tiefe einer Stufe
const Etagen=(()=>{
const RAD=Math.PI/180,Z=r=>r.z||0,tr=e=>e.typ=='db'?DB[e.k]?.tr||'':'',treppe=e=>e.h>1.8&&/^(grade|u|wendel)$/.test(tr(e)); // kleine Stufen führen in keine andere Etage
// Alle Höhen im Plan von unten nach oben, mit Namen
function ebenen(raeume){const o=[];for(const z of raeume.map(Z).sort((a,b)=>a-b))if(!o.length||z-o.at(-1).z>.6)o.push({z});const n=Math.max(0,o.findIndex(e=>Math.abs(e.z)<.6));o.forEach((e,i)=>{const k=i-n;e.n=k?k>0?k+'. Obergeschoss':-k+'. Untergeschoss':'Erdgeschoss';e.kurz=k?k>0?k+'. OG':-k+'. UG':'EG'});return o}
const stufen=h=>Math.max(1,Math.round(h/.175));
// Gerade Treppe: über 18 Stufen mit Podest in der Mitte
const grade=e=>{const n=stufen(e.h),a=n>18?Math.ceil(n/2):n,p=n>18?1:0;return{n,a,p,l1:(a-(p?0:1))*AUFTRITT,l2:p?(n-a-1)*AUFTRITT:0}};
// Setzt die Tiefe so, dass die Stufen passen. true, wenn sich etwas ändert
function passe(e,h){const alt=[e.h,e.b,e.t].join();if(h)e.h=Math.round(h*1000)/1000;const k=tr(e);if(k=='grade'){const g=grade(e);e.t=Math.round((g.l1+g.l2+g.p)*1000)/1000||AUFTRITT}else if(k=='u')e.t=Math.round(((Math.ceil(stufen(e.h)/2)-1)*AUFTRITT+UP)*1000)/1000;else if(k=='wendel')e.t=e.b;return alt!=[e.h,e.b,e.t].join()}
const UP=1.1,SPALT=.12,ENDE=330*RAD; // Podesttiefe, Luft zwischen den Läufen, Drehung der Wendeltreppe
const plan=(e,x,y)=>{const c=Math.cos(e.dreh*RAD),s=Math.sin(e.dreh*RAD);return[e.x+x*c+y*s,e.y-x*s+y*c]},lokal=(e,x,y)=>{const c=Math.cos(e.dreh*RAD),s=Math.sin(e.dreh*RAD),u=x-e.x,v=y-e.y;return[u*c-v*s,u*s+v*c]};
// Höhe der Trittfläche an einer Stelle, null daneben. Zwischen den Stufen wird geglättet
function hoeheAn(e,X,Y){const[x,y]=lokal(e,X,Y),B=e.b/2,T=e.t/2,k=tr(e);if(!k||k=='zaun'||Math.abs(x)>B||Math.abs(y)>T)return null;if(k=='podest')return e.h;const m=(v,a,b)=>Math.min(b,Math.max(a,v));
 if(k=='grade'){const g=grade(e),s=T-y,h1=e.h*g.a/g.n;return g.p?s<=g.l1?h1*s/g.l1:s<=g.l1+1?h1:h1+(e.h-h1)*m((s-g.l1-1)/g.l2,0,1):e.h*m(s/e.t,0,1)}
 if(k=='u'){const n=stufen(e.h),a=Math.ceil(n/2),h1=e.h*a/n,s=T-y,L=e.t-UP;if(s>=L)return h1;if(Math.abs(x)<SPALT/2)return null;return x>0?h1*s/L:h1+(e.h-h1)*m((L-s)/Math.max(.1,(n-a-1)*AUFTRITT),0,1)}
 const r=Math.hypot(x,y);if(r>B||r<.12)return null;return e.h*m(winkel(x,y)/ENDE,0,1)}
const winkel=(x,y)=>{const a=Math.atan2(x,y);return a<0?a+2*Math.PI:a}; // 0 = vorn, dann nach rechts herum
// Linie, auf der man hochgeht: [x, y, Höhe] im Raum, vom Fuß bis hinter den Austritt
function lauf(e){const B=e.b/2,T=e.t/2,k=tr(e),o=[];if(k=='grade'){const g=grade(e),h1=e.h*g.a/g.n;o.push([0,T+.45,0],[0,T,0]);if(g.p)o.push([0,T-g.l1,h1],[0,T-g.l1-1,h1]);o.push([0,-T,e.h],[0,-T-.5,e.h])}
 else if(k=='u'){const n=stufen(e.h),a=Math.ceil(n/2),h1=e.h*a/n,x=(B+SPALT/2)/2,zl=-T+UP,q=(n-a-1)*AUFTRITT;o.push([x,T+.45,0],[x,T,0],[x,zl,h1],[x,zl-UP/2,h1],[-x,zl-UP/2,h1],[-x,zl,h1],[-x,zl+q,e.h],[-x,T+.5,e.h])}
 else{const r=B*.62;for(let i=0;i<=22;i++){const a=(14+i*15)*RAD;o.push([Math.sin(a)*r,Math.cos(a)*r,e.h*Math.min(1,a/ENDE)])}const a=12*RAD,z=346*RAD;o.unshift([Math.sin(a)*(B+.45),Math.cos(a)*(B+.45),0]);o.push([Math.sin(z)*(B+.5),Math.cos(z)*(B+.5),e.h])}
 return o.map(([x,y,h])=>[...plan(e,x,y),h])}
// Öffnung in der Decke, als Fläche im Raum. Über dem Kopf bleiben mindestens 2,1 m frei
function loch(e){const k=tr(e),B=e.b/2+.03;if(k=='grade'){const y0=-e.t/2;let y=e.t/2;for(;y>y0;y-=.05){const h=hoeheAn(e,...plan(e,0,y));if(h!=null&&h>e.h-DECKE-2.15)break}const t=Math.min(e.t,y-y0+.05),m=y0+t/2,[x,yy]=plan(e,0,m);return{x,y:yy,b:2*B,t,dreh:e.dreh}}return{x:e.x,y:e.y,b:2*B,t:e.t+.03,dreh:e.dreh}}
const ecken=e=>[[1,1],[1,-1],[-1,-1],[-1,1]].map(([i,k])=>plan(e,i*e.b/2,k*e.t/2));
// Der Raum, in dem man oben ankommt
function oben(raeume,r,e){const p=lauf(e).at(-1),x=r.x-(r.sx||0)+p[0],y=r.y+p[1];return raeume.filter(o=>Z(o)-Z(r)>1.8&&x>o.x-(o.sx||0)&&y>o.y&&x<o.x-(o.sx||0)+o.l&&y<o.y+o.b).sort((a,b)=>Z(a)-Z(b)||a.l*a.b-b.l*b.b)[0]||null}
// Treppen, die von unten in diesen Raum führen, als Öffnungen in seinem Boden
function vonUnten(raeume,r){const o=[];for(const u of raeume){if(Z(r)-Z(u)<=1.8)continue;for(const e of u.teile||[])if(!e.aus&&treppe(e)&&oben(raeume,u,e)?.id==r.id){const l=loch(e),dx=u.x-(u.sx||0)-r.x+(r.sx||0),dy=u.y-r.y;o.push({...l,x:l.x+dx,y:l.y+dy,id:'loch'+u.id+e.id,typ:'loch',n:e.n,h:1,e,u,rund:tr(e)=='wendel'})}}return o}
// Stellt die Höhe der Treppen auf den Raum darüber ein
function treppenPassen(raeume){for(const r of raeume)for(const e of r.teile)if(!e.aus&&treppe(e)){const o=oben(raeume,r,e)||raeume.filter(o=>Z(o)-Z(r)>1.8&&e.x+r.x>o.x&&e.y+r.y>o.y&&e.x+r.x<o.x+o.l&&e.y+r.y<o.y+o.b).sort((a,b)=>Z(a)-Z(b))[0];if(o&&Math.abs(Z(o)-Z(r)-e.h)>.004)passe(e,Z(o)-Z(r))}}
// Liegt b auf a? Dann geht es beim Verschieben mit
const liegtAuf=(a,b)=>Z(b)-Z(a)>.6&&b.x+b.l/2>a.x&&b.y+b.b/2>a.y&&b.x+b.l/2<a.x+a.l&&b.y+b.b/2<a.y+a.b;
// Für Wege über mehrere Etagen: legt die Etagen nebeneinander. sx = Verschiebung, Treppen sind die Verbindungen dazwischen
function nebeneinander(raeume){const E=ebenen(raeume);if(E.length<2)return raeume;const w=Math.max(...raeume.map(r=>r.x+r.l))-Math.min(...raeume.map(r=>r.x))+8;return raeume.map(r=>{const i=E.findIndex(e=>Math.abs(e.z-Z(r))<.6);return{...r,x:r.x+i*w,sx:i*w,teile:[...r.teile,...vonUnten(raeume,r)]}})}
const zurueck=(neu,alt)=>neu.map(r=>{const a=alt.find(o=>o.id==r.id),{sx,...n}=r;return{...n,x:a.x,teile:r.teile.filter(t=>t.typ!='loch')}});
// Macht aus einem Weg des Wegenetzes eine Linie im Raum: [x, y, Höhe]
function raumlich(raeume,w){const o=[];for(const p of w){if(p[3])o.push(...p[3]);const r=raeume.find(r=>p[0]>r.x-4&&p[0]<r.x+r.l+4&&p[1]>r.y-4&&p[1]<r.y+r.b+4)||raeume.slice().sort((a,b)=>Math.abs(a.x+a.l/2-p[0])-Math.abs(b.x+b.l/2-p[0]))[0];o.push([p[0]-(r.sx||0),p[1],Z(r)])}return o}
// Verbindungen für das Wegenetz: Fuß und Austritt, Meter (Treppe zählt mit 1,6 je Meter) und die Linie dazwischen
function verbindungen(raeume){const o=[];for(const r of raeume)for(const e of r.teile)if(!e.aus&&treppe(e)){const u=oben(raeume,r,e);if(!u)continue;const l=lauf(e),L=l.map(([x,y,h])=>[x+r.x-(r.sx||0),y+r.y,h+Z(r)]),m=1.6*L.reduce((s,p,i)=>i?s+Math.hypot(p[0]-L[i-1][0],p[1]-L[i-1][1]):0,0);o.push({a:[r.x+l[0][0],r.y+l[0][1]],b:[L.at(-1)[0]+(u.sx||0),L.at(-1)[1]],m,l:L})}return o}
// Steht man an dieser Stelle in der Grundfläche oder über der Öffnung? Die Wendeltreppe ist rund
const flaeche=(e,x,y)=>{const[u,v]=lokal(e,x,y);return tr(e)=='wendel'?Math.hypot(u,v)<=e.b/2:Math.abs(u)<=e.b/2&&Math.abs(v)<=e.t/2},ueberLoch=(e,x,y)=>{if(tr(e)=='wendel')return flaeche(e,x,y);const l=loch(e),[u,v]=lokal(l,x,y);return Math.abs(u)<l.b/2&&Math.abs(v)<l.t/2};
return{flaeche,ueberLoch,Z,ebenen,tr,treppe,stufen,passe,hoeheAn,lauf,loch,ecken,oben,vonUnten,treppenPassen,liegtAuf,nebeneinander,zurueck,raumlich,verbindungen,plan,lokal,grade,winkel,UP,SPALT,ENDE}})();

// ---------- Formen ----------
// Stange zwischen zwei Punkten
function stange(g,p,q,d,m,b=d){const a=new THREE.Vector3(...p),z=new THREE.Vector3(...q),v=z.clone().sub(a),l=v.length(),k=kiste(g,0,0,0,l,d,b,m);k.position.copy(a).add(z).multiplyScalar(.5);k.quaternion.setFromUnitVectors(new THREE.Vector3(1,0,0),v.normalize());return k}
// Geländer entlang einer Linie [x, Höhe, z]: Handlauf auf 1,10 m, Knieleiste, Fußleiste, Pfosten
function gelaender(g,pts,H=1.1){const ST=0xf0c419,PF=0x50565b;for(let i=1;i<pts.length;i++){const a=pts[i-1],b=pts[i],l=Math.hypot(b[0]-a[0],b[2]-a[2]);if(l<.02)continue;const h=v=>[a,b].map(p=>[p[0],p[1]+v,p[2]]);stange(g,...h(H),.045,ST);stange(g,...h(H*.55),.03,PF);if(Math.abs(a[1]-b[1])<.02)stange(g,...h(.06),.1,PF,.012);const n=Math.max(1,Math.round(l/1.1));for(let k=i>1?1:0;k<=n;k++){const t=k/n,y=a[1]+(b[1]-a[1])*t;kiste(g,a[0]+(b[0]-a[0])*t,y,a[2]+(b[2]-a[2])*t,.04,H,.04,PF)}}}
Object.assign(FORM,{
// v.gl: '' beide Seiten, 'l', 'r' oder '0'. v.oben: darüber liegt eine Etage, dann ist auch die Öffnung gesichert
treppe(k,r,g,v){const E=Etagen,e={typ:'db',k:v.k,b:v.b,t:v.t,h:v.h,x:0,y:0,dreh:0},n=E.stufen(v.h),s=v.h/n,B=v.b/2,T=v.t/2,ST=0x9aa1a6,WA=0x3f464c,seite=q=>v.gl!='0'&&(!v.gl||v.gl==q),art=v.tr;
 const holm=(x,p,q)=>stange(g,[x,p[0]-.1,p[1]],[x,q[0]-.1,q[1]],.24,WA,.05),tritt=(x,y,z,b,t=AUFTRITT+.02)=>kiste(g,x,y-.04,z,b,.04,t,ST);
 if(art=='grade'){const q=E.grade(e),h1=q.a*s;let z=T;for(let i=1;i<=q.a-(q.p?0:1);i++){z-=AUFTRITT;tritt(0,i*s,z+AUFTRITT/2,v.b-.1)}if(q.p){kiste(g,0,h1-.08,z-.5,v.b,.08,1,ST);const z0=z;z-=1;for(let i=1;i<n-q.a;i++){z-=AUFTRITT;tritt(0,h1+i*s,z+AUFTRITT/2,v.b-.1)}for(const x of[-1,1])for(const y of[z0-.06,z0-.94])kiste(g,x*(B-.05),0,y,.08,h1-.08,.08,WA)}
  for(const[q0,x]of[['l',-B+.025],['r',B-.025]]){const l=q.p?[[0,T],[h1,T-q.l1],[h1,T-q.l1-1],[v.h,-T]]:[[0,T],[v.h,-T]];for(let i=1;i<l.length;i++)holm(x,l[i-1],l[i]);if(seite(q0))gelaender(g,l.map(([h,z])=>[x,h,z]),1.05)}}
 else if(art=='u'){const a=Math.ceil(n/2),h1=a*s,w=(v.b-E.SPALT)/2,X=(B+E.SPALT/2)/2,zl=-T+E.UP;for(let i=1;i<a;i++)tritt(X,i*s,T-(i-.5)*AUFTRITT,w-.1);kiste(g,0,h1-.1,zl-E.UP/2,v.b,.1,E.UP,ST);for(let i=1;i<n-a;i++)tritt(-X,h1+i*s,zl+(i-.5)*AUFTRITT,w-.1);const ze=zl+(n-a-1)*AUFTRITT;if(T-ze>.05)kiste(g,-X,v.h-.08,(T+ze)/2,w,.08,T-ze,ST);
  for(const x of[-B+.05,B-.05])for(const z of[-T+.05,zl-.05])kiste(g,x,0,z,.08,h1-.1,.08,WA);for(const x of[E.SPALT/2+.025,B-.025])holm(x,[0,T],[h1,zl]);for(const x of[-E.SPALT/2-.025,-B+.025])holm(x,[h1,zl],[v.h,ze]);
  if(v.gl!='0'){if(seite('r'))gelaender(g,[[B-.03,0,T],[B-.03,h1,zl],[B-.03,h1,-T+.03],[0,h1,-T+.03]],1.05);if(seite('l'))gelaender(g,[[0,h1,-T+.03],[-B+.03,h1,-T+.03],[-B+.03,h1,zl],[-B+.03,v.h,ze]],1.05);gelaender(g,[[E.SPALT/2,0,T],[E.SPALT/2,h1,zl]],1.05);gelaender(g,[[-E.SPALT/2,h1,zl],[-E.SPALT/2,v.h,ze]],1.05)}}
 else if(art=='wendel'){rohr(g,0,0,0,.07,v.h+1.1,WA);const P=a=>[Math.sin(a)*(B-.03),Math.cos(a)*(B-.03)],l=[];for(let i=1;i<=n;i++){const d=E.ENDE/n,a=i*d-d/2+(i==n?d*.6:0),b=2*B*Math.tan(d/2)*(i==n?1.7:1.1);const m=kiste(g,Math.sin(a)*B*.52,i*s-.045,Math.cos(a)*B*.52,b*.75,.045,B*.92,ST);m.rotation.y=a;const o=kiste(g,Math.sin(a)*B*.8,i*s-.045,Math.cos(a)*B*.8,b,.045,B*.36,ST);o.rotation.y=a}
  if(v.gl!='0'){for(let i=1;i<=22;i++){const a=E.ENDE*i/22;l.push([P(a)[0],v.h*i/22,P(a)[1]])}for(let i=1;i<l.length;i++){stange(g,l[i-1].map((c,j)=>c+(j==1?1.05:0)),l[i].map((c,j)=>c+(j==1?1.05:0)),.045,0xf0c419);stange(g,l[i-1].map((c,j)=>c+(j==1?.55:0)),l[i].map((c,j)=>c+(j==1?.55:0)),.03,0x50565b);kiste(g,l[i][0],l[i][1]-.05,l[i][2],.035,1.1,.035,0x50565b)}}}
 if(v.oben&&v.gl!='0'){const o=E.loch(e),b=o.b/2+.03,y0=o.y-o.t/2,y1=o.y+o.t/2+.03,H=v.h;if(art=='grade')gelaender(g,[[-b,H,y0],[-b,H,y1],[b,H,y1],[b,H,y0]]);else if(art=='u')gelaender(g,[[-b,H,y1],[-b,H,y0-.03],[b,H,y0-.03],[b,H,y1],[E.SPALT/2,H,y1]]);else gelaender(g,[[-b*.45,H,y1],[-b,H,y1],[-b,H,y0-.03],[b,H,y0-.03],[b,H,y1],[0,H,y1]])}},
podest(k,r,g,v){const B=v.b/2,T=v.t/2;kiste(g,0,v.h-.08,0,v.b,.08,v.t,0x9aa1a6);for(const x of[-1,1])for(const z of[-1,1])kiste(g,x*(B-.05),0,z*(T-.05),.08,Math.max(.02,v.h-.08),.08,0x3f464c);if(v.gl!='0')gelaender(g,[...(v.gl=='r'?[]:[[-B+.03,v.h,T-.03]]),[-B+.03,v.h,-T+.03],[B-.03,v.h,-T+.03],...(v.gl=='l'?[]:[[B-.03,v.h,T-.03]])])},
gelaenderfrei(k,r,g,v){gelaender(g,[[-v.b/2+.02,0,0],[v.b/2-.02,0,0]],v.h)}});
