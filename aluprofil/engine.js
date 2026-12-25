/**
 * Rechenkern des Aluprofil-Konfigurators (ohne Oberfläche): Vorlage + Maße + Elemente -> Profile, Verbinder, Listen, STEP.
 * Achsen: x = Breite, y = Tiefe, z = Höhe, alles in mm. Die Statik steht in statik.js, die Anleitung in anleitung.js.
 * Profilformen sind eigene, vereinfachte Zeichnungen nach den Nennmaßen. Preise: öffentliche Ab-Preise netto von
 * motedis.com (abgerufen 21. bis 23.12.2026), null = nicht hinterlegt. Gewicht und Trägheitsmoment: Datenblätter von
 * Dold Mechatronik für die gleichen Profilgrößen.
 */
export const MAX_CUT = 1980, MIN_CUT = 50; // Zuschnittgrenzen im Motedis-Shop
export const VAT = 0.19;

export const SYSTEMS = {
  B20: { name: "20er, Nut 6", type: "B-Typ Nut 6", b: 20, use: "leicht: Halter, Kästen", open: 6.2, lip: 1.5, inner: 11, lip2: 3.5, depth: 6, foot: 5, bore: 2.1, screw: ["M4 × 8", 0.04], end: ["M5 × 16", null],
    S: { price: 3.95, kg: 0.439, Iu: 6688.1, Iv: 6688.1 }, D: { price: 7.15, kg: 0.773, Iu: 11875, Iv: 45789.2 }, bracket: 0.20, nut: 0.11, capS: 0.06, capD: 0.17, hinge: 4.44, fix45: 0.92, slotNut: "M4", stell: ["Justierfuß M5", null], door: ["Leichtes Scharnier Aluminium 20×20", 1.56], magnet: ["Magnetschnäpper 20", 0.85], plate2: null, hold: [250, 12] },
  B30: { name: "30er, Nut 8", type: "B-Typ Nut 8", b: 30, use: "mittel: Werkbank, Regal", open: 8.2, lip: 2.2, inner: 16.5, lip2: 5, depth: 9, foot: 8, bore: 3.4, screw: ["M6 × 12", 0.03], end: ["M8 × 16", 0.10],
    S: { price: 7.59, kg: 0.843, Iu: 26803.9, Iv: 26803.9 }, D: { price: 13.89, kg: 1.489, Iu: 50342.5, Iv: 195063.4 }, bracket: 0.43, nut: 0.16, capS: 0.11, capD: 0.24, hinge: 4.56, fix45: 0.78, slotNut: "M6", stell: ["Justierfuß D40, M8 × 50", 0.78], door: ["Leichtes Scharnier Aluminium 30×30", 2.22], magnet: ["Magnetschnäpper 30, 40 und 45", 0.54], plate2: 0.83, hold: [550, 28] },
  I40: { name: "40er, Nut 8", type: "I-Typ Nut 8", b: 40, use: "stabil: Vordach, Gestell", open: 8.2, lip: 4.5, inner: 20, lip2: 7, depth: 12.3, foot: 10, bore: 3.4, screw: ["M8 × 16", 0.10], end: ["M8 × 16", 0.10],
    S: { price: 14.43, kg: 1.759, Iu: 90645, Iv: 90645 }, D: { price: 26.18, kg: 3.133, Iu: 171398, Iv: 700383 }, bracket: 0.50, nut: 0.12, capS: 0.12, capD: 0.35, hinge: 4.44, fix45: 2.37, slotNut: "M8", stell: ["Justierfuß D40, M8 × 50", 0.78], door: ["Leichtes Scharnier Aluminium 40×40", 2.56], magnet: ["Magnetschnäpper 30, 40 und 45", 0.54], plate2: 1.18, hold: [1000, 50] },
  B45: { name: "45er, Nut 10", type: "B-Typ Nut 10", b: 45, use: "schwer: Maschinenbau", open: 10.2, lip: 4.5, inner: 20, lip2: 9, depth: 14, foot: 10, bore: 5, screw: ["M8 × 16", 0.10], end: ["M12 × 20", null],
    S: { price: 14.22, kg: 1.551, Iu: 109971, Iv: 109971 }, D: { price: 26.69, kg: 3.069, Iu: 235902, Iv: 821520 }, bracket: 0.61, nut: 0.14, capS: 0.16, capD: 0.37, hinge: 8.55, fix45: 3.89, slotNut: "M8", stell: ["Justierfuß D80, M12 × 80", 1.33], door: ["Leichtes Scharnier Aluminium 45×45", 2.89], magnet: ["Magnetschnäpper 30, 40 und 45", 0.54], plate2: 1.42, hold: [1000, 50] },
};
/**
 * Weitere Baureihen. Gewicht aus dem Querschnitt geschätzt. Für sie liegt kein belegtes Trägheitsmoment vor, deshalb `ohne: true`:
 * kein Urteil zur Tragkraft, keine Dächer. Die übernommenen Werte der Nachbarreihe verteilen nur die Last auf die Füße.
 */
const weitere = (von, x, kg) => ({ ...SYSTEMS[von], ohne: true, bracket: null, nut: null, capS: null, capD: null, hinge: null, fix45: null, plate2: null, hold: [0, 0], stell: [SYSTEMS[von].stell[0], null], ...x, S: { ...SYSTEMS[von].S, price: null, kg: kg[0] }, D: { ...SYSTEMS[von].D, price: null, kg: kg[1] } });
Object.assign(SYSTEMS, {
  A20: weitere("B20", { name: "20er, Nut 5", use: "leicht, I-Typ", type: "I-Typ Nut 5", open: 5, lip: 1.8, inner: 11.4, lip2: 3.3, depth: 6.35, foot: 5.4, bore: 2.1 }, [0.41, 0.72]),
  C30: weitere("B30", { name: "30er, Nut 6", type: "I-Typ Nut 6", use: "mittel, I-Typ", stell: ["Justierfuß M6", null], open: 6.2, lip: 3, inner: 16, lip2: 5.6, depth: 9.6, foot: 8, bore: 2.5, end: ["M6 × 16", null] }, [0.93, 1.61]),
  D40: weitere("I40", { name: "40er, Nut 10", type: "B-Typ Nut 10", use: "stabil, B-Typ", stell: ["Justierfuß D80, M12 × 80", 1.33], open: 10.2, lip: 3.5, inner: 20, lip2: 7.5, depth: 12, foot: 9, bore: 5, end: ["M12 × 20", null] }, [1.47, 2.36]),
  O45: weitere("B45", { name: "45er, Nut 8", type: "O-Typ Nut 8", use: "schwer, O-Typ", stell: ["Justierfuß D40, M8 × 50", 0.78], open: 8.2, lip: 3.5, inner: 17, lip2: 7.5, depth: 12, foot: 9, bore: 3.3, end: ["M8 × 16", 0.10] }, [2.24, 3.57]),
});
/** Baureihen für eine Vorlage: Dächer nur aus den Reihen mit belegten Werten */
export const systemsFor = (t) => Object.entries(SYSTEMS).filter(([, s]) => !s.ohne || !TEMPLATES[t].kind);
/** Lenkrollen mit Rückenloch und Bremse */
export const WHEELS = { klein: { name: "Lenkrolle 50 mit Bremse", h: 70, r: 25, max: 27, price: 1.61 }, gross: { name: "Lenkrolle 75 mit Bremse", h: 100, r: 37.5, max: 60, price: 4.94 } };
export const wheelOf = (sys) => (SYSTEMS[sys].b === 20 ? WHEELS.klein : WHEELS.gross);

/** Platten: Dicke mm, kg je m², Preis netto je m² (null = im Baumarkt oder Plattenhandel erfragen) */
export const MATS = {
  steg16: { name: "Stegplatte 16 mm", t: 16, kg: 2.7, price: 15.96, color: 0x9fd4ef, opacity: 0.36 }, trapez: { name: "Trapezblech, 20 mm hoch", t: 20, kg: 5, price: null, color: 0x5b6672, opacity: 1 },
  glas10: { name: "VSG-Glas 10 mm", t: 10, kg: 25, price: null, color: 0xa9dccb, opacity: 0.3 }, multi30: { name: "Multiplex 30 mm", t: 30, kg: 20.4, price: null, color: 0xc79a5f, opacity: 1 },
  multi12: { name: "Multiplex 12 mm", t: 12, kg: 8.2, price: null, color: 0xc79a5f, opacity: 1 }, stahl12: { name: "Stahlplatte 12 mm", t: 12, kg: 94.2, price: null, color: 0x8b97a3, opacity: 1 },
  pc4: { name: "Polycarbonat 4 mm", t: 4, kg: 4.8, price: null, color: 0x9fd4ef, opacity: 0.28 }, alu4: { name: "Aluverbund 4 mm", t: 4, kg: 5.5, price: null, color: 0xdfe4ea, opacity: 1 }, loch: { name: "Lochblech 1,5 mm", t: 1.5, kg: 8, price: null, color: 0x4a90d9, opacity: 0.85 },
};

