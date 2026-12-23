/** Stromkreise vorschlagen, Verteiler bestücken, Lasten auf L1/L2/L3 aufteilen, alles prüfen und zur Stückliste zusammenfassen. */
import { cableName, dropPercent, sizeCable, trayFill, type CableResult, type Phases } from "./calc";
import { KIND, area, devName, isHome, isSource, minCircuits, need, watt, type CircuitSet, type Dev, type Site, type Tray } from "./model";
import { feederOf } from "./feeder";
import { Router, type Route } from "./route";

export interface Circuit {
  id: string; no: number; name: string; role: "licht" | "steckdose" | "fest"; devs: Dev[]; phases: Phases;
  /** L1..L3 (0..2); Drehstrom: null */
  phase: number | null;
  /** Leistung in W; Steckdosen: null = nicht bekannt */
  watt: number | null;
  color: string; route: Route; cable: CableResult; cableName: string; rcd: string;
  set: Required<Pick<CircuitSet, "verlegeart" | "grouped" | "temp">>;
  /** Leistung noch nicht eingetragen */
  open: boolean;
}
export interface Module { id: string; label: string; sub: string; te: number; kind: "main" | "spd" | "rcd" | "ls" | "free"; color?: string; circuit?: string; poles?: number }
export interface Check { level: "ok" | "hinweis" | "fehler"; title: string; text: string; dev?: string; room?: string; rule?: string }
export interface Plan { site: Site; board: Dev; circuits: Circuit[]; rows: Module[][]; te: number; free: number; load: { installed: number; used: number; l: number[]; amp: number }; checks: Check[]; steer: Dev[]; /** Netzwerkkabel: Länge aller Kabel in m und Zahl der Anschlüsse */ data: { m: number; ports: number }; /** Einspeisung (PV, Speicher) in W */ source: number }

const COLORS = ["#4da3ff", "#ff9f43", "#3ddc97", "#ff6b81", "#c792ff", "#ffd54a", "#2ee6e6", "#ff8ad1", "#a3e635", "#ffb199", "#7c9cff", "#e0b070", "#6ee7b7", "#f472b6", "#93c5fd", "#fca5a5", "#d9f99d", "#c4b5fd", "#67e8f9", "#fdba74"];
const num = (v: number, d = 1) => v.toLocaleString("de-DE", { maximumFractionDigits: d, minimumFractionDigits: 0 });
export const kw = (w: number): string => `${num(w / 1000)} kW`;

