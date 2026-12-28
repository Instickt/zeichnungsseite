// Zwei Handys spielen mehrere Runden: npx wrangler dev --local --port 8799, dann node test.cjs (U=Adresse für einen anderen Server)
const {chromium}=require('playwright'),A=require('assert');(async()=>{const U=process.env.U||'http://localhost:8799',b=await chromium.launch(),err=[];
const handy=async(w=390,h=760)=>{const c=await b.newContext({viewport:{width:w,height:h},isMobile:true,hasTouch:true});const p=await c.newPage();p.on('pageerror',e=>err.push(e.message));p.on('console',m=>m.type()==='error'&&err.push(m.text()));return p};
const sagt=(p,t)=>p.waitForFunction(t=>document.querySelector('#ansage').textContent===t,t,{timeout:8000});
const tipp=(p,i)=>p.click(`#brett button:nth-child(${i+1})`);
const a=await handy(),f=await handy(360,600);
await a.goto(U);await a.click('#los');await sagt(a,'Du bist dran');
await tipp(a,4);await sagt(a,'Jetzt den Link schicken');const link=a.url();
console.log(decodeURIComponent(await a.getAttribute('#wa','href')));
await f.goto(link);await sagt(f,'Du bist dran');await sagt(a,'Dein Freund ist dran');
await tipp(f,4);await tipp(f,0);await sagt(a,'Du bist dran');
await tipp(a,3);await sagt(f,'Du bist dran');await tipp(f,1);await sagt(a,'Du bist dran');await tipp(a,5);await sagt(a,'Du hast gewonnen!');await sagt(f,'Dein Freund hat gewonnen');
await f.click('#nochmal');await sagt(f,'Du bist dran');await sagt(a,'Dein Freund ist dran');
// Zuschauer, Neuladen, Weggehen
const z=await handy();await z.goto(link);await sagt(z,'Hier spielen schon zwei, du schaust zu');await tipp(z,0);
await tipp(f,0);await sagt(a,'Du bist dran');await a.reload();await sagt(a,'Du bist dran');A.equal(await a.textContent('#p0'),'1');
await f.goto('about:blank');await a.waitForFunction(()=>d1.textContent==='offline');await tipp(a,4);await sagt(a,'Dein Freund ist gerade weg');
await f.goto(link);await sagt(f,'Du bist dran');
for(const [p,i] of [[f,1],[a,2],[f,6],[a,3],[f,5],[a,7],[f,8]]){await sagt(p,'Du bist dran');await tipp(p,i)}
await sagt(a,'Unentschieden');await sagt(f,'Unentschieden');A.equal(await f.textContent('#p1'),'1');
for(const p of [a,f])A.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
const st=async(x,o)=>(await fetch(U+x,o)).status;A.deepEqual([await st('/x'),await st('/s/kurz'),await st(new URL(link).pathname+'/ws'),await st('/bild.png'),await st('/',{method:'POST'})],[404,404,426,200,405]);
const html=await (await fetch(link)).text();A(html.includes('og:image" content="'+U+'/bild.png'));
console.log('alles gut, Fehler:',err);await b.close()})().catch(e=>{console.log('FEHLER',e.message);process.exit(1)})
