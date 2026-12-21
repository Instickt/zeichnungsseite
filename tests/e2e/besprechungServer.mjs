/**
 * Prüft den Besprechungs-Server (server/besprechung/worker.js) direkt über HTTP/WebSocket.
 * Vorher starten:  cd server/besprechung && echo 'BETREIBER_CODE="testcode123"' > .dev.vars && npx wrangler dev --port 8787
 * Aufruf:          BESPRECHUNG_API=http://127.0.0.1:8787 BETREIBER_CODE=testcode123 node tests/e2e/besprechungServer.mjs
 */
import { reporter } from "./helpers.mjs";
const API = process.env.BESPRECHUNG_API ?? "http://127.0.0.1:8787";
const CODE = process.env.BETREIBER_CODE ?? "testcode123";
const ORIGIN = "http://localhost:5173";
const r = reporter();
const sha = async (s) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s))), (b) => b.toString(16).padStart(2, "0")).join("");
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

function person(room, hello) {
  const ws = new WebSocket(`${API.replace(/^http/, "ws")}/b/${room}/ws`, { headers: { Origin: ORIGIN } });
  const p = { ws, msgs: [], last: {}, closed: null };
  ws.onmessage = (e) => { const m = JSON.parse(e.data); p.msgs.push(m); p.last[m.t] = m; };
  ws.onclose = (e) => { p.closed = e.code; };
  ws.onopen = () => ws.send(JSON.stringify({ t: "hello", ...hello }));
  p.send = (m) => ws.send(JSON.stringify(m));
  p.wait = async (t, ms = 3000) => { const end = Date.now() + ms; while (Date.now() < end) { if (p.last[t]) return p.last[t]; await sleep(30); } return null; };
  p.fresh = (t) => { delete p.last[t]; };
  return p;
}
async function peer(p, name, ms = 3000) { const end = Date.now() + ms; while (Date.now() < end) { const x = p.last.peers?.peers.find((q) => q.name === name); if (x) return x; await sleep(30); } return null; }
const op = (a, body = {}) => fetch(`${API}/op/${a}`, { method: "POST", headers: { Origin: ORIGIN, "Content-Type": "application/json", "X-Betreiber": CODE }, body: JSON.stringify(body) }).then((x) => x.json());

const leitCode = "leit-" + Math.random();
const res = await fetch(`${API}/b`, { method: "POST", headers: { Origin: ORIGIN, "Content-Type": "application/json" }, body: JSON.stringify({ title: "Testrunde", max: 3, leit: await sha(leitCode), rules: { warteraum: true, neuStumm: true } }) });
const { id: room } = await res.json();
r.check("Raum anlegen", res.status === 201 && !!room);
const info = await (await fetch(`${API}/b/${room}`, { headers: { Origin: ORIGIN } })).json();
r.check("Einladungs-Info", info.title === "Testrunde" && info.max === 3, JSON.stringify(info));

const leit = person(room, { name: "Leitung", dev: "dev-leitung-1", leit: leitCode });
const w = await leit.wait("welcome");
r.check("Leitung kommt direkt herein", w?.role === "leitung");
r.check("Wege kommen mit dem Einlass (ohne Freigabe nur STUN)", Array.isArray(w?.ice) && w.ice.length > 0 && !JSON.stringify(w.ice).includes("turn:"));
const openIce = await (await fetch(`${API}/ice`, { headers: { Origin: ORIGIN } })).json();
r.check("Offenes /ice gibt keine TURN-Zugänge heraus", !JSON.stringify(openIce).includes("turn:"));
leit.send({ t: "ice" });
r.check("Erneuern über die Raumverbindung", !!(await leit.wait("ice")));
leit.fresh("ice"); leit.send({ t: "ice" });
r.check("…höchstens alle 20 Minuten", !(await leit.wait("ice", 800)));

const anna = person(room, { name: "Anna", dev: "dev-anna-0001" });
r.check("Teilnehmerin landet im Warteraum", !!(await anna.wait("wait")));
const wartend = await peer(leit, "Anna");
r.check("Leitung sieht die Wartende", wartend?.wartet === true);
leit.send({ t: "einlassen", id: wartend.id, ja: true });
const aw = await anna.wait("welcome");
r.check("Einlassen", aw?.role === "teil");
await sleep(150);
const annaP = leit.last.peers.peers.find((p) => p.name === "Anna");
r.check("Neue sind zuerst stumm", annaP.stumm === true);

anna.send({ t: "chat", text: "Hallo zusammen" });
const c = await leit.wait("chat");
r.check("Chat kommt an", c?.text === "Hallo zusammen" && c.name === "Anna");

leit.send({ t: "set", id: annaP.id, r: { chatten: false } });
await sleep(150);
anna.fresh("chat");
anna.send({ t: "chat", text: "darf ich nicht" });
r.check("Chat gesperrt wird eingehalten", (await anna.wait("no"))?.what === "chat");

leit.send({ t: "admin", id: annaP.id, on: true });
await sleep(150);
r.check("Sitzungsadmin ernennen", leit.last.peers.peers.find((p) => p.name === "Anna")?.role === "admin");

const bob = person(room, { name: "Bob", dev: "dev-bob-00001" });
await bob.wait("wait");
const bobW = await peer(anna, "Bob"); if (!bobW) { console.log(JSON.stringify(bob.msgs), JSON.stringify(anna.msgs.slice(-3))); }
anna.send({ t: "einlassen", id: bobW.id, ja: true });
r.check("Admin darf einlassen", !!(await bob.wait("welcome")));

