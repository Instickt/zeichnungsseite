// Alle Maße in Metern. x = Abstand von der Bürowand, y = Abstand von der Hallenwand, jeweils Mitte des Teils.
// b = Breite, t = Tiefe, h = Höhe, dreh = Winkel in Grad (0 = Bedienseite zeigt weg von der Hallenwand).
const RAUM={l:11.9,b:3.8,h:2.7}, TUER={band:5,breite:.95}, TUER2={von:.8,bis:1.75}, KLIMA=[[4.3,2.2],[8.8,2.2]];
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
const KATALOG=[['Arbeitsplätze',[
 {typ:'tisch',n:'Arbeitsplatz',b:1.6,t:.8,h:.85,pc:1,stuhl:1},{typ:'tisch',n:'Rechnerplatz',b:1.2,t:.8,h:.85,pc:1},
 {typ:'tisch',n:'Werkbank',b:1.6,t:.8,h:.85,holz:1},{typ:'tisch',n:'Beistelltisch',b:.8,t:.6,h:.72}]],
['Messgeräte',[
 {typ:'tisch',n:'Keyence IM-X',b:1.6,t:.8,h:.85,g:'key',pc:1,holz:1},{typ:'tisch',n:'Garant MM1',b:1.6,t:.8,h:.85,g:'mm1',pc:1,holz:1},
 {typ:'tisch',n:'Formtracer',b:1.6,t:.8,h:.85,g:'form',pc:1,holz:1},{typ:'tisch',n:'Inspectis',b:.8,t:.8,h:.85,g:'insp',pc:1},
 {typ:'oinspect',n:'ZEISS O-Inspect',b:1.09,t:1.35,h:2.03},{typ:'contura',n:'ZEISS Contura',b:1.48,t:1.92,h:2.66},
 {typ:'kasten',n:'Neues Gerät',b:1,t:1,h:1.5}]],
['Regale und Schränke',[
 {typ:'regal',n:'Regal',b:1,t:.5,h:2},{typ:'status',n:'Status-Regal',b:1,t:.5,h:2},{typ:'schrank',n:'Stahlschrank',b:.95,t:.5,h:1.95},
 {typ:'side',n:'Schrank weiß',b:.8,t:.45,h:1.15},{typ:'wasch',n:'Waschwagen',b:.6,t:.6,h:1.2},{typ:'wagen',n:'Transportwagen',b:.9,t:.6,h:.95}]],
['Zum Vergleichen',[{typ:'mensch',n:'Person',b:.5,t:.35,h:1.8}]]];
