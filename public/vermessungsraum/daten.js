// Alle Maße in Metern. x = Abstand von der Bürowand, y = Abstand von der Hallenwand, jeweils Mitte des Teils.
// b = Breite, t = Tiefe, h = Höhe, dreh = Winkel in Grad (0 = Bedienseite zeigt weg von der Hallenwand).
// Türen: wand o = y 0, u = gegenüber, l = x 0, r = Ende. von = Abstand von der Ecke bei x 0 bzw. y 0, band = Scharnier am Ende statt am Anfang.
const STARTRAUM={id:'start',n:'Vermessungsraum',l:11.9,b:3.8,h:2.7,tueren:[{wand:'o',von:4.05,breite:.95,band:1},{wand:'r',von:.8,breite:.95,zu:1}]};
const RAUM={...STARTRAUM}; // der Raum, der gerade offen ist
const wandNamen=r=>r.id=='start'?{o:'Hallenwand',r:'Endwand',u:'Gegenwand',l:'Bürowand',zu:'zur '}:{o:'Wand A',r:'Wand B',u:'Wand C',l:'Wand D',zu:'zu '};
const wandLaenge=(r,w)=>w=='o'||w=='u'?r.l:r.b;
// Klemmt Raum und Türen auf sinnvolle Maße
function raumSauber(r){if(!r||typeof r!='object')return null;const z=(v,a,b,s)=>v!=null&&v!==''&&Number.isFinite(+v)?Math.round(Math.min(b,Math.max(a,+v))*1000)/1000:s;
 const e={id:String(r.id||'').slice(0,40),n:String(r.n??'').trim().slice(0,40)||'Raum',l:z(r.l,1.5,30,6),b:z(r.b,1.5,20,4),h:z(r.h,2.3,6,2.7)};if(!e.id)return null;
 e.tueren=(Array.isArray(r.tueren)?r.tueren:[]).slice(0,8).filter(t=>t&&'orul'.includes(t.wand)&&t.wand).map(t=>{const W=wandLaenge(e,t.wand),tief=wandLaenge(e,t.wand=='o'||t.wand=='u'?'l':'o'),d={wand:t.wand,breite:z(t.breite,.6,Math.min(3,W-.2,t.aussen||t.zu?3:tief-.1),.95)};d.von=z(t.von,0,Math.round((W-d.breite)*1000)/1000,1);for(const k of['band','aussen','zu'])if(t[k])d[k]=1;return d});return e}
// Lage einer Tür: h = Scharnier, d = Richtung des geschlossenen Blatts, n = in den Raum, s = wohin sie aufgeht, w = größter Winkel
function tuerLage(r,t){const q=t.wand=='o'||t.wand=='u',u=q?[1,0]:[0,1],a=t.wand=='o'?[t.von,0]:t.wand=='u'?[t.von,r.b]:t.wand=='l'?[0,t.von]:[r.l,t.von],n=t.wand=='o'?[0,1]:t.wand=='u'?[0,-1]:t.wand=='l'?[1,0]:[-1,0],k=t.aussen?-1:1;
 const rest=t.band?wandLaenge(r,t.wand)-t.von-t.breite:t.von;return{a,u,n,h:t.band?[a[0]+u[0]*t.breite,a[1]+u[1]*t.breite]:a,d:t.band?[-u[0],-u[1]]:u,s:[n[0]*k,n[1]*k],w:t.aussen||rest>=t.breite*.27?105:90}}
const klimaOrte=r=>{if(r.l==11.9&&r.b==3.8)return[[4.3,2.2],[8.8,2.2]];const n=Math.max(1,Math.round(r.l/6)),m=Math.max(1,Math.round(r.b/6)),o=[];for(let i=0;i<n;i++)for(let k=0;k<m;k++)o.push([r.l*(i+.5)/n,r.b*(k+.5)/m]);return o};
const AUSGANG=[
{id:'ma1',typ:'tisch',n:'Büro 1',x:1.4,y:2.9,b:1.6,t:.8,h:.85,dreh:270,pc:1,stuhl:1},
{id:'ma2',typ:'tisch',n:'Büro 2',x:2.2,y:2.9,b:1.6,t:.8,h:.85,dreh:90,pc:1,stuhl:1},
{id:'ma3',typ:'tisch',n:'Büro 3',x:.9,y:.5,b:1.6,t:.8,h:.85,dreh:0,pc:1,stuhl:1},
{id:'ti',typ:'tisch',n:'Inspectis',x:2.2,y:.5,b:.8,t:.8,h:.85,dreh:0,g:'insp',pc:1},
{id:'status',typ:'status',n:'Status-Regal',x:3.25,y:.3,b:1,t:.5,h:2,dreh:0},
{id:'ein1',typ:'regal',n:'Eingang',x:5.83,y:.3,b:1,t:.5,h:2,dreh:0},
{id:'wasch',typ:'wasch',n:'Waschen',x:6.68,y:.35,b:.6,t:.6,h:1.2,dreh:0},
{id:'tf',typ:'tisch',n:'Formtracer',x:7.8,y:.5,b:1.6,t:.8,h:.85,dreh:0,g:'form',pc:1,holz:1},
{id:'tc',typ:'tisch',n:'PC Contura',x:9.25,y:.5,b:1.2,t:.8,h:.85,dreh:0,pc:1},
{id:'tk',typ:'tisch',n:'Keyence IM-X',x:4.5,y:3.3,b:1.6,t:.8,h:.85,dreh:180,g:'key',pc:1,sp:1,holz:1},
{id:'tm',typ:'tisch',n:'Garant MM1',x:6.2,y:3.3,b:1.6,t:.8,h:.85,dreh:180,g:'mm1',pc:1,sp:1,holz:1},
{id:'to',typ:'tisch',n:'PC O-Inspect',x:7.7,y:3.3,b:1.2,t:.8,h:.85,dreh:180,pc:1},
{id:'oi',typ:'oinspect',n:'ZEISS O-Inspect',x:9.095,y:2.925,b:1.09,t:1.35,h:2.03,dreh:180},
{id:'contura',typ:'contura',n:'ZEISS Contura',x:10.96,y:2.31,b:1.48,t:1.92,h:2.66,dreh:180}];
const GERAETE={'':'Nichts',key:'Keyence IM-X',mm1:'Garant MM1',form:'Formtracer',insp:'Inspectis'};