type Part = { name: string; role: Circuit["role"]; devs: Dev[] };
export function propose(site: Site): Part[] {
  const out = pack0(site); if (!isHome(site)) return out;
  // Wohnung: mindestens so viele Kreise, wie DIN 18015-2 für die Fläche vorsieht. Geteilt wird nach Räumen, Licht zuerst
  const want = minCircuits(site.rooms.reduce((s, r) => s + area(r), 0)), rooms = (p: Part) => [...new Set(p.devs.map((d) => d.room))], some = (p: Part) => p.role !== "fest" && rooms(p).length > 1;
  // Licht auf mindestens zwei Kreise, damit beim Auslösen nicht die ganze Wohnung dunkel ist
  const lightsOf = () => out.filter((p) => p.role === "licht").length, dark = () => lightsOf() === 1 && out.some((p) => p.role === "licht" && rooms(p).length > 3);
  while (dark() || (out.filter((p) => p.role !== "fest").length < want && out.some(some))) {
    const lights = lightsOf(), i = out.map((p, k) => ({ p, k })).filter((x) => some(x.p)).sort((a, b) => (lights < 2 ? Number(b.p.role === "licht") - Number(a.p.role === "licht") : 0) || rooms(b.p).length - rooms(a.p).length)[0].k;
    const p = out[i], R = rooms(p), first = new Set(R.slice(0, Math.ceil(R.length / 2))), part = (keep: boolean): Part => ({ ...p, devs: p.devs.filter((d) => first.has(d.room) === keep) });
    out.splice(i, 1, part(true), part(false));
  }
  return out;
}
function pack0(site: Site): { name: string; role: Circuit["role"]; devs: Dev[] }[] {
  const out: { name: string; role: Circuit["role"]; devs: Dev[] }[] = [], name = (id: string) => site.rooms.find((r) => r.id === id)?.name ?? "außen";
  // Licht samt Schaltern und Meldern nach Räumen, Steckdosen nach Räumen, feste Geräte jeweils allein
  const pack = (role: "licht" | "steckdose", max: number, size: (d: Dev) => number, label: string) => {
    const by = new Map<string, Dev[]>();
    for (const d of site.devs) { const r = KIND[d.kind].role; if (r === role || (role === "licht" && (r === "schalter" || r === "melder"))) by.set(d.room, [...(by.get(d.room) ?? []), d]); }
    let cur: Dev[] = [], rooms: string[] = [];
    const flush = () => { if (cur.length) out.push({ name: `${label} ${rooms.join(", ")}`, role, devs: cur }); cur = []; rooms = []; };
    const n = (x: Dev[]) => x.reduce((s, d) => s + size(d), 0), total = n([...by.values()].flat()), even = total / Math.max(1, Math.ceil(total / max));
    for (const [r, ds] of by) {
      // gleichmäßig aufteilen, damit nicht ein kleiner Rest als eigener Kreis übrig bleibt
      if (cur.length && (n(cur) + n(ds) > max || (total > max && n(cur) + n(ds) / 2 > even))) flush();
      if (n(ds) > max) { const rows = [...ds].sort((a, b) => a.at.y - b.at.y || a.at.x - b.at.x); let part: Dev[] = []; let i = 1; for (const d of rows) { if (n(part) + size(d) > max) { out.push({ name: `${label} ${name(r)} ${i++}`, role, devs: part }); part = []; } part.push(d); } out.push({ name: `${label} ${name(r)}${i > 1 ? ` ${i}` : ""}`, role, devs: part }); continue; }
      cur.push(...ds); rooms.push(name(r));
    }
    flush();
  };
  pack("licht", LIMIT.licht(isHome(site)), (d) => (KIND[d.kind].role === "licht" ? watt(d) : 0), "Licht");
  pack("steckdose", LIMIT.steckdose(isHome(site)), (d) => KIND[d.kind].sockets ?? 0, "Steckdosen");
  for (const d of site.devs) if (KIND[d.kind].role === "fest") out.push({ name: devName(d), role: "fest", devs: [d] });
  return out;
}

const consumer = (d: Dev): boolean => !/^(daten|verteiler)$/.test(KIND[d.kind].role);
const LIMIT = { licht: (h: boolean) => (h ? 380 : 900), steckdose: (h: boolean) => (h ? 13 : 14) };
/** Jedem Verbraucher einen Stromkreis geben. Vergebene Nummern bleiben, Neues kommt in einen passenden Kreis oder in einen eigenen. */
export function assign(site: Site): Map<string, number> {
  const out = new Map<string, number>(), all = site.devs.filter(consumer), open = all.filter((d) => !d.circuit), home = isHome(site);
  for (const d of all) if (d.circuit) out.set(d.id, d.circuit);
  if (open.length === all.length) { propose(site).forEach((c, i) => c.devs.forEach((d) => out.set(d.id, i + 1))); return out; }
  const members = (n: number) => all.filter((d) => out.get(d.id) === n), next = () => { const used = new Set(out.values()); let n = 1; while (used.has(n)) n++; return n; };
  const size = (d: Dev, role: "licht" | "steckdose") => (role === "licht" ? (KIND[d.kind].role === "licht" ? watt(d) : 0) : KIND[d.kind].sockets ?? 0);
  for (const d of open) {
    const role = KIND[d.kind].role === "steckdose" ? "steckdose" : KIND[d.kind].role === "fest" ? "fest" : "licht";
    if (role === "fest") { out.set(d.id, next()); continue; }
    const fits = [...new Set(out.values())].filter((n) => { const m = members(n); return roleOf(m) === role && m.reduce((s, x) => s + size(x, role), 0) + size(d, role) <= LIMIT[role](home); });
    const inRoom = fits.find((n) => members(n).some((x) => x.room === d.room));
    out.set(d.id, inRoom ?? (role === "licht" ? fits[0] : undefined) ?? next());
  }
  return out;
}
export function roleOf(devs: Dev[]): Circuit["role"] {
  const has = (r: string) => devs.some((d) => KIND[d.kind].role === r);
  return has("steckdose") ? "steckdose" : has("fest") ? "fest" : "licht";
}
function nameOf(site: Site, role: Circuit["role"], devs: Dev[], twin: number): string {
  if (role === "fest") return [...new Set(devs.map(devName))].join(", ");
  const rooms = [...new Set(devs.map((d) => site.rooms.find((r) => r.id === d.room)?.name ?? "außen"))];
  return `${role === "licht" ? "Licht" : "Steckdosen"} ${rooms.join(", ")}${twin ? ` ${twin}` : ""}`;
}

