/** Stromkreise vorschlagen, Verteiler bestücken, Lasten auf L1/L2/L3 aufteilen, alles prüfen und zur Stückliste zusammenfassen. */
import { cableName, dropPercent, sizeCable, trayFill, type CableResult, type Phases } from "./calc";
import { KIND, area, devName, minCircuits, need, watt, type Dev, type Site, type Tray } from "./model";
import { Router, type Route } from "./route";

export interface Circuit {
  id: string; no: number; name: string; role: "licht" | "steckdose" | "fest"; devs: Dev[]; phases: Phases;
  /** L1..L3 (0..2); Drehstrom: null */
  phase: number | null;
  /** Leistung in W; Steckdosen: null = nicht bekannt */
  watt: number | null;
  color: string; route: Route; cable: CableResult; cableName: string; rcd: string;
}
export interface Module { id: string; label: string; sub: string; te: number; kind: "main" | "spd" | "rcd" | "ls" | "free"; color?: string; circuit?: string; poles?: number }
export interface Check { level: "ok" | "hinweis" | "fehler"; title: string; text: string; dev?: string; rule?: string }
export interface Plan { site: Site; board: Dev; circuits: Circuit[]; rows: Module[][]; te: number; free: number; load: { installed: number; used: number; l: number[]; amp: number }; checks: Check[]; steer: Dev[] }

const COLORS = ["#4da3ff", "#ff9f43", "#3ddc97", "#ff6b81", "#c792ff", "#ffd54a", "#2ee6e6", "#ff8ad1", "#a3e635", "#ffb199", "#7c9cff", "#e0b070", "#6ee7b7", "#f472b6", "#93c5fd", "#fca5a5", "#d9f99d", "#c4b5fd", "#67e8f9", "#fdba74"];
const num = (v: number, d = 1) => v.toLocaleString("de-DE", { maximumFractionDigits: d, minimumFractionDigits: 0 });
export const kw = (w: number): string => `${num(w / 1000)} kW`;

export function propose(site: Site): { name: string; role: Circuit["role"]; devs: Dev[] }[] {
  const out: { name: string; role: Circuit["role"]; devs: Dev[] }[] = [], name = (id: string) => site.rooms.find((r) => r.id === id)?.name ?? "";
  // Licht samt Schaltern und Meldern nach Räumen, Steckdosen nach Räumen, feste Geräte jeweils allein
  const pack = (role: "licht" | "steckdose", max: number, size: (d: Dev) => number, label: string) => {
    const by = new Map<string, Dev[]>();
    for (const d of site.devs) { const r = KIND[d.kind].role; if (r === role || (role === "licht" && (r === "schalter" || r === "melder"))) by.set(d.room, [...(by.get(d.room) ?? []), d]); }
    let cur: Dev[] = [], rooms: string[] = [];
    const flush = () => { if (cur.length) out.push({ name: `${label} ${rooms.join(", ")}`, role, devs: cur }); cur = []; rooms = []; };
    for (const [r, ds] of by) {
      const n = (x: Dev[]) => x.reduce((s, d) => s + size(d), 0);
      if (cur.length && n(cur) + n(ds) > max) flush();
      if (n(ds) > max) { const rows = [...ds].sort((a, b) => a.at.y - b.at.y || a.at.x - b.at.x); let part: Dev[] = []; let i = 1; for (const d of rows) { if (n(part) + size(d) > max) { out.push({ name: `${label} ${name(r)} ${i++}`, role, devs: part }); part = []; } part.push(d); } out.push({ name: `${label} ${name(r)}${i > 1 ? ` ${i}` : ""}`, role, devs: part }); continue; }
      cur.push(...ds); rooms.push(name(r));
    }
    flush();
  };
  pack("licht", site.wohnung ? 380 : 900, (d) => (KIND[d.kind].role === "licht" ? watt(d) : 0), "Licht");
  pack("steckdose", site.wohnung ? 13 : 14, (d) => KIND[d.kind].sockets ?? 0, "Steckdosen");
  for (const d of site.devs) if (KIND[d.kind].role === "fest") out.push({ name: devName(d), role: "fest", devs: [d] });
  return out;
}

