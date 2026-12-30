// Lageplan auf A4 quer im größten passenden Maßstab. Eine Zeichnung, zwei Ausgaben: SVG für die Vorschau, PDF zum Drucken. Einheit: mm.
const Lageplan=(()=>{
const PW=297,PH=210,R0=29.5,RB=PW-2*R0; // R0 = Rand für Text
let M=20,X0=R0,MS=50; // 1 m = M mm im Maßstab 1:MS
const c2=document.createElement('canvas').getContext('2d');
const breite=(t,g,f)=>{c2.font=`${f?'700 ':''}100px Arial,Helvetica,sans-serif`;return c2.measureText(t).width/100*g}; // g = Schriftgröße in mm
const komma=v=>(Math.round(v*100)/100).toFixed(2).replace('.',',');
function blatt(){const o=[];return{o,linie:(x1,y1,x2,y2,w=.2,c='#111',d)=>o.push({a:'l',x1,y1,x2,y2,w,c,d}),form:(p,f,c='#111',w=.25)=>o.push({a:'p',p,f,c,w}),text:(t,x,y,g=3,{fett,mitte,rechts,weiss,c='#111',max}={})=>{t=String(t);if(max){const voll=t;while(t.length>1&&breite(t,g,fett)>max)t=t.slice(0,-1);if(t!=voll)t=t.slice(0,-1).trimEnd()+'…'}const b=breite(t,g,fett);const l=mitte?x-b/2:rechts?x-b:x;if(weiss)o.push({a:'p',p:[[l-.5,y-g*.8],[l+b+.5,y-g*.8],[l+b+.5,y+g*.25],[l-.5,y+g*.25]],f:'#ffffff',c:null,w:0});o.push({a:'t',t,x:l,y,g,fett,c})}}}
const pfeil=(z,x1,y1,x2,y2)=>{const l=Math.hypot(x2-x1,y2-y1);z.linie(x1,y1,x2,y2,.18,'#0a4fc0');if(l<.01)return;const u=(x2-x1)/l,v=(y2-y1)/l,s=Math.min(1.5,l/2.2);for(const[x,y,k]of[[x1,y1,1],[x2,y2,-1]])z.form([[x,y],[x+k*u*s-v*s*.3,y+k*v*s+u*s*.3],[x+k*u*s+v*s*.3,y+k*v*s-u*s*.3]],'#0a4fc0',null,0)};
function kreis(x,y,r){const p=[];for(let i=0;i<28;i++)p.push([x+r*Math.cos(i*Math.PI/14),y+r*Math.sin(i*Math.PI/14)]);return p}
// Kürzester Abstand zweier Umrisse, die sich nicht schneiden: immer von einer Ecke zu einer Kante
const abstand=(P,Q)=>{let m=Infinity;for(const[A,Z]of[[P,Q],[Q,P]])for(const p of A)Z.forEach((a,i)=>{const b=Z[(i+1)%Z.length],u=b[0]-a[0],v=b[1]-a[1],k=Math.max(0,Math.min(1,((p[0]-a[0])*u+(p[1]-a[1])*v)/(u*u+v*v)));m=Math.min(m,Math.hypot(p[0]-a[0]-k*u,p[1]-a[1]-k*v))});return m};
// Abstand zur nächsten Quer- und Längswand sowie zum nächsten Teil
function masse(teile,H){return teile.map((e,i)=>{const h=H.huelle(e),l=h.x0,r=RAUM.l-h.x1,o=h.y0,u=RAUM.b-h.y1;let nah=null;for(const t of teile){if(t===e)continue;const d=H.schneidet(e,t)?0:abstand(H.ecken(e),H.ecken(t));if(!nah||d<nah.d)nah={d,n:t.n}}
 return{e,nr:i+1,h,links:l<=r,quer:Math.max(0,Math.min(l,r)),oben:o<=u,laengs:Math.max(0,Math.min(o,u)),nah}})}
function kopf(z,seite,von,datum){z.text('Lageplan '+RAUM.n,R0,14,6,{fett:1,max:135});z.text(`Raum ${komma(RAUM.l)} × ${komma(RAUM.b)} × ${komma(RAUM.h)} m`,R0,19.5,3.2);z.text(`Maßstab 1:${MS} auf A4 quer, Druck in Originalgröße (100 %)`,PW-R0,14,3.2,{rechts:1});z.text(`Stand ${datum}, Seite ${seite} von ${von}`,PW-R0,19.5,3.2,{rechts:1})}
function zeichne(alle,H){MS=[25,50,75,100,125,150,200,250,300].find(m=>RAUM.l*1000/m<=RB+.5&&RAUM.b*1000/m<=78)||300;M=1000/MS;X0=(PW-RAUM.l*M)/2;const N=wandNamen(RAUM),start=RAUM.id=='start',teile=alle.filter(t=>!t.aus),m=masse(teile,H),jetzt=new Date(),datum=jetzt.toLocaleDateString('de-DE')+', '+jetzt.toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})+' Uhr';
 const JE=25,seiten=1+Math.max(1,Math.ceil(m.length/JE)),z=blatt(),Y0=71,Y1=Y0+RAUM.b*M,X1=X0+RAUM.l*M,X=v=>X0+v*M,Y=v=>Y0+v*M;kopf(z,1,seiten,datum);
 const eng=new Set();teile.forEach((a,i)=>teile.slice(i+1).forEach(b=>{if(H.schneidet(a,b)){eng.add(a);eng.add(b)}}));if(eng.size)z.text('Achtung, diese Teile liegen ineinander: '+[...eng].map(e=>e.n).join(', '),R0,25.5,3.2,{fett:1,c:'#d4002a',max:RB});
 // Wände und Türen
 const W=1.4,wand=(a,b,c,d)=>z.form([[a,b],[c,b],[c,d],[a,d]],'#33383c',null,0);
 wand(X0-W,Y0-W,X1+W,Y0);wand(X0-W,Y1,X1+W,Y1+W);wand(X0-W,Y0,X0,Y1);wand(X1,Y0,X1+W,Y1);
 for(const t of RAUM.tueren){const q=tuerLage(RAUM,t),x0=X(q.a[0]),y0=Y(q.a[1]),x1=X(q.a[0]+q.u[0]*t.breite),y1=Y(q.a[1]+q.u[1]*t.breite),wx=-q.n[0]*W,wy=-q.n[1]*W;z.form([[x0,y0],[x1,y1],[x1+wx,y1+wy],[x0+wx,y0+wy]],'#ffffff',t.zu?'#111':null,t.zu?.2:0);if(t.zu)continue;
  let p=null;for(let i=0;i<=24;i++){const w=i/24*q.w*Math.PI/180,c=[X(q.h[0]+t.breite*(q.d[0]*Math.cos(w)+q.s[0]*Math.sin(w))),Y(q.h[1]+t.breite*(q.d[1]*Math.cos(w)+q.s[1]*Math.sin(w)))];if(p)z.linie(...p,...c,.12,'#777');p=c}z.linie(X(q.h[0]),Y(q.h[1]),...p,.5,'#111')}
 // Teile
 for(const k of m){const e=k.e,w=e.dreh*Math.PI/180,p=H.ecken(e).map(q=>[X(q[0]),Y(q[1])]);z.form(p,eng.has(e)?'#ffc9d2':e.typ=='tisch'?'#f3f3f0':e.typ=='contura'||e.typ=='oinspect'||e.typ=='kasten'||e.typ=='db'&&DB[e.k].w?'#dbe6f3':'#fff0b8',eng.has(e)?'#d4002a':'#111',eng.has(e)?.6:.3);
  const f=[Math.sin(w),Math.cos(w)],s=[Math.cos(w),-Math.sin(w)];const v=[e.x+f[0]*e.t/2,e.y+f[1]*e.t/2];z.linie(X(v[0]-s[0]*e.b*.42),Y(v[1]-s[1]*e.b*.42),X(v[0]+s[0]*e.b*.42),Y(v[1]+s[1]*e.b*.42),.8);
  if(e.stuhl)z.form(kreis(X(e.x+f[0]*(e.t/2+.27)),Y(e.y+f[1]*(e.t/2+.27)),4.4*M/20),null,'#777',.2)}
 // Maße zur nächsten Längswand
 const aussen={o:[],u:[]};for(const k of m){const cx=X((k.h.x0+k.h.x1)/2),a=k.oben?Y0:Y(k.h.y1),b=k.oben?Y(k.h.y0):Y1;if(k.laengs<.005)continue;const x=cx;pfeil(z,x,a,x,b);
  if(k.laengs>=.35)z.text(komma(k.laengs),x,(a+b)/2+1,2.7,{mitte:1,weiss:1,c:'#0a4fc0'});else aussen[k.oben?'o':'u'].push([x,komma(k.laengs)])}
 for(const[s,l]of Object.entries(aussen)){l.sort((a,b)=>a[0]-b[0]);let bis=-9;for(const[x,t]of l){const b=breite(t,2.7),q=Math.max(x,bis+b/2+1);z.text(t,q,s=='o'?Y0-W-1.2:Y1+W+3.2,2.7,{mitte:1,c:'#0a4fc0'});bis=q+b/2}}
 // Maße zur nächsten Querwand, gestaffelt; das kürzeste Maß liegt am Raum
 for(const oben of[true,false])for(const links of[true,false]){const l=m.filter(k=>k.oben==oben&&k.links==links&&k.quer>=.005).sort((a,b)=>a.quer-b.quer);const st=Math.min(4.6,33/Math.max(1,l.length));let i=0,letzt=null;for(const k of l){if(letzt!=null&&Math.abs(k.quer-letzt)<.005)continue;letzt=k.quer;const y=oben?Y0-W-6.5-i*st:Y1+W+7.5+i*st,w=links?X0:X1,x=X(links?k.h.x0:k.h.x1);i++;
  z.linie(x,oben?Y0-W-4:Y1+W+4,x,oben?y-1:y+1,.1,'#0a4fc0');z.linie(x,oben?Y0:Y1,x,oben?Y(k.h.y0):Y(k.h.y1),.08,'#0a4fc0',1);pfeil(z,w,y,x,y);const t=komma(k.quer),b=breite(t,2.7);
  if(Math.abs(x-w)>b+4)z.text(t,(w+x)/2,y+.95,2.7,{mitte:1,weiss:1,c:'#0a4fc0'});else z.text(t,links?w-1.5:w+1.5,y+.95,2.7,{rechts:links,c:'#0a4fc0'})}
  if(l.length){const y=oben?Y0-W-5.5-i*st:Y1+W+6.5+i*st;z.linie(links?X0:X1,oben?Y0-W:Y1+W,links?X0:X1,y,.1,'#0a4fc0')}}
 // Beschriftung zuletzt, damit sie lesbar bleibt
 for(const k of m){const e=k.e,b=(k.h.x1-k.h.x0)*M-1.5,x=X(e.x),y=Y(e.y);z.form(kreis(x,y-2.2,2.3),'#111111',null,0);z.text(k.nr,x,y-1.25,2.8,{fett:1,mitte:1,c:'#ffffff'});
  const w=e.n.split(' '),zeilen=[''];for(const s of w){const t=(zeilen.at(-1)+' '+s).trim();if(breite(t,2.6)<=b||!zeilen.at(-1))zeilen[zeilen.length-1]=t;else zeilen.push(s)}zeilen.slice(0,3).forEach((t,i)=>z.text(t,x,y+3+i*2.8,2.6,{mitte:1,max:Math.max(b+1,11.6)}))}
 const wn=(t,x,y)=>z.text(t,x,y,2.8,{mitte:1,fett:1,weiss:1});wn(N.l,X0+10,(Y0+Y1)/2-1);wn(N.r,X1-10,Y0+4.5);wn(N.u,X(RAUM.l*.27),Y1-1.6);if(!start)wn(N.o,X(RAUM.l*.5),Y0+4.5);for(const t of RAUM.tueren){const q=tuerLage(RAUM,t),x=X(q.a[0]+q.u[0]*t.breite/2);if(t.wand=='o')z.text(start?'Hallentür':'Tür',x,Y0-W-1.2,2.6,{mitte:1,weiss:1});if(t.wand=='u')z.text('Tür',x,Y1+W+3.2,2.6,{mitte:1,weiss:1})}
 const yG=190;pfeil(z,X0,yG,X1,yG);z.linie(X0,yG-2,X0,yG+2,.2);z.linie(X1,yG-2,X1,yG+2,.2);z.text(komma(RAUM.l)+' m',PW/2,yG+1,3.2,{mitte:1,weiss:1,fett:1});
{const q=X1+W+11;pfeil(z,q,Y0,q,Y1);z.linie(q-2,Y0,q+2,Y0,.2);z.linie(q-2,Y1,q+2,Y1,.2);z.text(komma(RAUM.b)+' m',q,(Y0+Y1)/2+1,3.2,{mitte:1,weiss:1,fett:1})}
 z.text('Alle Maße in Metern, jeweils zur nächsten Wand. Dicke Kante: Bedienseite. Kreis: Stuhl.'+(start?' Oben ist die Hallenwand.':''),R0,197,2.8);
 z.text(start?'Türbreite, zweite Tür und einige Gerätemaße sind geschätzt. Vor dem Aufstellen nachmessen.':'Türen: '+(RAUM.tueren.map(t=>`${N[t.wand]}, ${komma(t.breite)} breit, ${komma(t.von)} ${N.zu}${N[t.wand=='o'||t.wand=='u'?'l':'o']}`).join('; ')||'keine')+'. Vor dem Aufstellen nachmessen.',R0,201.2,2.8);
 const seitenListe=[z.o];
 for(let s=0;s<seiten-1;s++){const t=blatt();kopf(t,s+2,seiten,datum);const sp=[[0,'Nr.'],[9,'Teil'],[58,'Breite × Tiefe × Höhe'],[100,'Nächste Querwand'],[140,'Nächste Längswand'],[184,'Nächstes Teil']];let y=30;for(const[x,n]of sp)t.text(n,R0+x,y,3.1,{fett:1});t.linie(R0,y+1.8,PW-R0,y+1.8,.5);
  m.slice(s*JE,(s+1)*JE).forEach(k=>{y+=6;const e=k.e;const zz=[k.nr,e.n,`${komma(e.b)} × ${komma(e.t)} × ${komma(e.h)}`+(e.dreh%90?`, ${e.dreh}°`:''),`${komma(k.quer)} ${N.zu}${k.links?N.l:N.r}`,`${komma(k.laengs)} ${N.zu}${k.oben?N.o:N.u}`,k.nah?(k.nah.d?`${komma(k.nah.d)} zu ${k.nah.n}`:H.schneidet(e,teile.find(q=>q.n==k.nah.n&&q!==e)||e)?`überschneidet ${k.nah.n}`:`0,00 zu ${k.nah.n}`):''];zz.forEach((v,i)=>t.text(v,R0+sp[i][0],y,3,{fett:i==1,max:(sp[i+1]?.[0]??238)-sp[i][0]-2}));t.linie(R0,y+1.8,PW-R0,y+1.8,.1,'#999')});
  if(s==seiten-2){y+=8;t.text('Alle Maße in Metern. '+(start?'„Gegenwand“ ist die Längswand gegenüber der Hallentür. ':'')+'Bei Tischen ist die Höhe die Tischhöhe ohne Gerät.',R0,y,2.8);const aus=alle.filter(q=>q.aus).map(q=>q.n);t.text(H.kuehlung,R0,y+4.5,2.8,{max:238});if(aus.length)t.text('Ausgeblendet und nicht im Plan: '+aus.join(', '),R0,y+9,2.8,{max:238})}
  seitenListe.push(t.o)}
 return seitenListe}
