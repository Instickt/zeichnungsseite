// Überschlag des Kühlbedarfs. Keine Berechnung nach VDI 2078. Leistungen in Watt, Temperaturen in °C.
const Kuehlung=(()=>{
const START={soll:21,halle:30,personen:null,licht:null,wechsel:1};
// [höchste Abwärme, übliche Abwärme]. Zeiss: Datenblätter (Contura 2200 kJ/h und 200 W, O-Inspect 2160 kJ/h und 170 W),
// Keyence: 24 V × 7,5 A laut Hersteller. MM1, Formtracer, Inspectis und Rechner sind angenommen.
const GERAET={key:[180,180],mm1:[100,100],form:[100,100],insp:[20,20]},GROSS={contura:[611,200],oinspect:[600,170],kasten:[500,500]};
const PC=[150,150],BUERO=[180,180];
function abwaerme(e){if(e.w!=null)return[e.w,e.w];if(GROSS[e.typ])return GROSS[e.typ];if(e.typ=='db')return DB[e.k].w||[0,0];let r=[0,0];const plus=a=>r=[r[0]+a[0],r[1]+a[1]];if(e.typ=='tisch'){if(e.g)plus(GERAET[e.g]||DB[e.g].w||[0,0]);if(e.pc)plus(e.stuhl?BUERO:PC)}return r}
// Kommt die Zahl ganz aus einem Datenblatt? Rechner auf dem Tisch sind immer angenommen.
const belegt=e=>e.w!=null||e.typ=='contura'||e.typ=='oinspect'||e.typ=='db'&&!!DB[e.k].q?.includes('w')||e.typ=='tisch'&&!e.pc&&(e.g=='key'||!!DB[e.g]?.q?.includes('w'));
// Wärmedurchgang: Glas und Platten der Wände zur Halle, Decke. Übergang innen/außen je 0,13 m²K/W.
const ua=()=>{const u=2*(RAUM.l+RAUM.b);return u*(RAUM.h-.95)*3.8+u*.95*2+RAUM.l*RAUM.b*1.5},RESERVE=1.15;
const zahl=(v,a,b,s)=>v!=null&&v!==''&&Number.isFinite(+v)?Math.min(b,Math.max(a,+v)):s;
const sauber=k=>({soll:Math.round(zahl(k?.soll,20,23,START.soll)),halle:zahl(k?.halle,10,45,START.halle),personen:k?.personen==null||k.personen===''?null:Math.round(zahl(k.personen,0,500,0)),licht:zahl(k?.licht,0,1e9,null),wechsel:zahl(k?.wechsel,0,20,START.wechsel)});
function rechne(teile,k){const da=teile.filter(t=>!t.aus),pers=k.personen??da.filter(t=>t.stuhl).length,dT=k.halle-k.soll,licht=k.licht??Math.round(RAUM.l*RAUM.b)*10,max=da.reduce((s,t)=>s+abwaerme(t)[0],0),normal=da.reduce((s,t)=>s+abwaerme(t)[1],0);
 const fest=[['Wände und Decke zur Halle',ua()*dT],['Luft aus der Halle',.34*RAUM.l*RAUM.b*RAUM.h*k.wechsel*dT],['Personen',pers*120],['Beleuchtung',licht]],rest=fest.reduce((s,f)=>s+f[1],0);
 const last=Math.max(0,max+rest);return{pers,licht,dT,zeilen:[['Geräte und Rechner',max],...fest],last,normal:Math.max(0,normal+rest),leistung:Math.ceil(last*RESERVE/100-1e-9)/10}}
const kw=w=>(w/1000).toLocaleString('de-DE',{minimumFractionDigits:1,maximumFractionDigits:1});
// Was die Hersteller an Raumtemperatur verlangen
function grenzen(teile,soll){const da=teile.filter(t=>!t.aus),r=[];if(soll>22&&da.some(t=>t.typ=='contura'||t.typ=='oinspect'))r.push('Zeiss nennt für genaues Messen 18 bis 22 °C. Nur eine Contura mit der Option HTG darf bis 26 °C.');if(soll>21&&da.some(t=>t.g=='mm1'))r.push('Garant nennt für die Genauigkeit des MM1 20 °C, höchstens 1 Grad Abweichung.');return r}
return{START,sauber,rechne,abwaerme,belegt,kw,grenzen,RESERVE}})();