export const TEMPLATES = {
  vordach: { name: "Vordach", hint: "Haustür, Fahrräder", kind: "dach", dims: { w: 1900, d: 1000, h: 2060 }, lim: { w: [600, 6000], d: [500, 3000], h: [1900, 3000] }, sys: "I40", plateName: "Dachplatte", mats: ["steg16", "alu4", "trapez", "glas10"] },
  terrasse: { name: "Terrassendach", hint: "am Haus, mit Stützen", kind: "dach", dims: { w: 4000, d: 2800, h: 2300 }, lim: { w: [1500, 7000], d: [1500, 4000], h: [1900, 3000] }, posts: 4, rafters: 2, sys: "B45", plateName: "Dachplatte", mats: ["steg16", "trapez", "glas10"] },
  carport: { name: "Carport", hint: "frei stehend, Unterstand", kind: "dach", free: true, dims: { w: 5000, d: 2900, h: 2200 }, lim: { w: [1500, 7000], d: [1500, 4000], h: [1800, 3000] }, posts: 4, sys: "B45", items: [{ k: "aussteif", face: "v" }, { k: "aussteif", face: "h" }, { k: "aussteif", face: "l" }], plateName: "Dachplatte", mats: ["trapez", "steg16", "glas10"] },
  werkbank: { name: "Werkbank", hint: "Garage, Werkstatt, Labor", dims: { w: 1600, d: 700, h: 900 }, lim: { w: [500, 3000], d: [400, 1200], h: [500, 1200] }, sys: "I40", load: 120, loadName: "Last auf der Platte", base: "fuss", plateName: "Arbeitsplatte", mats: ["multi30", "stahl12"], lower: 160 },
  gestell: { name: "Maschinengestell", hint: "Untergestell, Anlage, Prüfstand", dims: { w: 1200, d: 800, h: 850 }, lim: { w: [400, 3000], d: [400, 2000], h: [300, 1800] }, sys: "B45", load: 0, loadName: "Zusätzliche Last", base: "fuss", plateName: "Grundplatte", mats: ["stahl12", "multi30"], lower: 120, mach: { kg: 400, w: 800, d: 500, h: 900 } },
  regal: { name: "Regal", hint: "Keller, Lager, Küche", dims: { w: 1000, d: 400, h: 1800 }, lim: { w: [300, 2000], d: [200, 900], h: [400, 2500] }, sys: "B30", load: 50, loadName: "Last je Boden", base: "fuss", levels: 4, items: [{ k: "aussteif", face: "h" }], plateName: "Böden", mats: ["multi12", "alu4"] },
  wagen: { name: "Rollwagen", hint: "Werkzeug, Transport", dims: { w: 900, d: 550, h: 900 }, lim: { w: [400, 1600], d: [350, 1000], h: [400, 1300] }, sys: "B30", load: 80, loadName: "Last oben", base: "rolle", plateName: "Platte", mats: ["multi30", "multi12", "alu4"], lower: 60, items: [{ k: "griff", side: "l" }] },
  haube: { name: "Schutzhaube", hint: "Umhausung, 3D-Drucker, Terrarium", dims: { w: 700, d: 600, h: 800 }, lim: { w: [250, 1900], d: [250, 1500], h: [250, 1900] }, sys: "B20", load: 5, loadName: "Last oben", base: "ohne", plateName: "Scheiben", mats: ["pc4", "alu4"] },
  frei: { name: "Freies Gestell", hint: "leerer Rahmen, alles selbst", dims: { w: 1000, d: 600, h: 1000 }, lim: { w: [200, 4000], d: [200, 3000], h: [200, 3000] }, sys: "I40", load: 50, loadName: "Last oben", base: "fuss", plateName: "Platte oben", mats: ["multi12", "multi30", "alu4"], noPlates: true },
};
export const FACES = { v: "vorn", h: "hinten", l: "links", r: "rechts" };
/** Elemente zum Dazunehmen: where = für welche Vorlagen, choose = Auswahl beim Einsetzen */
export const ITEMS = {
  boden: { name: "Zwischenboden", text: "Rahmen mit Platte in beliebiger Höhe", where: (T, t) => !T.kind && t !== "regal", choose: "z" },
  wand: { name: "Wand", text: "Platte außen auf einer Seite", where: (T, t) => !T.kind && t !== "haube", choose: "face", mats: ["alu4", "pc4", "loch", "multi12"] },
  tuer: { name: "Tür", text: "mit Rahmen, Scharnieren und Griff", where: (T) => !T.kind, choose: "face", mats: ["pc4", "alu4", "loch"] },
  aufsatz: { name: "Lochwand oben", text: "für Werkzeug, hinten aufgesetzt", where: (T, t) => ["werkbank", "wagen", "gestell"].includes(t), once: true },
  mitte: { name: "Mittelstütze", text: "zwei Pfosten in der Mitte", where: (T, t) => ["werkbank", "gestell"].includes(t), once: true },
  griff: { name: "Schiebegriff", text: "aus Profilen, an der Seite", where: (T, t) => ["wagen", "werkbank", "gestell"].includes(t), once: true },
  aussteif: { name: "Eckstreben 45°", text: "gegen Wackeln", where: (T, t, st) => T.kind !== "dach" || st.mount !== "streben", choose: "face" },
  seite: { name: "Seitenwand", text: "Wind- und Regenschutz", where: (T, t, st) => T.kind === "dach" && !T.free && st.mount !== "streben", choose: "side", mats: ["pc4", "alu4", "multi12"] },
  rinne: { name: "Regenrinne", text: "vorn unter dem Dach", where: (T) => T.kind === "dach", once: true },
};

export function start(t) {
  const T = TEMPLATES[t], st = { t, ...T.dims, sys: T.sys, load: T.load ?? 0, base: T.base ?? "ohne", plates: !T.noPlates, mat: T.mats[0], levels: T.levels ?? null, posts: T.posts ?? 2, bolt: !!T.free, wallfix: t === "regal", mount: "stuetzen", bigRafter: t !== "vordach", bigPost: t !== "vordach", rafters: T.rafters ?? 0, slope: t === "carport" ? 5 : 10, dowels: 0, wall: "vollziegel",
    zone: "2", alt: 285, wind: "2", above: 3, crossX: null, mach: null, removed: [], doubled: {}, extras: [], items: (T.items ?? []).map((x, i) => ({ id: `i${i}`, ...x })) };
  if (T.mach) st.mach = machine(T.mach, st);
  return st;
}
/** Maschine mittig, vier Füße 60 mm vom Rand; pts = Lage der Füße zur Maschinenmitte */
export function machine(m, st, n = 4) {
  const w = Math.min(m.w, st.w), d = Math.min(m.d, st.d), a = w / 2 - Math.min(60, w / 4), c = d / 2 - Math.min(60, d / 4);
  const pts = n === 3 ? [[-a, -c], [a, -c], [0, c]] : n === 6 ? [[-a, -c], [0, -c], [a, -c], [-a, c], [0, c], [a, c]] : [[-a, -c], [a, -c], [-a, c], [a, c]];
  return { kg: m.kg, w, d, h: m.h, x: st.w / 2, y: st.d / 2, pts };
}

export const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const near = (a, b, e = 0.6) => Math.abs(a - b) <= e;
export const r1 = (x) => Math.round(x * 10) / 10;

