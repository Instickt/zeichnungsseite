// Gabelstapler und Hubwagen: Palettenplätze, Fahrwege und Aufträge. Rechnet nur, zeichnet nichts.
// x, y = gemeinsamer Plan in Metern, w = Blickrichtung der Gabel (Bogenmaß, 0 = +y)
const Stapler=(()=>{
// c = Mitte der Palette vor der Mitte des Fahrzeugs, hub = höchste Ebene, tempo in m/s
const ART={stapler:{c:1.36,rand:.75,tempo:2.3,hub:4.6,sitzt:1,n:'Gabelstapler'},hochhub:{c:.31,rand:.52,tempo:1.2,hub:3,n:'Hochhubwagen'},hubwagen:{c:.17,rand:.46,tempo:1.2,hub:.05,n:'Hubwagen'}};
const RAUS=1.35,FARBEN=[0xb98a57,0x7d868b,0x2f8fc0],kennung=()=>Math.random().toString(36).slice(2,8);
const zahl=(v,a,b,s)=>v!=null&&v!==''&&Number.isFinite(+v)?Math.round(Math.min(b,Math.max(a,+v))*100)/100:s;
// Fahrwege liegen beim Raum, in dem sie gezeichnet wurden: b = Breite, p = Punkte ab der Ecke vom Raum
const sauber=a=>(Array.isArray(a)?a:[]).slice(0,40).filter(w=>w&&Array.isArray(w.p)).map(w=>({id:String(w.id||'w'+kennung()).slice(0,20),b:zahl(w.b,1,12,3.8),p:w.p.slice(0,60).filter(q=>Array.isArray(q)&&Number.isFinite(+q[0])&&Number.isFinite(+q[1])).map(q=>[zahl(q[0],-2e4,2e4,0),zahl(q[1],-2e4,2e4,0)])})).filter(w=>w.p.length>1);
const imPlan=(r,e,lx,lz)=>{const c=Math.cos(e.dreh*Math.PI/180),s=Math.sin(e.dreh*Math.PI/180);return[r.x+e.x+lx*c+lz*s,r.y+e.y-lx*s+lz*c]};
// Fächer im Palettenregal, an die ein Stapler kommt: vorn, bei tiefen Lagern auch hinten. Gleiche Einteilung wie die Form „lager“
function faecher(e){const nf=Math.max(1,Math.round(e.b/2.75)),ne=Math.max(1,Math.floor((e.h-.1)/.95)),nr=e.t<2.1?1:Math.max(2,Math.floor((e.t+1.6)/2.7)),rt=nr==1?Math.min(1.1,e.t):Math.min(1.1,e.t*.35),q=rt/e.t,o=[];
 for(const j of nr==1?[0]:[nr-1,0]){const lz=(nr==1?-.5+q/2:-.5+q/2+j*(1-q)/(nr-1))*e.t;for(let k=0;k<ne;k++){const h=k?k*.95+.1:0,hoch=Math.min(.62,e.h-h-.17);if(hoch<.08)continue;for(let i=0;i<nf;i++)for(let m=0;m<3;m++){const n=j*ne*nf*3+k*nf*3+i*3+m+1;o.push({n,lx:(-.5+(i+(m+.5)/3)/nf)*e.b,lz,h,um:nr>1&&j==0,ware:n%5==0?null:{b:Math.min(2.5/3,.9/3/nf*e.b),t:rt*.9,h:hoch*(.6+.4*(n%3)/2),f:FARBEN[n%3]}})}}}return o}
const arbeitet=/^(Sägen|Fräsen|Drehen|Bohren|Startloch bohren|Härten|Schleifen|Drahterodieren|Senkerodieren|Schweißen|Montieren)$/;
// Alle Stellen, an denen eine Palette stehen kann
function plaetze(raeume){const o=[];for(const r of raeume)for(const e of r.teile){if(e.aus||e.typ!='db')continue;const f=DB[e.k].f,w=e.dreh*Math.PI/180,k=r.id+'|'+e.id;
  if(f=='lager')for(const q of faecher(e)){const[x,y]=imPlan(r,e,q.lx,q.lz);o.push({k:k+'|'+q.n,art:'fach',r,e,x,y,h:q.h,w:[w+(q.um?0:Math.PI)],ware:q.ware})}
  else if(f=='stellplatz'){const v=e.t>=e.b?w:w+Math.PI/2;o.push({k,art:'platz',r,e,x:r.x+e.x,y:r.y+e.y,h:0,w:[v,v+Math.PI],ware:null})}
  else if(arbeitet.test(Fluss.verfahren(e)))o.push({k,art:'maschine',r,e,h:0,seiten:[.5,-.5,.25,-.25,0].map(s=>imPlan(r,e,s*e.b,e.t/2+1.05)),w:[w+Math.PI],ware:null})}return o}
// Wo steht das Fahrzeug vor diesem Platz (u) und mit der Gabel darunter (d)? null, wenn davor nicht genug frei ist
function stelle(pl,v,raeume,G){const A=ART[v.art],r=pl.r,hind=v.hind.get(r.id)||v.hind.set(r.id,[...r.teile.filter(t=>!t.aus&&t.typ!='mensch'&&!flach(t)&&!faehrt(t)),...raeume.filter(o=>enthaelt(r,o)).map(o=>({x:o.x-r.x+o.l/2,y:o.y-r.y+o.b/2,b:o.l,t:o.b,dreh:0}))]).get(r.id);
 const frei=(x,y,b,t,w)=>{const e={x:x-r.x,y:y-r.y,b,t,dreh:w*180/Math.PI},h=G.huelle(e);return h.x0>=0&&h.y0>=0&&h.x1<=r.l&&h.y1<=r.b&&!hind.some(o=>Math.hypot(o.x-e.x,o.y-e.y)<(o.b+o.t+b+t)/2&&G.schneidet(e,o))};
 for(const[x,y]of pl.seiten||[[pl.x,pl.y]])for(const w of pl.w){const s=Math.sin(w),c=Math.cos(w),u=[x-s*(A.c+RAUS),y-c*(A.c+RAUS)],vorn=A.c+.6,hint=v.t/2+(A.sitzt?.05:.55),m=(vorn-hint)/2;
  if(!frei(u[0]+s*m,u[1]+c*m,Math.max(v.b,.85),vorn+hint,w)||pl.art!='fach'&&!frei(x,y,.85,1.25,w))continue;if(nah(v.netz,...u,.8)<0)continue;return{u,d:[x-s*A.c,y-c*A.c],w}}return null}
// Wegenetz für ein Fahrzeug. Mit Fahrwegen kostet alles daneben vierzigmal so viel
function netz(raeume,G,v,wege){const n=Fluss.netz(raeume,G,{rand:Math.max(ART[v.art].rand,v.b/2+.12),hoch:Math.min(v.h,2.2)});n.F=new Map();if(!wege.length)return n;n.mal=40;n.eng.fill(1);const R=ART[v.art].rand;
 for(const{r,w}of wege){const d=Math.max(n.S*.75,w.b/2-R*.8);for(let i=1;i<w.p.length;i++){const[a,b]=[w.p[i-1],w.p[i]].map(q=>[q[0]+r.x,q[1]+r.y]),ux=b[0]-a[0],uy=b[1]-a[1],l=ux*ux+uy*uy||1e-9;for(let k=Math.max(0,Math.floor((Math.min(a[1],b[1])-d-n.y0)/n.S)),k9=Math.min(n.NY-1,Math.ceil((Math.max(a[1],b[1])+d-n.y0)/n.S));k<=k9;k++)for(let q=Math.max(0,Math.floor((Math.min(a[0],b[0])-d-n.x0)/n.S)),q9=Math.min(n.NX-1,Math.ceil((Math.max(a[0],b[0])+d-n.x0)/n.S));q<=q9;q++){const x=n.x0+q*n.S,y=n.y0+k*n.S,t=Math.max(0,Math.min(1,((x-a[0])*ux+(y-a[1])*uy)/l));if(Math.hypot(x-a[0]-t*ux,y-a[1]-t*uy)<=d)n.eng[k*n.NX+q]=0}}}return n}
function nah(n,x,y,weit){const i0=Math.round((x-n.x0)/n.S),k0=Math.round((y-n.y0)/n.S),M=Math.max(1,Math.ceil(weit/n.S));let best=-1,d0=1e9;for(let i=-M;i<=M;i++)for(let k=-M;k<=M;k++){const u=i0+i,v=k0+k,d=i*i+k*k;if(d<d0&&u>=0&&v>=0&&u<n.NX&&v<n.NY&&!n.zu[v*n.NX+u]){d0=d;best=v*n.NX+u}}return best}
// Weg von a nach b mit runden Ecken. grund sagt, warum es nicht geht
function route(n,a,b,weit=1){const s=nah(n,...a,weit),z=nah(n,...b,1);if(s<0||z<0)return{grund:'kein Weg'};let F=n.F.get(z);if(!F){if(n.F.size>24)n.F.delete(n.F.keys().next().value);n.F.set(z,F=Fluss.feld(n,z))}const p=Fluss.weg(n,F,s);if(!p)return{grund:'kein Weg'};if(n.mal&&!aufWeg(n,p))return{grund:'kein Fahrweg'};return{weg:runde([a,...p.slice(1,-1),b])}}
function aufWeg(n,p){let ab=0,erst=true,ok=true;const ende=mitte=>{if(ab>(mitte?2:9))ok=false;ab=0};for(let i=1;i<p.length;i++){const l=Math.hypot(p[i][0]-p[i-1][0],p[i][1]-p[i-1][1]),m=Math.max(1,Math.ceil(l/.4));for(let q=0;q<m;q++){const c=n.zelle(p[i-1][0]+(p[i][0]-p[i-1][0])*(q+.5)/m,p[i-1][1]+(p[i][1]-p[i-1][1])*(q+.5)/m);if(n.eng[c])ab+=l/m;else if(ab){ende(!erst);erst=false}else erst=false}}ende(false);return ok}
function runde(p){p=p.filter((q,i)=>!i||Math.hypot(q[0]-p[i-1][0],q[1]-p[i-1][1])>.05);const o=[p[0]];for(let i=1;i<p.length-1;i++){const[a,b,c]=[p[i-1],p[i],p[i+1]],l=Math.hypot(a[0]-b[0],a[1]-b[1]),m=Math.hypot(c[0]-b[0],c[1]-b[1]),r=Math.min(1.1,l*.45,m*.45),s=[b[0]+(a[0]-b[0])/l*r,b[1]+(a[1]-b[1])/l*r],e=[b[0]+(c[0]-b[0])/m*r,b[1]+(c[1]-b[1])/m*r];for(let q=0;q<=6;q++){const t=q/6;o.push([(1-t)**2*s[0]+2*t*(1-t)*b[0]+t*t*e[0],(1-t)**2*s[1]+2*t*(1-t)*b[1]+t*t*e[1]])}}if(p.length>1)o.push(p.at(-1));return o}
// Punkt vor oder hinter dem Abstellplatz, von dem aus man gerade hineinfährt
function vorHeim(v){const d=v.t/2+Math.max(ART[v.art].rand,v.b/2+.12)+.15;let best=null;for(const s of[1,-1]){const x=v.x+Math.sin(v.w)*d*s,y=v.y+Math.cos(v.w)*d*s,c=nah(v.netz,x,y,1.2);if(c<0)continue;const[a,b]=v.netz.ort(c),f=Math.hypot(a-x,b-y);if(!best||f<best.f-.1)best={f,p:[a,b]}}return best?.p}
// Sucht einen Auftrag: v = Fahrzeug, ware(pl) = was dort steht, frei(pl) = nicht von anderen belegt
function auftrag(v,P,raeume,G,ware,frei){const A=ART[v.art],misch=a=>{for(let i=a.length-1;i>0;i--){const k=Math.random()*(i+1)|0;[a[i],a[k]]=[a[k],a[i]]}return a},nimmt=pl=>pl.h<=A.hub,heim=vorHeim(v);if(!heim)return{grund:'Der Platz zum Abstellen ist zugestellt'};
 const voll=misch(P.filter(p=>nimmt(p)&&p.art!='maschine'&&ware(p)&&frei(p))),leer=misch(P.filter(p=>nimmt(p)&&!ware(p)&&frei(p)));if(!voll.length)return{grund:P.some(p=>p.art!='maschine')?'Gerade nichts zu holen':'Stell ein Palettenregal dazu, dann gibt es etwas zu fahren'};
 // erst volle Palettenplätze räumen, dann aus dem Regal auf einen freien Palettenplatz, sonst zur Maschine
 const rang=p=>p.art=='platz'?0:1,ziel=q=>p=>q.art=='platz'?{fach:0,maschine:2,platz:3}[p.art]:{platz:0,maschine:1,fach:p.e.id==q.e.id?3:2}[p.art];voll.sort((a,b)=>rang(a)-rang(b));if(Math.random()<.4)voll.sort((a,b)=>rang(b)-rang(a));let grund='Vor dem Regal ist zu wenig Platz';let n=0;const gesehen=new Set();
 for(const q of voll){const s=stelle(q,v,raeume,G);if(!s)continue;const orte=q.r.id+q.e.id;if(gesehen.has(orte)&&n>3)continue;gesehen.add(orte);if(++n>7)break;const w1=route(v.netz,s.u,heim);if(!w1.weg){grund=w1.grund=='kein Fahrweg'?'Vom Fahrweg nicht erreichbar':'Kein Weg dorthin';continue}
  grund='Kein erreichbarer Platz zum Abladen';const z=ziel(q),l=leer.map(p=>[z(p)+Math.random()*.9,p]).sort((a,b)=>a[0]-b[0]),zuViel=new Map();let m=0;
  // Alle Wege führen zum selben Punkt vor dem Regal. So reicht eine Wegberechnung für alle Ziele
  for(const[,p]of l){const k=p.r.id+p.e.id,c=zuViel.get(k)||0;if(c>2)continue;const t=stelle(p,v,raeume,G);if(!t){zuViel.set(k,c+.25);continue}zuViel.set(k,c+1);if(++m>30)break;const her=route(v.netz,t.u,s.u);if(!her.weg)continue;const maschine=p.art=='maschine',w4=route(v.netz,maschine?s.u:t.u,heim);if(!w4.weg)continue;return{q,p,s,t,w1:w1.weg.slice().reverse(),w2:her.weg.slice().reverse(),w3:maschine?her.weg:null,w4:w4.weg,heim}}}
 return{grund}}
return{ART,RAUS,sauber,plaetze,stelle,netz,route,nah,vorHeim,auftrag,kennung}})();