const esc=t=>String(t).replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`),r3=v=>+v.toFixed(3);
const svg=o=>`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PW} ${PH}" width="${PW}mm" height="${PH}mm"><rect width="${PW}" height="${PH}" fill="#fff"/>`+o.map(e=>e.a=='l'?`<line x1="${r3(e.x1)}" y1="${r3(e.y1)}" x2="${r3(e.x2)}" y2="${r3(e.y2)}" stroke="${e.c}" stroke-width="${e.w}"${e.d?` stroke-dasharray="${e.d}"`:''}/>`:e.a=='p'?`<polygon points="${e.p.map(q=>q.map(r3).join()).join(' ')}" fill="${e.f||'none'}"${e.c?` stroke="${e.c}" stroke-width="${e.w}"`:''}/>`:`<text x="${r3(e.x)}" y="${r3(e.y)}" font-size="${e.g}" font-family="Arial,Helvetica,sans-serif"${e.fett?' font-weight="700"':''} fill="${e.c}">${esc(e.t)}</text>`).join('')+'</svg>';
// Kleines PDF mit den eingebauten Helvetica-Schriften
const WIN={'€':128,'‚':130,'„':132,'…':133,'‘':145,'’':146,'“':147,'”':148,'–':150,'—':151,'×':215,'°':176};
const zk=t=>[...t].map(c=>{const n=WIN[c]||c.charCodeAt(0);if(n>255)return'?';return n>126||n<32||'()\\'.includes(c)?'\\'+n.toString(8).padStart(3,'0'):c}).join('');
function pdf(seiten){const k=72/25.4,f=v=>(v*k).toFixed(2),y=v=>((PH-v)*k).toFixed(2),rgb=c=>[1,3,5].map(i=>(parseInt((c.length==4?'#'+[...c.slice(1)].map(q=>q+q).join(''):c).substr(i,2),16)/255).toFixed(3)).join(' ');
 const obj=[];const n=seiten.length;obj[1]='<</Type/Catalog/Pages 2 0 R/ViewerPreferences<</PrintScaling/None>>>>';obj[2]=`<</Type/Pages/Count ${n}/Kids[${seiten.map((_,i)=>`${5+i*2} 0 R`).join(' ')}]>>`;obj[3]='<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>';obj[4]='<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold/Encoding/WinAnsiEncoding>>';
 seiten.forEach((o,i)=>{const s=o.map(e=>e.a=='l'?`${rgb(e.c)} RG ${f(e.w)} w [${e.d?f(e.d):''}] 0 d ${f(e.x1)} ${y(e.y1)} m ${f(e.x2)} ${y(e.y2)} l S`:e.a=='p'?`[] 0 d ${e.f?rgb(e.f)+' rg ':''}${e.c?rgb(e.c)+' RG '+f(e.w)+' w ':''}${e.p.map((q,j)=>`${f(q[0])} ${y(q[1])} ${j?'l':'m'}`).join(' ')} h ${e.f&&e.c?'B':e.f?'f':'S'}`:`BT ${rgb(e.c)} rg /F${e.fett?2:1} ${f(e.g)} Tf ${f(e.x)} ${y(e.y)} Td (${zk(e.t)}) Tj ET`).join('\n');
  obj[5+i*2]=`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${f(PW)} ${f(PH)}]/Resources<</Font<</F1 3 0 R/F2 4 0 R>>>>/Contents ${6+i*2} 0 R>>`;obj[6+i*2]=`<</Length ${s.length}>>\nstream\n${s}\nendstream`});
 let t='%PDF-1.4\n';const pos=[];for(let i=1;i<obj.length;i++){pos[i]=t.length;t+=`${i} 0 obj\n${obj[i]}\nendobj\n`}const x=t.length;t+=`xref\n0 ${obj.length}\n0000000000 65535 f \n`+pos.slice(1).map(p=>String(p).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<</Size ${obj.length}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`;return new Blob([t],{type:'application/pdf'})}
return{zeichne,svg,pdf}})();