/* ---------- Querschnitt ---------- */
/** Umriss gegen den Uhrzeigersinn, Mitte = 0/0; dbl = zwei Module übereinander (v-Richtung) */
export function section(sys, dbl) {
  const s = SYSTEMS[sys], b = s.b, h = dbl ? 2 * b : b, out = [];
  const slot = [[-s.open / 2, 0], [-s.open / 2, s.lip], [-s.inner / 2, s.lip], [-s.inner / 2, s.lip2], [-s.foot / 2, s.depth], [s.foot / 2, s.depth], [s.inner / 2, s.lip2], [s.inner / 2, s.lip], [s.open / 2, s.lip], [s.open / 2, 0]];
  const side = (corner, dir, inw, centers) => { out.push(corner); for (const c of centers) for (const [t, n] of slot) out.push([corner[0] + dir[0] * (c + t) + inw[0] * n, corner[1] + dir[1] * (c + t) + inw[1] * n]); };
  const mid = dbl ? [b / 2, 1.5 * b] : [b / 2];
  side([-b / 2, -h / 2], [1, 0], [0, 1], [b / 2]);
  side([b / 2, -h / 2], [0, 1], [-1, 0], mid);
  side([b / 2, h / 2], [-1, 0], [0, -1], [b / 2]);
  side([-b / 2, h / 2], [0, -1], [1, 0], mid);
  return { outline: out, circles: dbl ? [[0, -b / 2, s.bore], [0, b / 2, s.bore]] : [[0, 0, s.bore]] };
}

