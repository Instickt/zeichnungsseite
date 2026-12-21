// Live-Raum-Server direkt prüfen (echte Cloudflare-Laufzeit lokal): cd server/live && npx wrangler dev --port 8787
import { webcrypto as c } from "node:crypto";
const API = "http://127.0.0.1:8787", O = { Origin: "http://localhost:4190" };
const hex = async (s) => Buffer.from(await c.subtle.digest("SHA-256", new TextEncoder().encode(s))).toString("hex");
const E = { iv: "AAAAAAAAAAAAAAAA", ct: "Zm9v" };
let ok = 0, bad = 0; const check = (n, v) => { v ? ok++ : bad++; console.log(v ? "OK  " : "FAIL", n); };
const r = await fetch(`${API}/r`, { method: "POST", headers: { ...O, "Content-Type": "application/json" }, body: JSON.stringify({ owner: await hex("own"), edit: await hex("edi"), view: await hex("vie"), rules: {}, snap: E }) });
const { id } = await r.json(); check("Raum angelegt " + id, r.status === 201 && id);
check("fremde Herkunft abgelehnt", (await fetch(`${API}/r`, { method: "POST", headers: { Origin: "https://boese.example" }, body: "{}" })).status === 403);
function conn2(room, tok) { const ws = new WebSocket(`ws://127.0.0.1:8787/r/${room}/ws?t=${tok}`, { headers: O }); const msgs = []; ws.onmessage = (e) => msgs.push(JSON.parse(e.data)); return { ws, msgs, wait: async (t) => { for (let i = 0; i < 60; i++) { const f = msgs.find((m) => m.t === t); if (f) return f; await new Promise((r) => setTimeout(r, 50)); } return null; } }; }
function conn(tok, p = "") {
  const ws = new WebSocket(`ws://127.0.0.1:8787/r/${id}/ws?t=${tok}&p=${p}`, { headers: O });
  const msgs = []; ws.onmessage = (e) => msgs.push(JSON.parse(e.data));
  return { ws, msgs, wait: async (t, n = 1) => { for (let i = 0; i < 60; i++) { if (msgs.filter((m) => m.t === t).length >= n) return msgs.filter((m) => m.t === t).at(-1); await new Promise((r) => setTimeout(r, 50)); } return null; }, send: (m) => ws.send(JSON.stringify(m)) };
}
const inf = await (await fetch(`${API}/r/${id}/info?t=vie`, { headers: O })).json();
check("Restzeit abfragbar: rund 30 Tage", Math.abs(inf.expires - Date.now() - 30 * 864e5) < 120000);
check("Restzeit nur mit gültigem Link", (await fetch(`${API}/r/${id}/info?t=falsch`, { headers: O })).status === 403);
const adm = (t, body) => fetch(`${API}/r/${id}/admin?t=${t}`, { method: "POST", headers: { ...O, "Content-Type": "application/json" }, body: JSON.stringify(body) });
check("Einstellungen von außen nur mit Besitzer-Link", (await adm("edi", { action: "rules", rules: { max: 2 } })).status === 403);
check("Besitzer stellt Personenzahl ein (2–15, Grundeinstellung 3)", (await (await adm("own", { action: "rules", rules: { max: 99 } })).json()).rules.max === 15 && (await (await adm("own", { action: "rules", rules: {} })).json()).rules.max === 3);
const o = conn("own", "ownerdev"), e = conn("edi", "kollegedev"), v = conn("vie", "kundedev");
const ho = await o.wait("hello"), he = await e.wait("hello"), hv = await v.wait("hello");
check("Rollen", ho?.role === "owner" && he?.role === "edit" && hv?.role === "view");
check("Startstand kommt mit", JSON.stringify(he.snap) === JSON.stringify(E));
const x = conn("edi"); check("4. Person: Raum voll", (await x.wait("full"))?.max === 3);
const bad1 = conn("falsch"); check("falscher Link abgelehnt", (await bad1.wait("denied"))?.what === "link");
e.send({ t: "op", ref: 1, m: E }); check("Bearbeiter-Änderung kommt beim Besitzer an", !!(await o.wait("op"))); check("Bestätigung", (await e.wait("ack"))?.ref === 1);
v.send({ t: "op", ref: 2, m: E }); check("Ansehen-Link darf nicht ändern", (await v.wait("denied"))?.what === "edit");
v.send({ t: "chat", m: E }); check("Chat vom Zuschauer (Regel: alle)", !!(await o.wait("chat")));
o.send({ t: "rules", rules: { editing: false, chat: "bearbeiter", voice: "aus" } }); await e.wait("rules");
e.send({ t: "op", ref: 3, m: E }); check("gesperrt: Bearbeiter darf nicht mehr ändern", (await e.wait("denied"))?.what === "edit");
v.send({ t: "chat", m: E }); check("Chat nur Bearbeiter: Zuschauer abgelehnt", (await v.wait("denied", 2))?.what === "chat");
e.send({ t: "rtc", to: o.msgs[0].you, m: E }); check("Sprechen aus: abgelehnt", (await e.wait("denied", 2))?.what === "voice");
o.send({ t: "rules", rules: {} }); await e.wait("rules", 2);
e.send({ t: "rtc", to: ho.you, m: E }); check("Sprechdaten werden weitergereicht", (await o.wait("rtc"))?.from === he.you);
e.send({ t: "prop", m: E }); check("Datei-Vorschlag geht an die anderen", (await o.wait("prop"))?.from === he.you && !!(await v.wait("prop")));
v.send({ t: "prop", m: E }); check("Zuschauer kann nichts vorschlagen", (await v.wait("denied", 3))?.what === "edit");
o.send({ t: "perm", who: hv.you, perm: { edit: true } }); await v.wait("peers", 2);
v.send({ t: "op", ref: 9, m: E }); check("Einzelrecht: Zuschauer darf jetzt ändern", (await v.wait("ack"))?.ref === 9);
const pv = (await o.wait("peers", 3)).peers.find((p) => p.id === hv.you); check("Teilnehmerliste zeigt Einzelrecht, aber keine Geräte-Kennung", pv?.perm?.edit === true && !("pid" in pv));
o.send({ t: "perm", who: he.you, perm: { chat: false } }); await e.wait("peers", 3);
e.send({ t: "chat", m: E }); check("Einzelrecht: Bearbeiter darf nicht schreiben", (await e.wait("denied", 3))?.what === "chat");
e.send({ t: "perm", who: hv.you, perm: { edit: false } }); check("nur der Besitzer setzt Rechte", (await e.wait("denied", 4))?.what === "perm");
o.send({ t: "mute", who: he.you }); check("Besitzer schaltet stumm", !!(await e.wait("muted")));
o.send({ t: "kick", who: hv.you }); check("Besitzer nimmt Zuschauer raus", !!(await v.wait("kicked")));
e.send({ t: "kick", who: ho.you }); check("Bearbeiter darf niemanden rausnehmen", (await e.wait("denied", 5))?.what === "kick");
const vb = conn("vie", "kundedev"); check("Rausgeworfenes Gerät kommt nicht wieder rein", !!(await vb.wait("kicked")));
const e1 = conn("edi", "kollegedev"); const he1 = await e1.wait("hello"); check("Einzelrecht gilt auch nach Wiederkommen", he1.peers.find((p) => p.id === he1.you)?.perm?.chat === false); e1.ws.close(); await new Promise((r) => setTimeout(r, 300));
const v2 = conn("vie"); check("Platz wieder frei", !!(await v2.wait("hello")));
const h2 = await v2.wait("hello"); check("Neuer sieht gespeicherte Änderungen + Chat", h2.ops.length === 2 && h2.chat.length === 1);
o.send({ t: "relink", edit: await hex("edi2"), view: await hex("vie2") }); check("Neue Links: alle anderen raus", !!(await e.wait("kicked")) && !!(await v2.wait("kicked")));
const old = conn("edi"); check("alter Link gilt nicht mehr", (await old.wait("denied"))?.what === "link");
const e2 = conn("edi2"); check("neuer Link geht", (await e2.wait("hello"))?.role === "edit");
o.send({ t: "close", by: E }); const gn = await e2.wait("gone"); check("Raum löschen: alle bekommen „gone“ mit Datum und (verschlüsseltem) Namen", !!gn && gn.deleted?.by?.ct === E.ct && gn.deleted.at > 0);
const after = conn("own"); check("gelöschter Raum ist weg", !!(await after.wait("gone")));
const gi = await fetch(`${API}/r/${id}/info?t=own`, { headers: O }); check("gelöschter Raum: Hinweis „gelöscht am … von …“ (410)", gi.status === 410 && (await gi.json()).deleted?.why === "besitzer");
// Raum löschen von außen (ohne hineinzugehen)
const r2 = await (await fetch(`${API}/r`, { method: "POST", headers: { ...O, "Content-Type": "application/json" }, body: JSON.stringify({ owner: await hex("o2"), edit: await hex("e2"), view: await hex("v2"), rules: { max: 2 }, snap: E }) })).json();
const a1 = new WebSocket(`ws://127.0.0.1:8787/r/${r2.id}/ws?t=e2`, { headers: O }), a2 = new WebSocket(`ws://127.0.0.1:8787/r/${r2.id}/ws?t=e2`, { headers: O });
await new Promise((r) => setTimeout(r, 400));
const a3 = conn2(r2.id, "v2"); check("Personenzahl 2: dritter bekommt „voll (2)“", (await a3.wait("full"))?.max === 2);
check("Löschen von außen nur Besitzer", (await fetch(`${API}/r/${r2.id}/admin?t=e2`, { method: "POST", headers: { ...O, "Content-Type": "application/json" }, body: JSON.stringify({ action: "close" }) })).status === 403);
check("Besitzer löscht von außen", (await fetch(`${API}/r/${r2.id}/admin?t=o2`, { method: "POST", headers: { ...O, "Content-Type": "application/json" }, body: JSON.stringify({ action: "close", by: E }) })).ok);
check("… danach: gelöscht (410)", (await fetch(`${API}/r/${r2.id}/info?t=e2`, { headers: O })).status === 410);
// Bilder (Grundrisse, Fotos): verschlüsselt in Teilen
{
  const mk = async (rules = {}) => (await (await fetch(`${API}/r`, { method: "POST", headers: { ...O, "Content-Type": "application/json" }, body: JSON.stringify({ owner: await hex("io"), edit: await hex("ie"), view: await hex("iv"), rules, snap: E }) })).json()).id;
  const room = await mk();
  const img = (t, path = "", opt = {}) => fetch(`${API}/r/${room}/a${path}${path.includes("?") ? "&" : "?"}t=${t}`, { headers: O, ...opt });
  const up = (t, path, m = E) => img(t, path, { method: "POST", headers: { ...O, "Content-Type": "application/json" }, body: JSON.stringify(m) });
  const w = new WebSocket(`ws://127.0.0.1:8787/r/${room}/ws?t=iv`, { headers: O }), seen = []; w.onmessage = (e) => seen.push(JSON.parse(e.data)); await new Promise((r) => (w.onopen = r));
  check("Bild: Zuschauer darf nichts ablegen", (await up("iv", "/b1/0?of=2")).status === 403);
  check("Bild: ohne gültigen Link kein Zugriff", (await img("falsch")).status === 403 && (await up("falsch", "/b1/0?of=2")).status === 403);
  check("Bild: erster Teil angenommen, noch nicht fertig", (await (await up("ie", "/b1/0?of=2")).json()).done === false && (await img("iv", "/b1/0")).status === 404);
  check("Bild: letzter Teil macht es fertig", (await (await up("ie", "/b1/1?of=2", { ...E, ct: "Zm9vMg" })).json()).done === true);
  const g = await (await img("iv", "/b1/1")).json(); check("Bild: Zuschauer kann es laden", g.of === 2 && g.m.ct === "Zm9vMg" && (await (await img("iv")).json()).images.join() === "b1");
  await new Promise((r) => setTimeout(r, 200)); check("Bild: alle im Raum bekommen Bescheid", seen.some((m) => m.t === "image" && m.id === "b1"));
  await up("ie", "/b1/1?of=2", { ...E, ct: "AAAA" }); check("Bild: fertiges Bild wird nicht überschrieben", (await (await img("iv", "/b1/1")).json()).m.ct === "Zm9vMg");
  check("Bild: falsches Format und zu große Teile abgelehnt", (await up("ie", "/b2/0?of=1", { iv: "AA", ct: "<x>" })).status === 400 && (await up("ie", "/b2/0?of=1", { ...E, ct: "A".repeat(1000500) })).status === 413);
  const part = "A".repeat(1000000); let last = 0; for (let n = 0; n < 32 && last !== 413; n++) last = (await up("ie", `/b3/${n}?of=40`, { ...E, ct: part })).status; check("Bild: Obergrenze je Bild greift", last === 413);
  check("Bild: fremde Herkunft abgelehnt", (await fetch(`${API}/r/${room}/a?t=iv`, { headers: { Origin: "https://boese.example" } })).status === 403);
  await fetch(`${API}/r/${room}/admin?t=io`, { method: "POST", headers: { ...O, "Content-Type": "application/json" }, body: JSON.stringify({ action: "close" }) });
  check("Bild: mit dem Raum gelöscht", (await img("iv", "/b1/0")).status === 404); w.close();
}
console.log(`${ok} OK, ${bad} FAIL`); process.exit(bad ? 1 : 0);