export function build(site: Site): Plan {
  const board = site.devs.find((d) => d.kind === "verteiler")!, router = new Router(site);
  const load = [0, 0, 0];
  const before = dropPercent(site.feeder.fuse * site.g, site.feeder.length, site.feeder.section, 3);
  const circuits: Circuit[] = propose(site).map((c, i) => {
    const d = c.devs[0], fest = c.role === "fest", phases: Phases = fest ? d.phases ?? KIND[d.kind].phases ?? 1 : 1;
    const cee = d.kind === "cee16" ? 16 : d.kind === "cee32" ? 32 : undefined;
    const w = c.role === "steckdose" || cee ? null : c.devs.reduce((s, x) => s + watt(x), 0);
    const route = router.route(board, c.devs);
    const cable = sizeCable({
      watt: w, phases, cos: d.cos ?? (d.kind === "motor" ? 0.85 : 1), length: route.far, verlegeart: site.verlegeart, grouped: site.grouped, temp: site.temp, zv: site.zv, before,
      curve: d.curve ?? (d.kind === "motor" || d.kind === "klima" || d.kind === "lueftung" ? "C" : "B"),
      fuse: cee ?? (c.role === "steckdose" ? 16 : c.role === "licht" ? 10 : undefined), minFuse: d.kind === "herd" ? 20 : fest ? 16 : undefined,
      minSection: fest || c.role === "steckdose" ? 2.5 : 1.5,
    });
    for (const x of c.devs) x.circuit = `F${i + 1}`;
    return { id: `F${i + 1}`, no: i + 1, ...c, phases, phase: null, watt: w, color: COLORS[i % COLORS.length], route, cable, cableName: cableName(cable.section, phases), rcd: "" };
  });
  // Lasten verteilen: große zuerst, immer auf die am wenigsten belastete Phase (Steckdosenkreis mit 1,5 kW angesetzt)
  const est = (c: Circuit) => c.watt ?? (c.phases === 3 ? 5000 : 1500);
  for (const c of circuits) if (c.phases === 3) for (let k = 0; k < 3; k++) load[k] += est(c) / 3;
  for (const c of circuits.filter((x) => x.phases === 1).sort((a, b) => est(b) - est(a))) { const k = load.indexOf(Math.min(...load)); c.phase = k; load[k] += est(c); }

  // Verteiler: Zuleitung, Überspannungsschutz, dann je FI höchstens 6 einphasige Kreise; Drehstrom und Festanschlüsse mit eigenem Schutz
  const mods: Module[] = [{ id: "Q0", label: "Haupt-schalter", sub: `${site.feeder.fuse} A`, te: 4, kind: "main" }, { id: "F0", label: "Überspannung", sub: "Typ 2", te: 4, kind: "spd" }];
  const ls = (c: Circuit): Module => ({ id: c.id, label: c.id, sub: `${c.cable.curve}${c.cable.fuse}`, te: c.phases === 3 ? 3 : 1, kind: "ls", color: c.color, circuit: c.id, poles: c.phases });
  const groups: Circuit[][] = [], single = circuits.filter((c) => c.phases === 1), nG = Math.max(2, Math.ceil(single.length / 6));
  for (let i = 0; i < nG; i++) groups.push([]);
  // Licht und Steckdosen eines Raums kommen auf verschiedene FI: fällt einer aus, bleibt das Licht an
  single.filter((c) => c.role === "licht").forEach((c, i) => groups[i % nG].push(c));
  single.filter((c) => c.role !== "licht").forEach((c) => { const used = (g: Circuit[]) => g.some((x) => x.role === "licht" && x.devs.some((d) => c.devs.some((e) => e.room === d.room))); [...groups].sort((a, b) => Number(used(a)) - Number(used(b)) || a.length - b.length).find((g) => g.length < 6)!.push(c); });
  const packs: Module[][] = groups.map((g, i) => { g.forEach((c) => (c.rcd = `FI ${i + 1}`)); return [{ id: `FI${i + 1}`, label: `FI ${i + 1}`, sub: "40 A / 30 mA", te: 4, kind: "rcd" } as Module, ...g.map(ls)]; });
  const three = circuits.filter((c) => c.phases === 3), socket3 = three.filter((c) => /^cee|^herd/.test(c.devs[0].kind)), fixed3 = three.filter((c) => !socket3.includes(c));
  let nFi = nG;
  for (let i = 0; i < socket3.length; i += 3) { const g = socket3.slice(i, i + 3); nFi++; g.forEach((c) => (c.rcd = `FI ${nFi}`)); packs.push([{ id: `FI${nFi}`, label: `FI ${nFi}`, sub: "63 A / 30 mA", te: 4, kind: "rcd" }, ...g.map(ls)]); }
  for (const c of fixed3) { if (c.devs[0].kind === "wallbox") { nFi++; c.rcd = `FI ${nFi}`; packs.push([{ id: `FI${nFi}`, label: `FI ${nFi}`, sub: "Typ B / 30 mA", te: 4, kind: "rcd" }, ls(c)]); } else { c.rcd = "ohne FI"; packs.push([ls(c)]); } }
  const W = site.wohnung ? 12 : 24, rows: Module[][] = [[...mods]], used = (r: Module[]) => r.reduce((s, m) => s + m.te, 0);
  for (const p of packs) {
    if (used(p) <= W - used(rows[rows.length - 1])) { rows[rows.length - 1].push(...p); continue; }
    const fit = rows.find((r) => used(r) + used(p) <= W);
    if (fit) fit.push(...p); else rows.push([...p]);
  }
  const te = rows.reduce((s, r) => s + used(r), 0);
  const min = site.wohnung ? 4 : 3;
  while (rows.length < min || (rows.length * W - te) / (rows.length * W) < 0.2) rows.push([]);
  for (const r of rows) { const f = W - used(r); if (f) r.push({ id: "", label: f > 2 ? "Reserve" : "", sub: f > 2 ? `${f} Plätze` : "", te: f, kind: "free" }); }
  const free = (rows.length * W - te) / (rows.length * W);

  const installed = circuits.reduce((s, c) => s + est(c), 0), steer = site.devs.filter((d) => /^(wallbox|klima)$/.test(d.kind));
  const plan: Plan = { site, board, circuits, rows, te, free, load: { installed, used: installed * site.g, l: load.map((x) => x * site.g), amp: (Math.max(...load) * site.g) / 230 }, checks: [], steer };
  plan.checks = check(plan);
  return plan;
}