/* ---------- Aufbau aus der Vorlage ---------- */
export function build(st) {
  const T = TEMPLATES[st.t], S = SYSTEMS[st.sys], b = S.b, beams = [], plates = [], feet = [], hinges = [], parts = [], notes = [];
  /** Profil von p in Richtung d; v = Richtung der hohen Seite bei Doppelprofil */
  const beam = (id, name, p, d, len, v, dbl = false, o = {}) => { if (len > 1) beams.push({ id, name, p, d, v, u: cross(v, d), len, dbl: st.doubled[id] ?? dbl, ...o }); };
  const plate = (id, name, o, size, mat, x = {}) => plates.push({ id, name, o, size, mat, ...x });
  const has = (k) => st.items.find((i) => i.k === k), { w, d, h } = st;
  /** Schräges Profil zwischen zwei Gelenken: F = Punkt auf der Fläche, n = Richtung davon weg, on = Profil dahinter */
  const tilted = (id, name, A, B, o, kind = "gelenk", dbl = false, v0 = Z) => {
    const P = add(A.F, A.n, b), Q = add(B.F, B.n, b), D = add(Q, P, -1), l = Math.hypot(...D), dir = D.map((x) => x / l), len = l - 2 * b; if (len < 50) return false;
    let v = add(v0, dir, -dot(v0, dir)); const m = Math.hypot(...v); v = v.map((x) => x / m);
    beam(id, name, add(P, dir, b), dir, len, v, dbl, { tilt: true, ...o });
    hinges.push({ beam: id, end: 0, on: A.on, kind, F: A.F, p: P, d1: A.n.map((x) => -x), d2: dir }, { beam: id, end: 1, on: B.on, kind, F: B.F, p: Q, d1: B.n.map((x) => -x), d2: dir.map((x) => -x) });
    return true;
  };
  /** Strebe 45° in der Ecke: O = innere Ecke, e1 am Pfosten entlang nach unten, e2 am Querprofil entlang */
  const corner = (id, O, e1, e2, post, rail, max, item) => { const a = max; return tilted(id, "Eckstrebe", { F: add(O, e1, a), n: e2, on: post }, { F: add(O, e2, a), n: e1, on: rail }, { item, brace: true }, "45", false, cross(e1, e2)); };

  if (T.kind === "dach") {
    const s = st.slope * Math.PI / 180, tan = Math.tan(s), cos = Math.cos(s), sin = Math.sin(s), big = w / (st.posts - 1) > 1500 || st.t !== "vordach";
    const zFront = h - b / 2 + b * tan, zWall = zFront + (d - 4 * b) * tan, struts = st.mount === "streben" && !T.free, dir = [0, cos, -sin], up = [0, sin, cos], n = st.posts, pb = st.bigPost ? b : b / 2, px = (i) => b / 2 + (w - b) * i / (n - 1);
    const rail = (id, name, y, top, dbl) => { const q = st.doubled[id] ?? dbl; beam(id, name, [0, y, top - (q ? b : b / 2)], X, w, Z, dbl, { rail: true }); return top - (q ? 2 * b : b); }; // gibt die Unterkante zurück
    let under = rail("vorn", "Träger vorn", d - b / 2, h, big), back = 0;
    if (T.free) back = rail("hinten", "Träger hinten", b / 2, zWall + b / 2, big); else beam("wand", "Wandprofil", [0, b / 2, zWall], X, w, Z, false, { wall: true });
    if (!struts) for (let i = 0; i < n; i++) beam(`stuetze${i}`, "Stütze", [px(i), d - pb, 0], Z, under, Y, st.bigPost, { post: true });
    if (T.free) for (let i = 0; i < n; i++) { beam(`hstuetze${i}`, "Stütze hinten", [px(i), pb, 0], Z, back, Y, st.bigPost, { post: true }); beam(`riegel${i}`, "Riegel", [px(i), 2 * pb, under - 1.5 * b], Y, d - 4 * pb, Z); }
    if (struts) { const zB = under - b, zA = Math.max(300, zB - (d - 2.5 * b));
      for (let i = 0; i < n; i++) { beam(`wandv${i}`, "Wandstütze", [px(i), b / 2, zA - 1.5 * b], Z, zWall - b / 2 - zA + 1.5 * b, Y, false, { wall: true });
        tilted(`strebe${i}`, "Tragstrebe", { F: [px(i), b, zA], n: Y, on: `wandv${i}` }, { F: [px(i), d - b / 2, under], n: [0, 0, -1], on: "vorn" }, {}); } }
    const m = Math.max(2, Math.ceil((w - b) / (st.mat.startsWith("glas") ? 600 : 750)) + 1 + st.rafters);
    for (let i = 0; i < m; i++) { const x = b / 2 + (w - b) * i / (m - 1);
      tilted(`sparren${i}`, "Sparren", { F: [x, b, zWall], n: Y, on: T.free ? "hinten" : "wand" }, { F: [x, d - b, zFront], n: [0, -1, 0], on: "vorn" }, { rafter: true }, "gelenk", st.bigRafter); }
    // die Dachplatte liegt oben auf den Sparren
    const y0 = T.free ? -60 : 2, y1 = d + 60, lift = beams.find((q) => q.rafter)?.dbl ? b : b / 2, base = add([0, b + b, zWall], up, lift + 0.5), t = MATS[st.mat].t;
    if (st.plates) plates.push({ id: "dach", name: "Dachplatte", o: add(base, dir, (y0 - 2 * b) / cos), u: X, v: dir, dims: [w, (y1 - y0) / cos, t], mat: st.mat, on: beams.filter((q) => q.rafter).map((q) => q.id), roof: true });
    for (const it of st.items) {
      if (it.k === "rinne") parts.push({ id: it.id, name: "Regenrinne", kind: "rinne", o: [0, d + 62, h - b * 0.3 - 40], len: w, count: Math.ceil(w / 2000), price: null });
      if (it.k === "seite" && !struts) { // links = von außen auf die Wand gesehen
        const x = it.side === "r" ? b / 2 : w - b / 2, k = S.depth - 1, m1 = MATS[it.mat ?? "pc4"], z0 = 100, hi = under - 60 - b;
        beam(`${it.id}_w`, "Wandpfosten", [x, b / 2, 0], Z, zWall - b / 2, X, false, { wall: true, item: it.id });
        beam(`${it.id}_u`, "Seite unten", [x, b, z0 + b / 2], Y, d - b - 2 * pb, Z, false, { item: it.id }); beam(`${it.id}_o`, "Seite oben", [x, b, hi + b / 2], Y, d - b - 2 * pb, Z, false, { item: it.id });
        plate(`${it.id}_p`, `Seitenwand ${FACES[it.side]}`, [x - m1.t / 2, b - k, z0 + b - k], [m1.t, d - b - 2 * pb + 2 * k, hi - z0 - b + 2 * k], it.mat ?? "pc4", { item: it.id, slot: true }); }
      if (it.k === "aussteif" && !struts) { const lay = it.face === "v" ? [["stuetze", "vorn", d - b / 2, under]] : it.face === "h" && T.free ? [["hstuetze", "hinten", b / 2, back]] : [], a = Math.min(600, (w - b) / (n - 1) * 0.35);
        for (const [pre, ra, y, z] of lay) for (let i = 0; i < n; i++) for (const e of [-1, 1]) if (i + e >= 0 && i + e < n) corner(`${it.id}_${i}${e > 0 ? "r" : "l"}`, [px(i) + e * b / 2, y, z], [0, 0, -1], [e, 0, 0], `${pre}${i}`, ra, a, it.id);
        if (it.face === "l" && T.free) for (let i = 0; i < n; i++) { const k = Math.min(900, (d - 4 * pb) * 0.4), z = under - 2 * b; corner(`${it.id}_${i}v`, [px(i), d - 2 * pb, z], [0, 0, -1], [0, -1, 0], `stuetze${i}`, `riegel${i}`, k, it.id); corner(`${it.id}_${i}h`, [px(i), 2 * pb, z], [0, 0, -1], Y, `hstuetze${i}`, `riegel${i}`, k, it.id); }
      }
    }
  } else {
    const W = wheelOf(st.sys), z0 = st.base === "fuss" ? 40 : st.base === "rolle" ? W.h : 0, over = st.t === "gestell", pt = MATS[st.mat].t;
    const top = !st.plates || ["regal", "haube"].includes(st.t) ? h : h - pt; // Höhe zählt bis Oberkante Platte
    const cols = [["vl", b / 2, b / 2], ["vr", w - b / 2, b / 2], ["hl", b / 2, d - b / 2], ["hr", w - b / 2, d - b / 2]], label = { vl: "vorn links", vr: "vorn rechts", hl: "hinten links", hr: "hinten rechts" };
    const auf = has("aufsatz"), HA = 600, big = over && (st.doubled.oben_v ?? true), postTop = over ? top - (big ? 2 * b : b) : top;
    const stand = (x, y) => { if (st.base !== "ohne") feet.push({ p: [x, y, 0], h: z0, wheel: st.base === "rolle" ? W : null }); };
    for (const [k, x, y] of cols) { beam(`p_${k}`, `Pfosten ${label[k]}`, [x, y, z0], Z, postTop - z0 + (auf && !over && k[0] === "h" ? HA : 0), Y, false, { post: true }); stand(x, y); }
    /** Rahmen, Oberkante auf Höhe z; ext = lange Seiten laufen über die Pfosten */
    const frame = (k, name, z, dbl = false, o = {}, ext = false) => {
      const lo = (id, q) => z - ((st.doubled[id] ?? q) ? b : b / 2), x0 = ext ? 0 : b;
      for (const [s, y] of [["v", b / 2], ["h", d - b / 2]]) beam(`${k}_${s}`, `${name} ${FACES[s]}`, [x0, y, lo(`${k}_${s}`, dbl)], X, w - 2 * x0, Z, dbl, o);
      for (const [s, x] of [["l", b / 2], ["r", w - b / 2]]) beam(`${k}_${s}`, `${name} ${FACES[s]}`, [x, b, lo(`${k}_${s}`, dbl)], Y, d - 2 * b, Z, dbl, o);
      return ["v", "h", "l", "r"].map((s) => `${k}_${s}`);
    };
    const bars = (k, name, z) => { // Querstreben: von selbst alle 800 mm oder genau unter den Maschinenfüßen
      const n = Math.ceil((w - b) / 800) - 1, xs = st.crossX ?? Array.from({ length: Math.max(0, n) }, (_, i) => b / 2 + (w - b) * (i + 1) / (n + 1));
      return xs.map((x) => Math.min(w - 1.5 * b - 2, Math.max(1.5 * b + 2, x))).map((x, i) => { const id = `${k}${i}`, q = st.doubled[id] ?? false; beam(id, name, [x, b, z - (q ? b : b / 2)], Y, d - 2 * b, Z); return id; });
    };
    const inlay = (id, name, z, mat, x) => plate(id, name, [b + 1, 0, z], [w - 2 * b - 2, d, MATS[mat].t], mat, x);
    let lowTop = z0 + b, topOn, topUnder = top - b;
    if (st.t === "regal") {
      const n = st.levels, z1 = z0 + 80 + b, z2 = h - 14;
      for (let i = 0; i < n; i++) { const z = z1 + (z2 - z1) * i / (n - 1), on = frame(`e${i}`, `Boden ${i + 1}`, z, false, { noTop: true }); if (st.plates) inlay(`b${i}`, `Boden ${i + 1}`, z, st.mat, { on, live: true, shear: [on[0], on[1]] }); else plates.push({ ghost: true, on, live: true, size: [w - 2 * b, d, 0], o: [b, 0, z], mat: st.mat }); topOn = on; }
    } else {
      topOn = frame("oben", "Rahmen oben", top, over, {}, over);
      topUnder = over ? postTop : top - (beams.find((q) => q.id === "oben_v").dbl ? 2 * b : b);
      if (st.t !== "haube" && st.t !== "frei") topOn.push(...bars("quer", "Querstrebe", top));
      if (T.lower) { lowTop = z0 + T.lower + b; const on = frame("unten", "Rahmen unten", lowTop, false, { noTop: st.plates && st.t !== "gestell" }); if (st.plates && st.t !== "gestell") inlay("ablage", "Ablage", lowTop, "multi12", { on, shear: [on[0], on[1]] }); } else frame("unten", "Rahmen unten", lowTop);
      const back = auf && !over ? b : 0, area = { on: topOn, live: true, shear: [topOn[0], topOn[1]] };
      if (st.t !== "haube" && st.plates) plate("platte", T.plateName, [0, 0, top], [w, d - back, pt], st.mat, area); else plates.push({ ghost: true, ...area, shear: null, size: [w, d, 0], o: [0, 0, top], mat: st.mat });
      if (st.t === "haube" && st.plates) {
        const t = pt, k = S.depth - 1, H = h - z0 - 2 * b + 2 * k, zz = lowTop - k, open = (f) => st.items.some((i) => i.k === "tuer" && i.face === f), A = w - 2 * b + 2 * k, B = d - 2 * b + 2 * k;
        if (!open("v")) plate("vorn", "Scheibe vorn", [b - k, b / 2 - t / 2, zz], [A, t, H], st.mat, { slot: true, shear: ["p_vl", "p_vr"] }); if (!open("h")) plate("hinten", "Scheibe hinten", [b - k, d - b / 2 - t / 2, zz], [A, t, H], st.mat, { slot: true, shear: ["p_hl", "p_hr"] });
        if (!open("l")) plate("links", "Scheibe links", [b / 2 - t / 2, b - k, zz], [t, B, H], st.mat, { slot: true, shear: ["p_vl", "p_hl"] }); if (!open("r")) plate("rechts", "Scheibe rechts", [w - b / 2 - t / 2, b - k, zz], [t, B, H], st.mat, { slot: true, shear: ["p_vr", "p_hr"] });
        plate("deckel", "Scheibe oben", [b - k, b - k, h - b / 2 - t / 2], [A, B, t], st.mat, { slot: true, shear: ["oben_v", "oben_h"] });
      }
    }
    const side = { v: [X, [0, 1, 0], 0, w], h: [X, [0, -1, 0], d, w], l: [Y, [1, 0, 0], 0, d], r: [Y, [-1, 0, 0], w, d] };
    for (const it of st.items) {
      const mat = it.mat ?? ITEMS[it.k]?.mats?.[0], mt = mat ? MATS[mat].t : 0;
      if (it.k === "boden") { const z = Math.min(topUnder - 40, Math.max(lowTop + b + 40, it.z ?? (lowTop + topUnder) / 2)); const on = frame(it.id, "Zwischenboden", z, false, { item: it.id, noTop: true }); inlay(`${it.id}_p`, "Zwischenboden", z, "multi12", { on, item: it.id, shelf: true, shear: [on[0], on[1]] }); }
      if (it.k === "wand") { const zz = z0, H = (over ? top : h - (st.plates && !["regal"].includes(st.t) ? pt : 0)) - z0; const [a, n, o, len] = side[it.face]; const p = a === X ? [0, n[1] > 0 ? -mt : o, zz] : [n[0] > 0 ? -mt : o, 0, zz]; plate(`${it.id}_p`, `Wand ${FACES[it.face]}`, p, a === X ? [len, mt, H] : [mt, len, H], mat, { item: it.id, screwed: true, shear: { v: ["p_vl", "p_vr"], h: ["p_hl", "p_hr"], l: ["p_vl", "p_hl"], r: ["p_vr", "p_hr"] }[it.face] }); }
      if (it.k === "tuer") { // eigener Rahmen, liegt außen auf (so bleiben die Winkel innen frei), ab 900 mm zwei Flügel
        const [a, n, o, len] = side[it.face], two = len > 900, g = 3, wing = (len - (two ? g : 0)) / (two ? 2 : 1), zz = lowTop - b, H = (st.t === "regal" ? h - 14 : top) - zz - 2, off = add(n.map((x) => Math.abs(x) * o), n, -b / 2 - 2), k = S.depth - 1;
        if (wing < 3 * b || H < 3 * b) { notes.push("Für die Tür ist die Öffnung zu klein."); continue; }
        for (let i = 0; i < (two ? 2 : 1); i++) { const s0 = i * (wing + g), id = `${it.id}_${i}`, at = (s, z) => add(add(off, a, s), Z, z), f = { item: it.id, door: true };
          beam(`${id}a`, "Türrahmen hoch", at(s0 + b / 2, zz), Z, H, a, false, f); beam(`${id}b`, "Türrahmen hoch", at(s0 + wing - b / 2, zz), Z, H, a, false, f); beam(`${id}c`, "Türrahmen quer", at(s0 + b, zz + b / 2), a, wing - 2 * b, Z, false, f); beam(`${id}d`, "Türrahmen quer", at(s0 + b, zz + H - b / 2), a, wing - 2 * b, Z, false, f);
          const q = at(s0 + b - k, zz + b - k).map((x, j) => (n[j] ? x - mt / 2 : x)), L = wing - 2 * b + 2 * k; plate(`${id}p`, "Türfüllung", q, a === X ? [L, mt, H - 2 * b + 2 * k] : [mt, L, H - 2 * b + 2 * k], mat, { item: it.id, slot: true });
          for (const z of [zz + H * 0.15, zz + H * 0.85]) parts.push({ id: it.id, name: S.door[0], price: S.door[1], kind: "band", o: add(at(i ? len + 1.5 : -1.5, z), n, b / 2 + 1), a: n, n: a });
          parts.push({ id: it.id, name: "Türgriff", price: null, kind: "tgriff", o: add(at(i ? s0 + b / 2 : s0 + wing - b / 2, zz + H / 2), n, -b / 2), a, n }, { id: it.id, name: S.magnet[0], price: S.magnet[1], kind: null }); }
      }
      if (it.k === "aufsatz") { // Pfosten hinten laufen nach oben weiter (Gestell: eigene Pfosten auf dem Träger)
        const zb = over ? top : top, z1 = zb + 120, z2 = zb + HA - b / 2; if (over) { notes.push("Die Lochwand steht beim Maschinengestell auf dem hinteren Träger."); for (const [s, x] of [["l", b / 2], ["r", w - b / 2]]) beam(`${it.id}_${s}`, "Pfosten Lochwand", [x, d - b / 2, zb], Z, HA, Y, false, { item: it.id }); }
        for (const [s, z] of [["u", z1], ["o", z2]]) beam(`${it.id}_${s}`, `Querprofil Lochwand`, [b, d - b / 2, z], X, w - 2 * b, Z, false, { item: it.id });
        plate(`${it.id}_p`, "Lochwand", [b + 2, d - b - 1.5, z1 - b / 2], [w - 2 * b - 4, 1.5, z2 - z1 + b], "loch", { item: it.id, screwed: true });
        if (over) { const q = plates.find((x) => x.id === "platte"); if (q) q.size[1] = d - b; } }
      if (it.k === "mitte") for (const [s, y] of [["v", b / 2], ["h", d - b / 2]]) { beam(`${it.id}_${s}`, `Mittelstütze ${FACES[s]}`, [w / 2, y, lowTop], Z, topUnder - lowTop, Y, false, { item: it.id, post: true }); beam(`${it.id}_u${s}`, "Mittelstütze unten", [w / 2, y, z0], Z, lowTop - b - z0, Y, false, { item: it.id, post: true }); stand(w / 2, y); }
      if (it.k === "griff") { const z = topUnder - 60, L = 110; for (const [s, y] of [["v", b / 2], ["h", d - b / 2]]) beam(`${it.id}_${s}`, "Griffarm", [-L, y, z], X, L, Z, false, { item: it.id, grip: true }); beam(`${it.id}_q`, "Griffstange", [-L - b / 2, 0, z], Y, d, Z, false, { item: it.id, grip: true }); }
      if (it.k === "aussteif") { const f = it.face, along = f === "v" || f === "h", rail = st.t === "regal" ? `e${st.levels - 1}_${f}` : `oben_${f}`, q = beams.find((x) => x.id === rail); if (!q) continue;
        const z = q.p[2] - (q.dbl ? b : b / 2), len = along ? w : d, a = Math.min((len - 2 * b) * 0.42, (z - lowTop) * 0.42, 9 * b), y = f === "v" ? b / 2 : d - b / 2, x = f === "l" ? b / 2 : w - b / 2;
        const ends = along ? [[[b, y, z], X, f + "l"], [[w - b, y, z], [-1, 0, 0], f + "r"]] : [[[x, b, z], Y, "v" + f], [[x, d - b, z], [0, -1, 0], "h" + f]];
        ends.forEach(([O, e2, post], i) => { if (!corner(`${it.id}_${i}`, O, [0, 0, -1], e2, `p_${post}`, rail, a, it.id)) notes.push("Für Eckstreben ist hier zu wenig Platz."); }); }
    }
  }
  // selbst eingesetzte Profile, danach Entferntes weglassen
  const list = beams.filter((x) => !st.removed.includes(x.id));
  for (const e of st.extras) {
    const A = list.find((x) => x.id === e.a), s = e.dir ? stub(A, e, b) : strut(A, list.find((x) => x.id === e.b), e.at, b);
    if (s && !st.removed.includes(e.id)) list.push({ id: e.id, name: e.dir ? "Freies Profil" : "Strebe", ...s, dbl: st.doubled[e.id] ?? false, extra: e });
  }
  const ids = new Set(list.map((x) => x.id)), J = joints(list, b);
  return { st, beams: list, plates: plates.filter((p) => !p.on || (p.on = p.on.filter((i) => ids.has(i)))), feet, hinges: hinges.filter((g) => ids.has(g.beam) && ids.has(g.on)), parts, notes: [...new Set(notes)], ...J };
}
/** Profil, das frei an einem anderen ansetzt: at = Abstand vom Anfang, dir = Richtung, len = Länge */
export function stub(A, e, b) {
  if (!A || A.tilt || Math.abs(dot(A.d, e.dir)) > 0.01) return null;
  const at = Math.min(A.len - b / 2, Math.max(b / 2, e.at)), k = e.dir.findIndex((x) => x), h2 = half(A, k, b), neg = e.dir[k] < 0, d = e.dir.map(Math.abs), p = add(add(A.p, A.d, at), e.dir, neg ? h2 + e.len : h2), v = k === 2 ? A.d.map(Math.abs) : Math.abs(A.d[2]) > 0.9 ? Z : Z;
  return { p, d, v, u: cross(v, d), len: e.len, range: [b / 2, A.len - b / 2] };
}