/** null = noch kein Verteiler, dann gibt es auch keine Kabelwege */
export function build(site: Site): Plan | null {
  const board = site.devs.find((d) => d.kind === "verteiler"); if (!board) return null;
  const router = new Router(site), B = site.basis, load = [0, 0, 0];
  const before = dropPercent(B.feederFuse * B.g, B.feederLength, B.feederSection, 3), nos = assign(site), by = new Map<number, Dev[]>();
  for (const d of site.devs) { const n = nos.get(d.id); if (n) by.set(n, [...(by.get(n) ?? []), { ...d, circuit: n }]); }
  const list = [...by].sort((a, b) => a[0] - b[0]).map(([no, devs]) => { const role = roleOf(devs); return { no, devs, role, name: nameOf(site, role, devs, 0) }; });
  // gleiche Namen durchzählen
  for (const c of list) { const same = list.filter((x) => x.name === c.name); if (same.length > 1) same.forEach((x, i) => (x.name = nameOf(site, x.role, x.devs, 0) + ` ${i + 1}`)); }
  const circuits: Circuit[] = list.map((c) => {
    const own = site.circuits[c.no] ?? {}, set = { verlegeart: own.verlegeart ?? B.verlegeart, grouped: own.grouped ?? B.grouped, temp: own.temp ?? B.temp };
    const fixed = c.devs.filter((x) => KIND[x.kind].role === "fest"), d = fixed[0] ?? c.devs[0], phases: Phases = fixed.some((x) => (x.phases ?? KIND[x.kind].phases) === 3) ? 3 : 1;
    const cee = d.kind === "cee16" ? 16 : d.kind === "cee32" ? 32 : undefined, open = c.devs.some((x) => !!x.open);
    const w = c.role === "steckdose" || cee || open ? null : c.devs.reduce((s, x) => s + watt(x), 0);
    const route = router.route(board, c.devs);
    const cable = sizeCable({
      watt: w, phases, cos: d.cos ?? (d.kind === "motor" ? 0.85 : 1), length: route.far, verlegeart: set.verlegeart, grouped: set.grouped, temp: set.temp, zv: B.zv, before,
      curve: own.curve ?? d.curve ?? (/^(motor|klima|lueftung|waermepumpe)$/.test(d.kind) ? "C" : "B"),
      fuse: own.fuse ?? cee ?? (c.role === "steckdose" || open ? 16 : c.role === "licht" ? 10 : undefined), minFuse: d.kind === "herd" ? 20 : c.role === "fest" ? 16 : undefined,
      minSection: c.role === "licht" ? 1.5 : 2.5, section: own.section,
    });
    return { id: `F${c.no}`, no: c.no, name: own.name || c.name, role: c.role, devs: c.devs, phases, phase: null, watt: w, color: COLORS[(c.no - 1) % COLORS.length], route, cable, cableName: cableName(cable.section, phases, own.cable), rcd: "", set, open };
  });
  // Lasten verteilen: große zuerst, immer auf die am wenigsten belastete Phase (Steckdosenkreis mit 1,5 kW angesetzt)
  const est = (c: Circuit) => c.watt || (c.role === "licht" ? 100 : 0) || (c.phases === 3 ? 5000 : 1500);
  for (const c of circuits) if (c.phases === 3 && !src(c)) for (let k = 0; k < 3; k++) load[k] += est(c) / 3;
  for (const c of circuits.filter((x) => x.phases === 1).sort((a, b) => est(b) - est(a))) { const k = load.indexOf(Math.min(...load)); c.phase = k; if (!src(c)) load[k] += est(c); }

  // Verteiler: Zuleitung, Überspannungsschutz, dann je FI höchstens 6 einphasige Kreise; Drehstrom und Festanschlüsse mit eigenem Schutz
  const mods: Module[] = [{ id: "Q0", label: "Hauptschalter", sub: `${B.feederFuse} A`, te: 4, kind: "main" }, { id: "F0", label: "Überspannung", sub: "Typ 2", te: 4, kind: "spd" }];
  const ls = (c: Circuit): Module => ({ id: c.id, label: c.id, sub: `${c.cable.curve}${c.cable.fuse}`, te: c.phases === 3 ? 3 : 1, kind: "ls", color: c.color, circuit: c.id, poles: c.phases });
  const groups: Circuit[][] = [], single = circuits.filter((c) => c.phases === 1 && !src(c)), nG = Math.max(2, Math.ceil(single.length / 6));
  for (let i = 0; i < nG; i++) groups.push([]);
  // Licht und Steckdosen eines Raums kommen auf verschiedene FI: fällt einer aus, bleibt das Licht an
  single.filter((c) => c.role === "licht").forEach((c, i) => groups[i % nG].push(c));
  single.filter((c) => c.role !== "licht").forEach((c) => { const used = (g: Circuit[]) => g.some((x) => x.role === "licht" && x.devs.some((d) => c.devs.some((e) => e.room === d.room))); [...groups].sort((a, b) => Number(used(a)) - Number(used(b)) || a.length - b.length).find((g) => g.length < 6)!.push(c); });
  const packs: Module[][] = groups.map((g, i) => { g.forEach((c) => (c.rcd = `FI ${i + 1}`)); return [{ id: `FI${i + 1}`, label: `FI ${i + 1}`, sub: "40 A / 30 mA", te: 4, kind: "rcd" } as Module, ...g.map(ls)]; });
  const three = circuits.filter((c) => c.phases === 3 || src(c)), socket3 = three.filter((c) => /^cee|^herd/.test(c.devs[0].kind)), fixed3 = three.filter((c) => !socket3.includes(c));
  let nFi = nG;
  for (let i = 0; i < socket3.length; i += 3) { const g = socket3.slice(i, i + 3); nFi++; g.forEach((c) => (c.rcd = `FI ${nFi}`)); packs.push([{ id: `FI${nFi}`, label: `FI ${nFi}`, sub: "63 A / 30 mA", te: 4, kind: "rcd" }, ...g.map(ls)]); }
  for (const c of fixed3) { if (c.devs[0].kind === "wallbox") { nFi++; c.rcd = `FI ${nFi}`; packs.push([{ id: `FI${nFi}`, label: `FI ${nFi}`, sub: "Typ B / 30 mA", te: 4, kind: "rcd" }, ls(c)]); } else { c.rcd = "ohne FI"; packs.push([ls(c)]); } }
  const W = isHome(site) ? 12 : 24, rows: Module[][] = [[...mods]], used = (r: Module[]) => r.reduce((s, m) => s + m.te, 0);
  // Kreise ohne FI stehen vorn, sonst sieht es so aus, als hingen sie hinter dem FI daneben
  for (const p of [...packs].sort((x, y) => Number(x[0].kind === "rcd") - Number(y[0].kind === "rcd"))) {
    if (used(p) <= W - used(rows[rows.length - 1])) { rows[rows.length - 1].push(...p); continue; }
    const fit = rows.find((r) => used(r) + used(p) <= W);
    if (fit) fit.push(...p); else rows.push([...p]);
  }
  const te = rows.reduce((s, r) => s + used(r), 0);
  const min = isHome(site) ? 4 : 3;
  while (rows.length < min || (rows.length * W - te) / (rows.length * W) < 0.2) rows.push([]);
  for (const r of rows) { const f = W - used(r); if (f) r.push({ id: "", label: f > 2 ? "Reserve" : "", sub: f > 2 ? `${f} Plätze` : "", te: f, kind: "free" }); }
  const free = (rows.length * W - te) / (rows.length * W);

  const installed = circuits.reduce((s, c) => s + (src(c) ? 0 : est(c)), 0), steer = site.devs.filter((d) => /^(wallbox|klima|waermepumpe)$/.test(d.kind));
  const plan: Plan = { site, board, circuits, rows, te, free, load: { installed, used: installed * B.g, l: load.map((x) => x * B.g), amp: (Math.max(...load) * B.g) / 230 }, checks: [], steer, data: { m: 0, ports: 0 }, source: circuits.reduce((s, c) => s + (src(c) ? c.watt ?? 0 : 0), 0) };
  // je Netzwerkanschluss ein eigenes Kabel zum Verteiler, die Dose hat zwei Anschlüsse
  for (const d of site.devs) if (KIND[d.kind].role === "daten") { const n = d.kind === "lan" ? 2 : 1; plan.data.ports += n; plan.data.m += n * router.route(board, [d]).total; }
  plan.checks = check(plan);
  return plan;
}

