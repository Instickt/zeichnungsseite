// Betreiber-Aufsicht direkt am Server prüfen. Vorher: wrangler dev -c wrangler.local.toml --port 8787
// (lokale Config mit Test-Betreiber-Code und -Schlüssel; echte Werte richtet Marcel bei Cloudflare ein.)
import { webcrypto as c } from "node:crypto";
import fs from "node:fs";
const API = "http://127.0.0.1:8787", O = { Origin: "http://localhost:4190" };
const d = JSON.parse(fs.readFileSync("/tmp/lt/op.json", "utf8"));
const fromB64u = (s) => Buffer.from(s.replace(/-/g,"+").replace(/_/g,"/"), "base64");
const b64u = (b) => Buffer.from(b).toString("base64").replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const hex = async (s) => Buffer.from(await c.subtle.digest("SHA-256", new TextEncoder().encode(s))).toString("hex");
const pub = await c.subtle.importKey("spki", fromB64u(d.pub), { name:"RSA-OAEP", hash:"SHA-256" }, false, ["encrypt"]);
const priv = await c.subtle.importKey("pkcs8", fromB64u(d.priv), { name:"RSA-OAEP", hash:"SHA-256" }, false, ["decrypt"]);
const sealOp = async (o) => b64u(await c.subtle.encrypt({ name:"RSA-OAEP" }, pub, new TextEncoder().encode(JSON.stringify(o))));
const openOp = async (s) => JSON.parse(new TextDecoder().decode(await c.subtle.decrypt({ name:"RSA-OAEP" }, priv, fromB64u(s))));
const E = { iv: "AAAAAAAAAAAAAAAA", ct: "Zm9v" };
let ok=0, bad=0; const check=(n,v)=>{v?ok++:bad++;console.log(v?"OK  ":"FAIL",n);};
function conn(url){const ws=new WebSocket(url,{headers:O});const msgs=[];ws.onmessage=(e)=>msgs.push(JSON.parse(e.data));return{ws,msgs,send:(m)=>ws.send(JSON.stringify(m)),wait:async(t,n=1)=>{for(let i=0;i<80;i++){const f=msgs.filter((m)=>m.t===t);if(f.length>=n)return f.at(-1);await new Promise((r)=>setTimeout(r,50));}return null;}};}

// Raum mit Betreiber-Schlüssel anlegen
const opBlob = await sealOp({ key: "GEHEIMERSCHLUESSEL", title: "Vertraulicher Raum" });
const r = await (await fetch(`${API}/r`, { method:"POST", headers:{...O,"Content-Type":"application/json"}, body: JSON.stringify({ owner: await hex("own"), edit: await hex("edi"), view: await hex("vie"), rules: {}, snap: E, op: opBlob }) })).json();
check("Raum angelegt", !!r.id);

// Betreiber listet alle Räume
check("ohne Betreiber-Code: kein Zugriff auf die Raumliste", (await fetch(`${API}/op/rooms?t=falsch`, { headers:O })).status === 403);
const list = await (await fetch(`${API}/op/rooms?t=${d.token}`, { headers:O })).json();
const entry = list.rooms.find((x) => x.id === r.id);
check("Betreiber sieht den Raum in der Liste", !!entry);
const info = await openOp(entry.op);
check("Betreiber entschlüsselt Titel und Raumschlüssel", info.title === "Vertraulicher Raum" && info.key === "GEHEIMERSCHLUESSEL");

// zwei normale Teilnehmer + Betreiber (SICHTBAR als „Betreiber")
const a = conn(`ws://127.0.0.1:8787/r/${r.id}/ws?t=edi&p=aa`);
const b = conn(`ws://127.0.0.1:8787/r/${r.id}/ws?t=vie&p=bb`);
const ha = await a.wait("hello"), hb = await b.wait("hello");
const spy = conn(`ws://127.0.0.1:8787/r/${r.id}/ws?t=${d.token}&op=1`);
const hs = await spy.wait("hello");
check("Betreiber kommt rein (hello op:true)", hs?.op === true);
check("Betreiber ist sichtbar in der Liste (als op)", hs.peers.length === 3 && hs.peers.some((p) => p.role === "op"));
const pa = await a.wait("peers");
check("Teilnehmer sehen den Betreiber (3 im Raum, einer op)", pa?.peers.length === 3 && pa.peers.some((p) => p.role === "op"));

// Betreiber liest mit
a.send({ t:"op", ref:1, m:E });
check("Betreiber sieht Änderungen mit", !!(await spy.wait("op")));
a.send({ t:"chat", m:E });
check("Betreiber liest den Chat mit", !!(await spy.wait("chat")));
// Betreiber arbeitet sichtbar mit: Änderung und Chat kommen bei den anderen an
const bOps = b.msgs.filter((m)=>m.t==="op").length, bChat = b.msgs.filter((m)=>m.t==="chat").length;
spy.send({ t:"op", ref:9, m:E });
spy.send({ t:"chat", m:E });
await new Promise((r) => setTimeout(r, 300));
check("Betreiber ändert und schreibt: kommt bei den Teilnehmern an", b.msgs.filter((m)=>m.t==="op").length === bOps + 1 && b.msgs.filter((m)=>m.t==="chat").length === bChat + 1);

// kein heimliches Mithören mehr: der Server kennt kein „spy"
const bRtc = a.msgs.filter((m)=>m.t==="rtc").length;
spy.send({ t:"spy", m:E });
await new Promise((r) => setTimeout(r, 300));
check("kein heimliches Mithoeren – Teilnehmer bekommen keine Ton-Anforderung", a.msgs.filter((m)=>m.t==="rtc").length === bRtc);

// Eingreifen: Teilnehmer rauswerfen, Raum beenden
spy.send({ t:"kick", who: ha.you });
check("Betreiber wirft einen Teilnehmer raus", !!(await a.wait("kicked")));
spy.send({ t:"close", by: E });
check("Betreiber beendet den Raum für alle", !!(await b.wait("gone")));
const gi = await fetch(`${API}/r/${r.id}/info?t=own`, { headers:O });
check("danach: Raum gelöscht", gi.status === 410);
const list2 = await (await fetch(`${API}/op/rooms?t=${d.token}`, { headers:O })).json();
check("gelöschter Raum ist aus der Liste", !list2.rooms.some((x) => x.id === r.id));

console.log(`${ok} OK, ${bad} FAIL`); process.exit(bad?1:0);