/** Strebe zwischen zwei parallelen Profilen, at = Abstand (mm) vom gemeinsamen Anfang; null, wenn es nicht passt */
export function strut(A, B, at, b) {
  if (!A || !B || A === B || Math.abs(dot(A.d, B.d)) < 0.999 || A.tilt || B.tilt) return null;
  const k = A.d.findIndex((x) => Math.abs(x) > 0.9), lo = Math.max(A.p[k], B.p[k]), hi = Math.min(A.p[k] + A.len, B.p[k] + B.len);
  if (hi - lo < b) return null;
  const pos = Math.min(hi - b / 2, Math.max(lo + b / 2, lo + at)), a = [...A.p], c = [...B.p]; a[k] = c[k] = pos;
  const diff = add(c, a, -1), ax = diff.findIndex((x) => Math.abs(x) > 1);
  if (ax < 0 || diff.some((x, i) => i !== ax && Math.abs(x) > b / 2)) return null; // nur gerade Verbindungen
  const sgn = Math.sign(diff[ax]), half = (q) => (q.dbl && Math.abs(q.v[ax]) > 0.9 ? b : b / 2), len = Math.abs(diff[ax]) - half(A) - half(B);
  if (len < 10) return null;
  const d = [0, 0, 0]; d[ax] = 1; const p = [...a];
  p[ax] = sgn > 0 ? a[ax] + half(A) : c[ax] + half(B);
  const v = Math.abs(A.d[2]) > 0.9 || ax === 2 ? A.d.map(Math.abs) : Z;
  return { p, d, v, u: cross(v, d), len, range: [b / 2, hi - lo - b / 2] };
}