const src = (c: Circuit): boolean => c.devs.some((d) => isSource(d.kind));
function check(p: Plan): Check[] {
  const out: Check[] = [], { site, circuits } = p;
  for (const c of circuits) if (!c.cable.ok) out.push({ level: "fehler", title: `${c.id} ${c.name}: Kabel reicht nicht`, text: "Weg kürzen, eine Unterverteilung näher setzen oder Leistung aufteilen.", dev: c.devs[0].id });
  const tight = circuits.filter((c) => c.cable.ok && c.cable.drop > 2.4);
  for (const c of tight.filter((x) => x.cable.maxLength - x.route.far < 6)) out.push({ level: "hinweis", title: `${c.id}: Spannungsfall ${num(c.cable.drop)} %`, text: `Erlaubt sind 3 %. Bis ${num(c.cable.maxLength, 0)} m geht es noch, verlegt sind ${num(c.route.far, 0)} m.`, dev: c.route.farDev });
  for (const c of circuits.filter((x) => x.open)) out.push({ level: "hinweis", title: `${c.name}: Leistung fehlt`, text: `Gerechnet ist vorerst mit der vollen Sicherung (${c.cable.curve}${c.cable.fuse}). Leistung aus dem Typenschild eintragen.`, dev: c.devs.find((d) => d.open)!.id });
  if (p.load.amp > site.basis.feederFuse) out.push({ level: "fehler", title: `Zuleitung zu klein: ${num(p.load.amp, 0)} A bei ${site.basis.feederFuse} A`, text: "Größere Zuleitung, Lastmanagement oder weniger Gleichzeitigkeit einplanen.", dev: p.board.id });
  const lost = site.devs.filter((d) => !d.room && !/^(wallbox|klima|waermepumpe|lueftung|verteiler|pv|speicher)$/.test(d.kind));
  if (site.rooms.length && lost.length) out.push({ level: "hinweis", title: `${lost.length === 1 ? "1 Bauteil liegt" : `${lost.length} Bauteile liegen`} in keinem Raum`, text: "An eine Wand schieben oder den Raum anlegen.", dev: lost[0].id });
  if (isHome(site)) {
    for (const r of site.rooms) {
      if (r.guess && r.type === "sonstiges") { out.push({ level: "hinweis", title: `${r.name}: Raumart fehlt`, text: "Raum antippen und Art wählen, dann wird die Mindestausstattung geprüft.", room: r.id }); continue; }
      const n = need(r, 1), have = site.devs.filter((d) => d.room === r.id).reduce((s, d) => s + (KIND[d.kind].sockets ?? 0), 0);
      if (have < n.sockets + n.media) out.push({ level: "hinweis", title: `${r.name}: ${n.sockets + n.media - have} Steckdosen fehlen`, text: `Gezählt ${have}, Mindestausstattung ${n.sockets + n.media}. „Raum ausstatten“ ergänzt sie.`, rule: "DIN 18015-2", room: r.id });
      if (/^(schlafen|flur)$/.test(r.type) && !site.devs.some((d) => d.room === r.id && d.kind === "rauchmelder")) out.push({ level: "fehler", title: `${r.name}: Rauchmelder fehlt`, text: "Schlafräume und Fluchtwege brauchen je einen Melder.", rule: "Landesbauordnung", room: r.id });
    }
    const m2 = site.rooms.reduce((s, r) => s + area(r), 0), nC = circuits.filter((c) => c.role !== "fest").length;
    if (m2) out.push({ level: nC >= minCircuits(m2) ? "ok" : "hinweis", title: `${nC} Stromkreise für Licht und Steckdosen`, text: `Bei ${num(m2, 0)} m² sind mindestens ${minCircuits(m2)} vorgesehen.`, rule: "DIN 18015-2" });
  }
  const big = [["wallbox", "Wallbox"], ["klima", "Klimageräte"], ["waermepumpe", "Wärmepumpe"]].map(([k, n]) => ({ n, w: p.steer.filter((d) => d.kind === k).reduce((s, d) => s + watt(d), 0) })).filter((x) => x.w > 4200);
  if (big.length) out.push({ level: "hinweis", title: `Beim Netzbetreiber anmelden: ${big.map((b) => `${b.n} ${kw(b.w)}`).join(", ")}`, text: "Über 4,2 kW: steuerbar anschließen, dafür sinkt das Netzentgelt.", rule: "§ 14a EnWG" });
  const f = feederOf(p), B = site.basis;
  if (f.ok === null) out.push({ level: "hinweis", title: `Zuleitung ${num(B.feederSection)} mm² bitte selbst prüfen`, text: "Die Tabelle im Programm reicht bis 25 mm².", dev: p.board.id });
  else out.push(f.ok ? { level: "ok", title: `Zuleitung ${num(B.feederSection)} mm² passt zu ${num(B.feederFuse, 0)} A`, text: `Verträgt ${num(f.iz!, 0)} A. Schutzleiter ${num(f.pe)} mm², Potentialausgleich ${num(f.pa)} mm².`, rule: "DIN VDE 0100-540" } : { level: "fehler", title: `Zuleitung zu dünn: ${num(B.feederSection)} mm² an ${num(B.feederFuse, 0)} A`, text: f.need ? `Sie verträgt ${num(f.iz!, 0)} A. Nötig sind mindestens ${num(f.need)} mm².` : `Sie verträgt ${num(f.iz!, 0)} A. Nötig sind mehr als 25 mm².`, dev: p.board.id });
  if (f.breaking !== 6) out.push({ level: "hinweis", title: `Kurzschlussstrom etwa ${num(f.ik)} kA`, text: f.breaking ? "Sicherungsautomaten mit 10 kA Schaltvermögen wählen." : "Mehr als 10 kA: Schaltvermögen und Vorsicherung genau planen.", dev: p.board.id });
  const lop = circuits.find((c) => c.phases === 1 && (c.watt ?? 0) > 4600);
  if (lop) out.push({ level: "fehler", title: `${lop.name}: einphasig nur bis 4,6 kW`, text: "Größere Geräte und Einspeisungen auf Drehstrom umstellen.", rule: "TAB 2023", dev: lop.devs[0].id });
  const huge = circuits.find((c) => !src(c) && (c.watt ?? 0) > 12000);
  if (huge) out.push({ level: "hinweis", title: `${huge.name} ${kw(huge.watt!)}: Zustimmung nötig`, text: "Einzelgeräte über 12 kW muss der Netzbetreiber vorher genehmigen.", rule: "TAB 2023", dev: huge.devs[0].id });
  if (p.source) out.push({ level: "hinweis", title: `Einspeisung ${kw(p.source)} beim Netzbetreiber anmelden`, text: `Zuleitung und Einspeisung zusammen dürfen die Schienen im Verteiler nicht überlasten: ${num(B.feederFuse, 0)} A und ${num(p.source / 690, 0)} A.`, rule: "VDE-AR-N 4105", dev: circuits.find(src)!.devs[0].id });
  const wet = circuits.filter((c) => c.cableName.startsWith("NYM") && c.devs.some((d) => !d.room && /^(wallbox|klima|waermepumpe|pv|speicher)$/.test(d.kind)));
  if (wet.length) out.push({ level: "hinweis", title: `Kabel draußen: ${wet.map((c) => c.id).join(", ")}`, text: "NYM-J nur ohne direkte Sonne und nie in Erde. Sonst unter „Kabel berechnen“ NYY-J wählen.", dev: wet[0].devs[0].id });
  for (const t of site.trays) { const f = fillOf(p, t); out.push({ level: f.fill === null || f.fill > 70 ? "hinweis" : "ok", title: f.fill === null ? `${t.name}: Größe fehlt` : `${t.name}: zu ${num(f.fill, 0)} % voll`, text: f.fill === null ? `${f.n} Kabel laufen hier. Breite und Höhe eintragen, dann wird die Füllung geprüft.` : `${f.n} Kabel in ${num(t.w!, 0)} × ${num(t.h!, 0)} mm.${f.fill > 70 ? " Größer wählen." : ""}` }); }
  out.push({ level: p.free >= 0.2 ? "ok" : "hinweis", title: `${num(p.free * 100, 0)} % Platzreserve im Verteiler`, text: `${p.rows.length} Reihen, empfohlen sind 20 % Reserve.`, rule: "DIN 18015-2" });
  const shared = site.rooms.filter((r) => { const f = (role: string) => new Set(circuits.filter((c) => c.role === role && c.devs.some((d) => d.room === r.id)).map((c) => c.rcd)), l = f("licht"), s = f("steckdose"); return l.size > 0 && [...s].some((x) => l.has(x)) && [...s].every((x) => l.has(x)); });
  out.push({ level: "ok", title: isHome(site) ? "Alle Steckdosen und Leuchten über FI 30 mA" : "Alle Steckdosen über FI 30 mA", text: shared.length ? `Gleicher FI für Licht und Steckdosen: ${shared.map((r) => r.name).join(", ")}.` : "Fällt ein FI aus, bleibt im Raum entweder das Licht oder die Steckdose an.", rule: "DIN VDE 0100-410" });
  const nOk = circuits.filter((c) => c.cable.ok).length;
  out.push({ level: nOk === circuits.length ? "ok" : "fehler", title: `${nOk} von ${circuits.length} Kabeln passen`, text: "Belastbarkeit, Spannungsfall und Abschaltung gerechnet.", rule: "DIN VDE 0100" });
  const rank = { fehler: 0, hinweis: 1, ok: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}

/** Kabel, die ein Stück in dieser Rinne liegen */
export function fillOf(p: Plan, t: Tray): { fill: number | null; n: number } {
  const on = (q: { x: number; y: number }) => t.pts.some((b, i) => i > 0 && Math.min(t.pts[i - 1].x, b.x) - 1 <= q.x && q.x <= Math.max(t.pts[i - 1].x, b.x) + 1 && Math.min(t.pts[i - 1].y, b.y) - 1 <= q.y && q.y <= Math.max(t.pts[i - 1].y, b.y) + 1);
  const inside = p.circuits.filter((c) => c.route.branches.some((b) => b.pts.some((q, i) => i > 0 && on(q) && on(b.pts[i - 1]))));
  return { n: inside.length, fill: !t.w || !t.h ? null : trayFill(inside.map((c) => ({ section: c.cable.section, phases: c.phases })), t.w, t.h) };
}

export interface BomRow { group: string; name: string; qty: number; unit: string; note: string }
export function bom(p: Plan): BomRow[] {
  const m = new Map<string, BomRow>(), add = (group: string, name: string, qty: number, unit: string, note = "") => { const k = group + name, r = m.get(k); if (r) r.qty += qty; else m.set(k, { group, name, qty, unit, note }); };
  for (const c of p.circuits) add("Kabel", c.cableName, c.route.total, "m", "Weg im Plan mit Höhen, ohne Verschnitt");
  if (p.data.ports) { add("Daten", "Netzwerkkabel Cat 7", p.data.m, "m", "je Anschluss ein Kabel zum Verteiler"); add("Verteiler", `Patchfeld, ${p.data.ports} Anschlüsse`, 1, "Stk"); }
  const boxes = isHome(p.site) ? p.site.devs.reduce((s, d) => s + (KIND[d.kind].role === "steckdose" ? KIND[d.kind].sockets ?? 1 : (KIND[d.kind].role === "schalter" && d.kind !== "bewegung") || d.kind === "lan" ? 1 : 0), 0) : 0;
  if (boxes) add("Bauteile", "Gerätedose Unterputz", boxes, "Stk");
  for (const c of p.circuits) add("Verteiler", `Leitungsschutzschalter ${c.cable.curve}${c.cable.fuse} ${c.phases === 3 ? "3-polig" : "1-polig"}`, 1, "Stk");
  for (const r of p.rows) for (const x of r) if (x.kind === "rcd") add("Verteiler", `FI-Schutzschalter ${x.sub}`, 1, "Stk"); else if (x.kind === "spd") add("Verteiler", "Überspannungsschutz Typ 2", 1, "Stk"); else if (x.kind === "main") add("Verteiler", `Hauptschalter ${x.sub}`, 1, "Stk");
  add("Verteiler", `Verteiler ${p.rows.length}-reihig`, 1, "Stk", `${Math.round(p.free * 100)} % Reserve`);
  for (const d of p.site.devs) if (!/^(verteiler|motor|geraet|herd|klima|lueftung|waermepumpe)$/.test(d.kind)) add("Bauteile", KIND[d.kind].name, 1, "Stk");
  const order = ["Kabel", "Daten", "Bauteile", "Verteiler"];
  return [...m.values()].map((r) => ({ ...r, qty: Math.round(r.qty * 10) / 10 })).sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || a.name.localeCompare(b.name, "de", { numeric: true }));
}