const carl = person(room, { name: "Carl", dev: "dev-carl-0001" });
r.check("Raum voll (3 von 3)", (await carl.wait("denied"))?.why === "full");

bob.send({ t: "rtc", to: annaP.id, data: { sdp: "x" } });
r.check("Verbindungsdaten werden weitergereicht", (await anna.wait("rtc"))?.data?.sdp === "x");

bob.send({ t: "kick", id: annaP.id });
r.check("Teilnehmer darf nicht rauswerfen", (await bob.wait("no"))?.what === "rechte");

bob.send({ t: "chat", text: "verbotener Inhalt" });
await anna.wait("chat");
await sleep(100);
const bobMsg = anna.msgs.filter((m) => m.t === "chat").pop();
anna.send({ t: "report", about: bobW.id, msg: bobMsg.id, reason: "missbrauch", note: "bitte prüfen" });
r.check("Melden", !!(await anna.wait("reported")));

r.check("Falscher Betreiber-Code abgelehnt", (await fetch(`${API}/op/overview`, { method: "POST", headers: { Origin: ORIGIN, "X-Betreiber": "falsch" } })).status === 401);
const ov = await op("overview");
const myRoom = ov.rooms?.find((x) => x.id === room);
r.check("Betreiber sieht den Raum", myRoom?.count === 3, JSON.stringify(myRoom));
const rep = ov.reports?.find((x) => x.room === room);
r.check("Betreiber sieht die Meldung mit Chat-Zeile", rep?.reason === "missbrauch" && rep.msg?.text === "verbotener Inhalt" && rep.about?.name === "Bob");
r.check("Meldung verrät keine Geräte-Kennung", !JSON.stringify(ov.reports).includes("dev-bob"));

const peers = await op("peers", { room });
r.check("Betreiber sieht Teilnehmer", peers.peers?.length === 3);
await op("ban", { room, peer: bobW.id, dauer: "1w", reason: "Test" });
r.check("Betreiber sperrt Bob (Bob fliegt raus)", (await bob.wait("denied"))?.why === "banned");
const bob2 = person(room, { name: "Bob neu", dev: "dev-bob-00001" });
r.check("Gesperrtes Gerät kommt nicht wieder herein", (await bob2.wait("denied"))?.why === "banned");
const ov2 = await op("overview");
const ban = ov2.bans.find((b) => b.name === "Bob");
r.check("Sperrliste: 1 Woche", ban?.dauer === "1w" && ban.until > Date.now() + 6 * 864e5);
await op("unban", { id: ban.id });
// gleicher Anschluss (lokal) – ohne Sperre wieder erlaubt
const bob3 = person(room, { name: "Bob wieder", dev: "dev-bob-00001" });
r.check("Nach Entsperren wieder erlaubt", !!(await bob3.wait("wait")));
bob3.ws.close();

const opP = person(room, { name: "Betreiber", dev: "dev-op-000001", op: CODE });
r.check("Betreiber tritt sichtbar bei", (await opP.wait("welcome"))?.role === "betreiber");
r.check("Alle sehen den Hinweis", (await leit.wait("info", 2000)) && leit.msgs.some((m) => m.t === "info" && /Betreiber ist/.test(m.text)));

leit.send({ t: "end" });
r.check("Leitung beendet für alle", (await anna.wait("ended"))?.t === "ended");
await sleep(200);
const after = await (await fetch(`${API}/b/${room}`, { headers: { Origin: ORIGIN } })).json();
r.check("Raum ist danach weg", after.error === "weg");
const ov3 = await op("overview");
r.check("…auch aus der Übersicht", !ov3.rooms.some((x) => x.id === room));

// Haben alle den Raum verlassen, schließt er sich nach kurzer Zeit (lokal: LEER_MS=3000 in .dev.vars)
const LEER = Number(process.env.LEER_MS ?? 3000);
const leit2 = "leit-" + Math.random();
const { id: room2 } = await (await fetch(`${API}/b`, { method: "POST", headers: { Origin: ORIGIN, "Content-Type": "application/json" }, body: JSON.stringify({ title: "Leer", max: 3, leit: await sha(leit2), rules: { warteraum: false } }) })).json();
const l2 = person(room2, { name: "Leitung", dev: "dev-leitung-2", leit: leit2 });
await l2.wait("welcome");
const c2 = person(room2, { name: "Carla", dev: "dev-carla-0001" });
await c2.wait("welcome");
l2.ws.close();
await sleep(LEER + 2500);
r.check("Leitung geht: die anderen bleiben im Raum", c2.closed === null && !c2.last.ended);
c2.ws.close();
await sleep(LEER / 2);
const c3 = person(room2, { name: "Carla", dev: "dev-carla-0001" });
r.check("Kurz neu laden schadet nicht (Raum noch da)", !!(await c3.wait("welcome")));
c3.ws.close();
await sleep(LEER + 3000);
const gone2 = await (await fetch(`${API}/b/${room2}`, { headers: { Origin: ORIGIN } })).json();
r.check("Alle weg: Raum schließt sich von selbst", gone2.error === "weg", JSON.stringify(gone2));
process.exit(r.finish());