/** Halbe Ausdehnung eines Profils in Achsrichtung k */
const half = (q, k, b) => Math.abs(q.u[k]) * b / 2 + Math.abs(q.v[k]) * (q.dbl ? b : b / 2);
export function span(q, k, b) { const e = q.p[k] + q.d[k] * q.len, m = half(q, k, b) * (1 - Math.abs(q.d[k])); return [Math.min(q.p[k], e) - m, Math.max(q.p[k], e) + m]; }

/** Alle stumpfen Stöße und die Winkel daran: überall dort, wo das Gegenprofil neben dem Stoß weiterläuft und Platz ist */
export function joints(beams, b) {
  const brackets = [], joints = [], str = beams.filter((q) => !q.tilt);
  for (const q of str) for (const end of [0, 1]) {
    const e = add(q.p, q.d, end * q.len), dir = end ? q.d : q.d.map((x) => -x), k = q.d.findIndex((x) => Math.abs(x) > 0.9);
    const t = str.find((o) => o !== q && Math.abs(dot(o.d, q.d)) < 0.01 && [0, 1, 2].every((i) => { const [a, c] = span(o, i, b); return i === k ? near(dir[k] > 0 ? a : c, e[k]) : e[i] > a - 0.6 && e[i] < c + 0.6; }));
    if (!t) continue;
    const J = { beam: q.id, end, on: t.id, n: 0 }; joints.push(J);
    const m = t.d.findIndex((x) => Math.abs(x) > 0.9), [a, c] = span(t, m, b), hq = half(q, m, b);
    for (const s of [-1, 1]) {
      if (q.noTop && m === 2 && s > 0) continue;
      const from = e[m] + s * hq; // hier beginnt die Ecke
      if (s > 0 ? c - from < b - 0.5 : from - a < b - 0.5) continue;
      const o = [...e]; o[m] = from; const g = [0, 0, 0]; g[m] = s;
      const box = [o, add(add(o, g, b), dir, -b)]; // liegt dort schon ein anderes Profil?
      const w2 = cross(dir, g), blocked = str.some((x) => x !== q && x !== t && [0, 1, 2].every((i) => { const [l, r] = span(x, i, b), pad = Math.abs(w2[i]) * b / 4; return Math.min(box[0][i], box[1][i]) - pad < r - 1 && Math.max(box[0][i], box[1][i]) + pad > l + 1; }));
      if (!blocked) { brackets.push({ o, a: dir.map((x) => -x), g, beam: q.id, on: t.id }); J.n++; }
    }
  }
  return { brackets, joints };
}

/* ---------- Körper (für 3D und STEP) ---------- */
const ring = (r, n = 20) => Array.from({ length: n }, (_, i) => [r * Math.cos(i * 2 * Math.PI / n), r * Math.sin(i * 2 * Math.PI / n)]);
/** at = Profil, zu dem ein Kleinteil gehört (für die Anleitung), item = Element aus dem Katalog */
export function solids(M) {
  const { st } = M, S = SYSTEMS[st.sys], b = S.b, out = [];
  for (const q of M.beams) out.push({ id: q.id, item: q.item, kind: "beam", name: `${q.name} ${r1(q.len)}`, o: q.p, u: q.u, v: q.v, d: q.d, len: q.len, key: q.dbl ? "D" : "S", ...section(st.sys, q.dbl) });
  const k = b - 2, t = Math.max(3, b / 9);
  M.brackets.forEach((w, i) => { // Winkel: zwei Schenkel mit Schräge
    const d = cross(w.a, w.g), o = add(w.o, d, -k / 2);
    out.push({ id: `w${i}`, at: w.beam, on: w.on, kind: "bracket", name: "Winkel", o, u: w.a, v: w.g, d, len: k, outline: [[0, 0], [k, 0], [k, t], [t + 2, t + 2 + (k - 2 * t - 2) * 0.35], [t, k], [0, k]], circles: [] });
  });
  for (const g of M.hinges) { // Gelenk: zwei halbe Laschen, die sich im Drehpunkt treffen, vereinfacht
    let n = cross(g.d1, g.d2); const m = Math.hypot(...n), r = b / 2 - 1; n = m > 0.01 ? n.map((x) => x / m) : X;
    for (const [e, s] of [[g.d1, -1], [g.d2, 1]]) { const v = cross(n, e), k1 = r * 0.72; out.push({ id: "g", at: g.beam, on: g.on, kind: "bracket", name: g.kind === "45" ? "Verbinder 45°" : "Gelenk", o: add(g.p, n, s > 0 ? 0.5 : -r), u: e, v, d: n, len: r - 0.5, outline: [[-k1 * 0.7, -k1 * 0.7], [0, -k1], [b - 5, -k1], [b - 5, -r], [b, -r], [b, r], [b - 5, r], [b - 5, k1], [0, k1], [-k1 * 0.7, k1 * 0.7], [-k1, 0]], circles: [[0, 0, 4]] }); }
  }
  for (const f of M.feet) {
    if (f.wheel) { const R = f.wheel.r, W = R * 0.6; out.push({ id: "f", kind: "foot", name: "Rolle", o: add(f.p, [0, 12 + W / 2, R]), u: X, v: Z, d: [0, -1, 0], len: W, outline: ring(R, 28), circles: [[0, 0, 5]] }, { id: "f", kind: "steel", name: "Rollengabel", o: add(f.p, [0, 0, f.h - 5]), u: X, v: Y, d: Z, len: 5, outline: ring(b * 0.5, 20), circles: [] });
      for (const y of [12 - W / 2 - 4, 12 + W / 2 + 1]) out.push({ id: "f", kind: "steel", name: "Rollengabel", o: add(f.p, [0, y + 3, 0]), u: X, v: Z, d: [0, -1, 0], len: 3, outline: [[-9, R - 9], [9, R - 9], [b * 0.4, f.h - 5], [-b * 0.4, f.h - 5]], circles: [] }); }
    else out.push({ id: "f", kind: "foot", name: "Stellfuss Teller", o: f.p, u: X, v: Y, d: Z, len: 12, outline: ring(b * 0.55), circles: [] }, { id: "f", kind: "steel", name: "Stellfuss Spindel", o: add(f.p, Z, 12), u: X, v: Y, d: Z, len: f.h - 12, outline: ring(b / 8, 12), circles: [] });
  }
  for (const q of M.beams) if (q.post && !M.feet.length && TEMPLATES[st.t].kind === "dach" && q.p[2] < 1) // Bodenplatte: außen um die Stütze, vereinfacht als zwei Laschen
    for (const s of [-1, 1]) out.push({ id: "bp", at: q.id, kind: "bracket", name: "Bodenwinkel", o: add(q.p, [s * (b / 2 + 0.5), -b * 0.45, 0]), u: [s, 0, 0], v: Z, d: [0, s > 0 ? -1 : -1, 0], len: b * 0.9, outline: [[0, 0], [b * 1.3, 0], [b * 1.3, 5], [5, 5], [5, b * 1.6], [0, b * 1.6]], circles: [] });
  for (const p of M.plates) {
    if (p.ghost) continue; const m = MATS[p.mat], c = { id: p.id, item: p.item, kind: "plate", name: p.name, color: m.color, opacity: m.opacity, circles: [] };
    if (p.dims) { out.push({ ...c, o: add(p.o, cross(p.u, p.v), cross(p.u, p.v)[2] < 0 ? -p.dims[2] : 0), u: p.u, v: p.v, d: cross(p.u, p.v), len: p.dims[2], outline: [[0, 0], [p.dims[0], 0], [p.dims[0], p.dims[1]], [0, p.dims[1]]] }); continue; }
    const [sx, sy, sz] = p.size; out.push({ ...c, o: p.o, u: X, v: Y, d: Z, len: sz, outline: [[0, 0], [sx, 0], [sx, sy], [0, sy]] });
  }
  for (const p of M.parts) {
    if (p.kind === "rinne") { const a = Array.from({ length: 13 }, (_, i) => Math.PI + i * Math.PI / 12), f = (R) => a.map((x) => [R * Math.cos(x), R * Math.sin(x)]); out.push({ id: p.id, item: p.id, kind: "steel", name: p.name, o: p.o, u: Y, v: Z, d: X, len: p.len, outline: [...f(50), ...f(47).reverse()], circles: [] }); }
    if (p.kind === "band") out.push({ id: p.id, item: p.id, kind: "bracket", name: "Scharnier", o: add(add(p.o, p.a, -b * 0.8), Z, -b * 0.4), u: p.a, v: p.n, d: Z, len: b * 0.8, outline: [[0, -1.5], [b * 1.6, -1.5], [b * 1.6, 1.5], [0, 1.5]], circles: [] });
    if (p.kind === "tgriff") { const L = 120; out.push({ id: p.id, item: p.id, kind: "foot", name: "Türgriff", o: add(add(p.o, Z, -L / 2), p.a, -7), u: p.n.map((x) => -x), v: Z, d: p.a, len: 14, outline: [[0, 0], [30, 14], [30, L - 14], [0, L], [0, L - 16], [18, L - 26], [18, 26], [0, 16]], circles: [] }); }
  }
  for (const s of out) if (dot(cross(s.u, s.v), s.d) < 0) { // immer rechtshändig: sonst gespiegelt
    s.u = s.u.map((x) => -x); s.outline = s.outline.map(([x, y]) => [-x, y]).reverse(); s.circles = s.circles.map(([x, y, r]) => [-x, y, r]); }
  for (const s of out) { let a = 0; s.outline.forEach(([x, y], i) => { const [p, q] = s.outline[(i + 1) % s.outline.length]; a += x * q - p * y; }); if (a < 0) s.outline = [...s.outline].reverse(); } // Umriss immer gegen den Uhrzeigersinn
  return out;
}