function check(p: Plan): Check[] {
  const out: Check[] = [], { site, circuits } = p;
  for (const c of circuits) if (!c.cable.ok) out.push({ level: "fehler", title: `${c.id} ${c.name}: Kabel reicht nicht`, text: "Weg kürzen, eine Unterverteilung näher setzen oder Leistung aufteilen.", dev: c.devs[0].id });
  const tight = circuits.filter((c) => c.cable.ok && c.cable.drop > 2.4);
  for (const c of tight) out.push({ level: "hinweis", title: `${c.id}: Spannungsfall ${num(c.cable.drop)} %`, text: `Erlaubt sind 3 %. Bis ${num(c.cable.maxLength, 0)} m geht es noch, verlegt sind ${num(c.route.far, 0)} m.`, dev: c.route.farDev });
  if (site.wohnung) {
    for (const r of site.rooms) {
      const n = need(r, 1), have = site.devs.filter((d) => d.room === r.id).reduce((s, d) => s + (KIND[d.kind].sockets ?? 0), 0);
      if (have < n.sockets + n.media) out.push({ level: "hinweis", title: `${r.name}: ${n.sockets + n.media - have} Steckdosen fehlen`, text: `Gezählt ${have}, Mindestausstattung ${n.sockets + n.media}. „Raum ausstatten“ ergänzt sie.`, rule: "DIN 18015-2" });
      if (/^(schlafen|flur)$/.test(r.type) && !site.devs.some((d) => d.room === r.id && d.kind === "rauchmelder")) out.push({ level: "fehler", title: `${r.name}: Rauchmelder fehlt`, text: "Schlafräume und Fluchtwege brauchen je einen Melder.", rule: "Landesbauordnung" });
    }
    const m2 = site.rooms.reduce((s, r) => s + area(r), 0), nC = circuits.filter((c) => c.role !== "fest").length;
    out.push({ level: nC >= minCircuits(m2) ? "ok" : "hinweis", title: `${nC} Stromkreise für Licht und Steckdosen`, text: `Bei ${num(m2, 0)} m² sind mindestens ${minCircuits(m2)} vorgesehen.`, rule: "DIN 18015-2" });
  }
  const big = [["wallbox", "Wallbox"], ["klima", "Klimageräte"]].map(([k, n]) => ({ n, w: p.steer.filter((d) => d.kind === k).reduce((s, d) => s + watt(d), 0) })).filter((x) => x.w > 4200);
  if (big.length) out.push({ level: "hinweis", title: `Beim Netzbetreiber anmelden: ${big.map((b) => `${b.n} ${kw(b.w)}`).join(", ")}`, text: "Über 4,2 kW: steuerbar anschließen, dafür sinkt das Netzentgelt.", rule: "§ 14a EnWG" });
  for (const t of site.trays) { const f = fillOf(p, t); out.push({ level: f.fill > 70 ? "hinweis" : "ok", title: `${t.name}: zu ${num(f.fill, 0)} % voll`, text: `${f.n} Kabel in ${t.w} × ${t.h} mm.${f.fill > 70 ? " Breitere Rinne wählen." : ""}` }); }
  out.push({ level: p.free >= 0.2 ? "ok" : "hinweis", title: `${num(p.free * 100, 0)} % Platzreserve im Verteiler`, text: `${p.rows.length} Reihen, empfohlen sind 20 % Reserve.`, rule: "DIN 18015-2" });
  const shared = site.rooms.filter((r) => { const f = (role: string) => new Set(circuits.filter((c) => c.role === role && c.devs.some((d) => d.room === r.id)).map((c) => c.rcd)), l = f("licht"), s = f("steckdose"); return l.size > 0 && [...s].some((x) => l.has(x)) && [...s].every((x) => l.has(x)); });
  out.push({ level: "ok", title: site.wohnung ? "Alle Steckdosen und Leuchten über FI 30 mA" : "Alle Steckdosen über FI 30 mA", text: shared.length ? `Gleicher FI für Licht und Steckdosen: ${shared.map((r) => r.name).join(", ")}.` : "Fällt ein FI aus, bleibt im Raum entweder das Licht oder die Steckdose an.", rule: "DIN VDE 0100-410" });
  const nOk = circuits.filter((c) => c.cable.ok).length;
  out.push({ level: nOk === circuits.length ? "ok" : "fehler", title: `${nOk} von ${circuits.length} Kabeln passen`, text: "Belastbarkeit, Spannungsfall und Abschaltung gerechnet.", rule: "DIN VDE 0100" });
  const rank = { fehler: 0, hinweis: 1, ok: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}

/** Kabel, die ein Stück in dieser Rinne liegen */
export function fillOf(p: Plan, t: Tray): { fill: number; n: number } {
  const on = (q: { x: number; y: number }) => t.pts.some((b, i) => i > 0 && Math.min(t.pts[i - 1].x, b.x) - 1 <= q.x && q.x <= Math.max(t.pts[i - 1].x, b.x) + 1 && Math.min(t.pts[i - 1].y, b.y) - 1 <= q.y && q.y <= Math.max(t.pts[i - 1].y, b.y) + 1);
  const inside = p.circuits.filter((c) => c.route.branches.some((b) => b.pts.some((q, i) => i > 0 && on(q) && on(b.pts[i - 1]))));
  return { n: inside.length, fill: trayFill(inside.map((c) => ({ section: c.cable.section, phases: c.phases })), t.w, t.h) };
}

export interface BomRow { group: string; name: string; qty: number; unit: string; note: string }
export function bom(p: Plan): BomRow[] {
  const m = new Map<string, BomRow>(), add = (group: string, name: string, qty: number, unit: string, note = "") => { const k = group + name, r = m.get(k); if (r) r.qty += qty; else m.set(k, { group, name, qty, unit, note }); };
  for (const c of p.circuits) add("Kabel", c.cableName, c.route.total, "m", "verlegte Länge mit Höhen");
  for (const c of p.circuits) add("Verteiler", `Leitungsschutzschalter ${c.cable.curve}${c.cable.fuse} ${c.phases === 3 ? "3-polig" : "1-polig"}`, 1, "Stk");
  for (const r of p.rows) for (const x of r) if (x.kind === "rcd") add("Verteiler", `FI-Schutzschalter ${x.sub}`, 1, "Stk"); else if (x.kind === "spd") add("Verteiler", "Überspannungsschutz Typ 2", 1, "Stk"); else if (x.kind === "main") add("Verteiler", `Hauptschalter ${x.sub}`, 1, "Stk");
  add("Verteiler", `Verteiler ${p.rows.length}-reihig`, 1, "Stk", `${Math.round(p.free * 100)} % Reserve`);
  for (const d of p.site.devs) if (!/^(verteiler|motor|geraet|herd|klima|lueftung)$/.test(d.kind)) add("Bauteile", KIND[d.kind].name, 1, "Stk");
  for (const t of p.site.trays) add("Kabelwege", `Kabelrinne ${t.w} × ${t.h} mm`, t.pts.reduce((s, q, i) => s + (i ? Math.hypot(q.x - t.pts[i - 1].x, q.y - t.pts[i - 1].y) : 0), 0) / 1000, "m");
  const order = ["Kabel", "Kabelwege", "Bauteile", "Verteiler"];
  return [...m.values()].map((r) => ({ ...r, qty: r.unit === "m" ? Math.ceil(r.qty) : r.qty })).sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || a.name.localeCompare(b.name, "de", { numeric: true }));
}