/* ---------- Listen ---------- */
const baseName = (q) => q.name.replace(/ (vorn|hinten)( links| rechts)?$| (links|rechts)$/, "");
/** Platten nach Größe sortiert: Länge × Breite */
const plateSize = (p) => (p.dims ? [...p.dims] : [...p.size]).sort((x, y) => y - x);
/** anchors = Zahl der Wandanker aus der Statik */
export function lists(M, anchors = 0) {
  const { st } = M, S = SYSTEMS[st.sys], b = S.b, cuts = new Map(), buy = [], other = [], dach = TEMPLATES[st.t].kind === "dach";
  for (const q of M.beams) {
    const len = r1(q.len), key = `${q.dbl}|${len}`, art = `Aluprofil ${b}×${q.dbl ? 2 * b : b}${b >= 40 ? "L" : ""} ${S.type}`;
    const c = cuts.get(key) ?? { art, len, n: 0, names: [], dbl: q.dbl, ids: [] }; c.n++; c.ids.push(q.id); if (!c.names.includes(baseName(q))) c.names.push(baseName(q)); cuts.set(key, c);
  }
  const rows = [...cuts.values()].sort((x, y) => x.dbl - y.dbl || y.len - x.len).map((c, i) => ({ ...c, pos: i + 1, price: (c.dbl ? S.D : S.S).price === null ? null : c.n * c.len / 1000 * (c.dbl ? S.D : S.S).price, kg: c.n * c.len / 1000 * (c.dbl ? S.D : S.S).kg }));
  const item = (to, n, name, price, why = "") => { if (n > 0) to.push({ n, name, why, unit: price, price: price === null ? null : n * price }); };
  const nb = M.brackets.length, ng = M.hinges.filter((g) => g.kind !== "45").length, n45 = M.hinges.length - ng, free = capCount(M), posts = dach ? M.beams.filter((q) => q.post && q.p[2] < 1).length : 0, part = (k) => M.parts.filter((p) => p.kind === k), bands = part("band").length, mags = M.parts.filter((p) => p.kind === null).length;
  const panel = M.plates.filter((p) => !p.ghost && (p.screwed || p.id === "platte")).reduce((s, p) => { const [x, y] = plateSize(p); return s + 2 * (Math.ceil(x / 500) + Math.ceil(y / 500)); }, 0);
  const slot = 2 * nb + ng + n45 + 2 * bands + mags + panel, ends = ng + n45 + M.feet.length + posts;
  item(buy, nb, `Winkel ${b} ${S.type}`, S.bracket, "an jedem Stoß"); item(buy, ng, `Gelenk ${b} ${S.type}`, S.hinge, "für schräge Profile"); item(buy, n45, `Verbinder 45° für ${b}×${b}`, S.fix45, "für Eckstreben");
  item(buy, slot, `Nutenstein ${S.slotNut} ${S.type}`, S.nut, [`2 je Winkel`, ng + n45 ? "1 je Gelenk" : "", panel ? `${panel} für Platten` : ""].filter(Boolean).join(", "));
  item(buy, slot - panel, `Schraube ${S.screw[0]}, ISO 7380`, S.screw[1], "eine je Nutenstein"); item(buy, panel, `Schraube ${S.slotNut} für Platten, Länge nach Plattendicke`, null, "alle 500 mm am Rand"); item(buy, ng + n45, `Schraube ${S.end[0]}`, S.end[1], "ins Profilende am Gelenk");
  item(buy, ends, `Gewinde ${S.end[0].split(" ")[0]} im Profilende`, null, "beim Zuschnitt mitbestellen");
  if (M.feet.length) { const W = M.feet[0].wheel; item(buy, M.feet.length, W ? W.name : S.stell[0], W ? W.price : S.stell[1], W ? `trägt je ${W.max} kg` : ""); }
  item(buy, bands, S.door[0], S.door[1], "2 je Türflügel"); item(buy, mags, S.magnet[0], S.magnet[1], "hält die Tür zu");
  if (dach && st.bolt) { const n = M.joints.filter((j) => j.end && M.beams.find((q) => q.id === j.beam)?.post).reduce((s, j) => s + (M.beams.find((q) => q.id === j.beam).dbl ? 2 : 1), 0); item(buy, n, `Schraube ${S.end[0].split(" ")[0]} × ${2 * b + 30} mit Scheibe`, null, "durch den Träger in die Stütze"); }
  const bigP = M.beams.some((q) => q.post && q.dbl); item(buy, posts, `Transport- und Fußplatte ${b}×${bigP ? 2 * b : b}`, bigP ? S.plate2 : null, "unter jede Stütze");
  item(buy, free.S, `Abdeckkappe ${b}×${b}`, S.capS, "offene Enden"); item(buy, free.D, `Abdeckkappe ${b}×${2 * b}`, S.capD, "offene Enden");
  const g = new Map(); for (const p of M.plates) { if (p.ghost) continue; const s = plateSize(p), n = `${MATS[p.mat].name}, ${Math.round(s[0])} × ${Math.round(s[1])} mm`, c = g.get(n) ?? { n: 0, price: MATS[p.mat].price === null ? null : MATS[p.mat].price * s[0] * s[1] / 1e6, why: p.name }; c.n++; g.set(n, c); }
  for (const [n, c] of g) item(other, c.n, n, c.price, c.why);
  const roof = M.plates.find((p) => p.roof); if (roof) item(other, roof.on.length * (Math.ceil(roof.dims[1] / 350) + 1), "Dachschraube mit Dichtscheibe", null, "alle 350 mm je Sparren");
  item(other, part("tgriff").length, "Türgriff", null); for (const p of part("rinne")) item(other, p.count, "Regenrinne, 2-m-Stück mit Haltern", null);
  item(other, anchors, st.wall === "beton" ? "Rahmendübel 10 mm, 70 mm tief, mit Schraube und Scheibe" : "Ankerstange M10 mit Injektionsmörtel, Mutter und Scheibe", null, "für die Wand, Anzahl aus der Berechnung"); item(other, posts * 2, "Bodenanker M10", null, "2 je Stütze ins Fundament"); if (st.wallfix && !dach) item(other, 2, "Wandwinkel mit Dübel und Schraube", null, "oben an den hinteren Pfosten");
  const all = [...rows, ...buy], sum = all.reduce((s, x) => s + (x.price ?? 0), 0), kg = rows.reduce((s, x) => s + x.kg, 0), kgAll = kg + nb * 0.05 * (b / 40) ** 2 + slot * 0.012, longest = Math.max(0, ...rows.map((c) => c.len)), offen = rows.some((x) => x.price === null), ship = offen ? { rows: [["Versand", null]], total: null } : shipping(sum, longest, kgAll);
  const extra = other.reduce((s, x) => s + (x.price ?? 0), 0), net = sum + (ship.total ?? 0) + extra;
  return { cuts: rows, buy, other, sum: offen ? null : sum, extra, ship, net: offen ? null : net, gross: offen ? null : net * (1 + VAT), open: [...rows, ...buy, ...other].filter((x) => x.price === null).length, kg, meters: rows.reduce((s, x) => s + x.n * x.len / 1000, 0), parts: M.beams.length, screws: slot + ng + n45, plateKg: M.plates.reduce((s, p) => s + weight(p), 0) };
}
/** Gewicht einer Platte in kg */
export const weight = (p) => { if (p.ghost) return 0; const [x, y] = plateSize(p); return x * y / 1e6 * MATS[p.mat].kg; };
/** Versand Deutschland nach der Liefer- und Versandkostenseite von Motedis (Stand 22.12.2026), Beträge als netto gerechnet */
export function shipping(sum, longest, kg) {
  const rows = [], n = Math.max(1, Math.ceil(kg / 20));
  if (longest > MAX_CUT) return { rows: [["Profile über 1980 mm: Versand nur auf Anfrage", null]], total: null };
  if (sum > 1110) return { rows: [["Ab 1.111 € liefert Motedis ab Werk: Versand auf Anfrage", null]], total: null };
  rows.push(["Grundversand", sum <= 109.99 ? 5.83 : sum <= 221.09 ? 16.33 : 23.33]);
  rows.push([n > 1 ? `Verpackung, ${n} Pakete zu je 20 kg` : "Verpackung", 3.89 * n]);
  if (longest > 1150) rows.push([`Länge über ${longest > 1700 ? "1700" : "1150"} mm${n > 1 ? `, ${n} Pakete` : ""}`, (longest > 1700 ? 8.88 : 4.44) * n]);
  return { rows, total: rows.reduce((s, r) => s + r[1], 0) };
}
/** offene Stirnseiten: überall dort, wo kein anderes Profil, kein Fuß und kein Gelenk ansitzt */
export function capCount(M) {
  const b = SYSTEMS[M.st.sys].b, n = { S: 0, D: 0 };
  for (const q of M.beams) { if (q.tilt) continue; for (const end of [0, 1]) {
    const e = add(add(q.p, q.d, end * q.len), q.d, end ? 0.5 : -0.5);
    if (q.d[2] > 0.9 && !end && e[2] < 110 && !q.door) continue; // Fuß, Rolle oder Boden
    if (!M.beams.some((o) => o !== q && !o.tilt && [0, 1, 2].every((i) => { const [a, c] = span(o, i, b); return e[i] > a - 0.1 && e[i] < c + 0.1; }))) n[q.dbl ? "D" : "S"]++;
  } }
  return n;
}

/* ---------- STEP (AP214, echte Körper, je Teil ein Volumen) ---------- */
export function step(list, name = "Aluprofil-Gestell") {
  const L = []; let n = 0;
  const w = (s) => { L.push(`#${++n}=${s};`); return `#${n}`; };
  const f = (x) => { const r = (Math.abs(x) < 1e-9 ? 0 : x).toFixed(6).replace(/0+$/, ""); return r; };
  const str = (s) => `'${[...s].map((c) => c === "'" ? "''" : c.charCodeAt(0) > 126 ? `\\X2\\${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}\\X0\\` : c).join("")}'`;
  const pt = (p) => w(`CARTESIAN_POINT('',(${p.map(f).join(",")}))`), dr = (d) => w(`DIRECTION('',(${d.map(f).join(",")}))`);
  const ax = (p, z, x) => w(`AXIS2_PLACEMENT_3D('',${pt(p)},${dr(z)},${dr(x)})`);
  const vtx = (p) => w(`VERTEX_POINT('',${pt(p)})`);
  const line = (a, va, b, vb) => { const d = add(b, a, -1), l = Math.hypot(...d); return w(`EDGE_CURVE('',${va},${vb},${w(`LINE('',${pt(a)},${w(`VECTOR('',${dr(d.map((x) => x / l))},1.)`)})`)},.T.)`); };
  const oe = (e, s) => w(`ORIENTED_EDGE('',*,*,${e},.${s ? "T" : "F"}.)`), loop = (es) => w(`EDGE_LOOP('',(${es.join(",")}))`);
  const face = (loops, surf, same = true) => w(`ADVANCED_FACE('',(${loops.map((l, i) => w(`${i ? "FACE_BOUND" : "FACE_OUTER_BOUND"}('',${l},.T.)`)).join(",")}),${surf},.${same ? "T" : "F"}.)`);
  const app = w("APPLICATION_CONTEXT('automotive design')");
  w(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${app})`);
  const lu = w("(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))"), au = w("(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))"), su = w("(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())");
  const un = w(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-04),${lu},'distance_accuracy_value','')`);
  const ctx = w(`(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${un}))GLOBAL_UNIT_ASSIGNED_CONTEXT((${lu},${au},${su}))REPRESENTATION_CONTEXT('',''))`);
  const breps = list.map((s) => {
    const N = s.outline.length, at = ([x, y], z) => add(add(add(s.o, s.u, x), s.v, y), s.d, z), neg = s.d.map((x) => -x);
    const B = s.outline.map((p) => at(p, 0)), T = s.outline.map((p) => at(p, s.len)), vb = B.map(vtx), vt = T.map(vtx), j = (i) => (i + 1) % N;
    const eb = B.map((p, i) => line(p, vb[i], B[j(i)], vb[j(i)])), et = T.map((p, i) => line(p, vt[i], T[j(i)], vt[j(i)])), ev = B.map((p, i) => line(p, vb[i], T[i], vt[i]));
    const faces = B.map((p, i) => { const q = B[j(i)], d = add(q, p, -1), l = Math.hypot(...d), e = d.map((x) => x / l); return face([loop([oe(eb[i], 1), oe(ev[j(i)], 1), oe(et[i], 0), oe(ev[i], 0)])], w(`PLANE('',${ax(p, cross(e, s.d), e)})`)); });
    const top = [loop(et.map((e) => oe(e, 1)))], bot = [loop([...eb].reverse().map((e) => oe(e, 0)))];
    for (const [x, y, r] of s.circles) {
      const p0 = at([x + r, y], 0), p1 = at([x + r, y], s.len), v0 = vtx(p0), v1 = vtx(p1), c0 = at([x, y], 0), c1 = at([x, y], s.len);
      const k0 = w(`EDGE_CURVE('',${v0},${v0},${w(`CIRCLE('',${ax(c0, s.d, s.u)},${f(r)})`)},.T.)`), k1 = w(`EDGE_CURVE('',${v1},${v1},${w(`CIRCLE('',${ax(c1, s.d, s.u)},${f(r)})`)},.T.)`), se = line(p0, v0, p1, v1);
      top.push(loop([oe(k1, 0)])); bot.push(loop([oe(k0, 1)]));
      faces.push(face([loop([oe(k1, 1), oe(se, 0), oe(k0, 0), oe(se, 1)])], w(`CYLINDRICAL_SURFACE('',${ax(c0, s.d, s.u)},${f(r)})`), false));
    }
    faces.push(face(top, w(`PLANE('',${ax(T[0], s.d, s.u)})`)), face(bot, w(`PLANE('',${ax(B[0], neg, s.u)})`)));
    return w(`MANIFOLD_SOLID_BREP(${str(s.name)},${w(`CLOSED_SHELL('',(${faces.join(",")}))`)})`);
  });
  const rep = w(`ADVANCED_BREP_SHAPE_REPRESENTATION('',(${[ax([0, 0, 0], Z, X), ...breps].join(",")}),${ctx})`);
  const prod = w(`PRODUCT(${str(name)},${str(name)},'',(${w(`PRODUCT_CONTEXT('',${app},'mechanical')`)}))`);
  const def = w(`PRODUCT_DEFINITION('design','',${w(`PRODUCT_DEFINITION_FORMATION('','',${prod})`)},${w(`PRODUCT_DEFINITION_CONTEXT('part definition',${app},'design')`)})`);
  w(`SHAPE_DEFINITION_REPRESENTATION(${w(`PRODUCT_DEFINITION_SHAPE('','',${def})`)},${rep})`);
  return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('Aluprofil-Konfigurator'),'2;1');\nFILE_NAME(${str(name + ".step")},'${new Date().toISOString().slice(0, 19)}',(''),(''),'','bkbCAD X','');\nFILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));\nENDSEC;\nDATA;\n${L.join("\n")}\nENDSEC;\nEND-ISO-10303-21;\n`;
}
