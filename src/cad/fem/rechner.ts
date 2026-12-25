/**
 * Ablauf einer FEM-Rechnung: Netz bauen, Lager und Lasten aufbringen, rechnen, bei Bedarf Netz verfeinern.
 * Läuft im Hintergrund-Thread (femWorker.ts) und in den Tests. Die Zahlenarbeit macht der Rechenkern in WebAssembly
 * (fem/kern), das räumliche Netz füllt Netgen (eigene Datei netz.wasm).
 */
import type { Frei, KernAuftrag, KernErgebnis, KernKoerper, V3 } from "./typen";

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface Module { loeser: any; netz: any }
export class FemFehler extends Error { constructor(public code: string, text?: string, public frei?: Frei[]) { super(text ?? code); } }

class Speicher {
  private frei: number[] = [];
  constructor(private m: any, private alloc: string, private free: string) {}
  f64(a: ArrayLike<number>): number { const p = this.m[this.alloc](Math.max(8, a.length * 8)); this.m.HEAPF64.set(a, p / 8); this.frei.push(p); return p; }
  i32(a: ArrayLike<number>): number { const p = this.m[this.alloc](Math.max(8, a.length * 4)); this.m.HEAP32.set(a, p / 4); this.frei.push(p); return p; }
  leer(): void { for (const p of this.frei) this.m[this.free](p); this.frei = []; }
}

type Melden = (anteil: number, was: string) => void;

export class Rechner {
  private L: any; private N: any;
  constructor(m: Module, private melden: Melden = () => {}, private zwischen?: (e: KernErgebnis) => void) { this.L = m.loeser; this.N = m.netz; }
  private soll = 25000; private von = 0; private bis = 1;
  private phase(a: number, b: number): void { this.von = a; this.bis = b; this.L.fortschritt = (f: number, w: string) => this.melden(this.von + (this.bis - this.von) * f, w); }
  private d(p: number, n: number): Float64Array { return this.L.HEAPF64.subarray(p / 8, p / 8 + n); }
  private i(p: number, n: number): Int32Array { return this.L.HEAP32.subarray(p / 4, p / 4 + n); }
  private feld(was: number, n: number, i = 0): Float32Array { return Float32Array.from(this.d(this.L._fem_feld(was, i), n)); }

  /** Größe aus der gewünschten Knotenzahl (Anteil Oberfläche + Volumen) */
  static groesse(k: { volumen: number; flaeche: number }[], ziel: number): number {
    const V = k.reduce((s, x) => s + x.volumen, 0), A = k.reduce((s, x) => s + x.flaeche, 0);
    let lo = 1e-4, hi = 1e5;
    for (let i = 0; i < 80; i++) { const h = Math.sqrt(lo * hi); if ((4.6 * A) / h ** 2 + (4 * V) / h ** 3 > ziel) lo = h; else hi = h; }
    return hi;
  }

  /** alle Körper vernetzen; groessen = Vorgaben aus der vorigen Rechnung (x, y, z, h) */
  private vernetzen(a: KernAuftrag, h: number, o: { kreis: number; lagen: number; wachs: number }, groessen: Float64Array | null): void {
    const { L, N } = this;
    L._fem_neu();
    const nk = a.koerper.length, A = a.koerper.reduce((x, k) => x + k.flaeche, 0);
    a.koerper.forEach((k, ki) => {
      let hk = h, fertig = false;
      for (let versuch = 0; versuch < 4 && !fertig; versuch++) {
        this.melden(this.von + (this.bis - this.von) * ((ki + 0.1) / nk), "Oberfläche vernetzen");
        const s = new Speicher(L, "_fem_alloc", "_fem_free");
        const fl = a.netz.flaechen ?? [];
        const r = L._fem_flaeche(k.pos.length / 3, s.f64(k.pos), s.f64(k.nrm), k.tri.length / 3, s.i32(k.tri), s.i32(k.tag), hk, hk / 40, o.kreis, o.lagen, o.wachs, 160000, Math.round((this.soll * 0.3 * k.flaeche) / A), a.netz.facetten ? 1 : 0, fl.length, s.i32(fl.map((x) => x[0])), s.f64(fl.map((x) => x[1])), groessen ? groessen.length / 4 : 0, s.f64(groessen ?? []));
        s.leer();
        if (r === 1) throw new FemFehler("offen");
        if (r === 2) { hk *= 1.6; o = { ...o, kreis: Math.max(8, o.kreis * 0.75), lagen: o.lagen * 0.6 }; continue; }
        if (r) throw new FemFehler("flaeche");
        const nc = L._fem_flaeche_np(), nt = L._fem_flaeche_nt();
        const pd = Float64Array.from(this.d(L._fem_outd(), nc * 4)), ti = Int32Array.from(this.i(L._fem_outi(), nt * 3));
        this.melden(this.von + (this.bis - this.von) * ((ki + 0.35) / nk), "Teil mit Elementen füllen");
        const q = new Speicher(N, "_netz_alloc", "_netz_free");
        const g = groessen ?? new Float64Array();
        const e = N._netz_fuellen(nc, q.f64(pd.subarray(0, nc * 3)), nt, q.i32(ti), q.f64(pd.subarray(nc * 3)), g.length / 4, q.f64(g), hk, o.wachs, versuch > 1 ? 1 : 2);
        q.leer();
        if (e) { hk *= 0.72; o = { ...o, kreis: o.kreis * 1.25 }; continue; }
        const np = N._netz_np(), ne = N._netz_nt();
        const s2 = new Speicher(L, "_fem_alloc", "_fem_free");
        L._fem_koerper(np, s2.f64(N.HEAPF64.subarray(N._netz_p() / 8, N._netz_p() / 8 + np * 3)), ne, s2.i32(N.HEAP32.subarray(N._netz_t() / 4, N._netz_t() / 4 + ne * 4)));
        s2.leer(); fertig = true;
      }
      if (!fertig) throw new FemFehler("netz");
    });
    const f = L._fem_fertig();
    if (f) throw new FemFehler("netz");
    a.werkstoffe.forEach((w, i) => L._fem_werkstoff(i, w.E, w.nu, w.rho, w.alpha, w.k, w.cp, w.re, w.H));
    if (a.koerper.length > 1 && a.kontakt) L._fem_kontakt(a.kontakt.typ, a.kontakt.tol, -1, -1);
  }

  private randbedingungen(a: KernAuftrag, waerme: boolean): void {
    const { L } = this;
    L._fem_reset();
    const s = new Speicher(L, "_fem_alloc", "_fem_free");
    const groesse = Math.cbrt(a.koerper.reduce((x, k) => x + k.volumen, 0));
    if (!waerme) for (const l of a.lager) {
      const t = s.i32(l.flaechen), n = l.flaechen.length;
      const kn: { p: number; n: number }[] = l.kanten.map((k) => { const m = L._fem_kante(k.length / 3, s.f64(k), groesse * 1e-3); return { p: s.i32(this.i(L._fem_outi(), m).slice()), n: m }; });
      const achsen: V3[] = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
      if (l.art === "fest" || l.art === "weg") achsen.forEach((e, i) => {
        const v = l.art === "fest" ? 0 : l.weg?.[i];
        if (v === null || v === undefined) return;
        if (n) L._fem_lager_richtung(l.id, n, t, ...e, v);
        for (const k of kn) L._fem_lager_knoten(l.id, k.n, k.p, ...e, v);
      });
      else if (l.art === "gleit") L._fem_lager_normal(l.id, n, t, 0);
      else if (l.art === "zylinder" && l.achse) L._fem_lager_zylinder(l.id, n, t, ...l.achse.p, ...l.achse.d, l.radial ? 1 : 0, l.dreh ? 1 : 0, l.axial ? 1 : 0);
      else if (l.art === "feder") L._fem_bettung(l.id, n, t, l.kn ?? 0, l.kt ?? 0);
      else if (l.art === "auflage") L._fem_auflage(l.id, n, t);
    }
    for (const l of a.lasten) {
      const fl = "flaechen" in l ? l.flaechen : [], t = s.i32(fl), n = fl.length;
      if (waerme) {
        if (l.art === "tfest") L._fem_waerme_fest(n, t, l.T);
        else if (l.art === "strom") { const A = L._fem_flaechenmass(n, t); if (A > 0) L._fem_waerme_strom(n, t, l.P / A); }
        else if (l.art === "film") L._fem_waerme_film(n, t, l.h, l.Ta, l.eps);
        else if (l.art === "quelle") { const V = a.koerper.reduce((x, k) => x + k.volumen, 0); L._fem_waerme_quelle(-1, l.P / V); }
        continue;
      }
      if (l.art === "kraft") {
        const A = n ? L._fem_flaechenmass(n, t) : 0;
        if (n && A > 0) L._fem_last_kraft(n, t, s.f64(l.F), s.f64([0, 0, 0]), l.punkt ? 1 : 0, s.f64(l.punkt ?? [0, 0, 0]));
        else if (l.kanten.length) {
          const alle = l.kanten.map((k) => { const m = L._fem_kante(k.length / 3, s.f64(k), groesse * 1e-3); return { id: this.i(L._fem_outi(), m).slice(), w: this.d(L._fem_outd(), m).slice() }; });
          const W = alle.reduce((x, k) => x + k.w.reduce((p, q) => p + q, 0), 0);
          for (const k of alle) { const f = new Float64Array(k.id.length * 3); k.w.forEach((w, i) => { for (let c = 0; c < 3; c++) f[3 * i + c] = (l.F[c] * w) / W; }); L._fem_last_knoten(k.id.length, s.i32(k.id), s.f64(f)); }
        }
      } else if (l.art === "normalkraft") { const A = L._fem_flaechenmass(n, t); if (A > 0) L._fem_last_druck(n, t, l.N / A); }
      else if (l.art === "moment") L._fem_last_kraft(n, t, s.f64([0, 0, 0]), s.f64(l.M), 0, s.f64([0, 0, 0]));
      else if (l.art === "druck") L._fem_last_druck(n, t, l.p);
      else if (l.art === "lagerkraft") L._fem_last_lager(n, t, s.f64(l.F));
      else if (l.art === "wasser") L._fem_last_wasser(n, t, l.rg, s.f64(l.unten), l.spiegel);
      else if (l.art === "masse") L._fem_last_masse(s.f64(l.a), s.f64(l.p), s.f64(l.d), l.omega);
      else if (l.art === "temperatur") L._fem_temperatur(1, l.T, l.ref);
    }
    s.leer();
  }

  private frei(): Frei[] {
    const n = this.L._fem_frei();
    if (!n) return [];
    const p = this.d(this.L._fem_feld(10, 0), n * 10).slice();
    return Array.from({ length: n }, (_, i) => { const q = p.subarray(i * 10, i * 10 + 10); return { schub: [q[0], q[1], q[2]], drehung: [q[3], q[4], q[5]], koerper: q[6], mitte: [q[7], q[8], q[9]] } as Frei; });
  }

  private pruefe(code: number): void {
    if (code) throw new FemFehler(this.L.UTF8ToString(this.L._fem_meldung()) || "rechnung");
  }

  private groessteWerte(): { smax: number; umax: number; ort: V3 } {
    const n = this.L._fem_anzahl(0), S = this.d(this.L._fem_feld(2, 0), n * 6), U = this.d(this.L._fem_feld(1, 0), n * 3), X = this.d(this.L._fem_feld(0, 0), n * 3);
    let smax = 0, umax = 0, o = 0;
    for (let i = 0; i < n; i++) { const s = mises(S, i * 6); if (s > smax) { smax = s; o = i; } umax = Math.max(umax, Math.hypot(U[3 * i], U[3 * i + 1], U[3 * i + 2])); }
    return { smax, umax, ort: [X[3 * o], X[3 * o + 1], X[3 * o + 2]] };
  }

  rechne(a: KernAuftrag): KernErgebnis {
    const { L } = this; const st = a.studie; const t0 = performance.now(); let tNetz = 0;
    const adaptiv = a.netz.auto && (st.art === "festigkeit" || st.art === "waerme");
    let ziel = a.netz.ziel;
    let h = a.netz.h ?? Rechner.groesse(a.koerper, adaptiv ? ziel * 0.35 : ziel);
    const grob = ziel < 20000;
    let opt = { kreis: grob ? 14 : adaptiv ? 16 : 20, lagen: grob ? 0.5 : 0.7, wachs: grob ? 0.45 : 0.35 };
    const netz = (von: number, bis: number, g: Float64Array | null) => { const t = performance.now(); this.phase(von, bis); this.vernetzen(a, h, opt, g); tNetz += performance.now() - t; };
    let dg = adaptiv ? 3 : 1;
    this.soll = adaptiv ? ziel * 0.4 : ziel;
    netz(0, adaptiv ? 0.12 : 0.35, null);
    // viele kleine Einzelheiten: gröber versuchen, damit es in vernünftiger Zeit rechnet
    for (let i = 0; i < 1 && !a.netz.h && L._fem_anzahl(0) > ziel * 2.4; i++) { h *= Math.min(1.8, Math.pow(L._fem_anzahl(0) / (ziel * (adaptiv ? 0.45 : 1)), 0.45)); opt = { ...opt, kreis: Math.max(10, opt.kreis * 0.8), lagen: opt.lagen * 0.75 }; netz(0, adaptiv ? 0.12 : 0.35, null); }
    // dünne Bleche und viele kleine Rundungen brauchen von Haus aus mehr Knoten: dann nur einmal nachverfeinern
    if (adaptiv && L._fem_anzahl(0) > ziel * 0.7) { dg = 2; ziel = Math.max(ziel, L._fem_anzahl(0) * 1.3); }
    const stufen: { knoten: number; smax: number; umax: number; fehler: number }[] = []; let ort: V3 | undefined;
    const linear = () => { this.pruefe(st.art === "waerme" ? L._fem_waerme(0, 1, 20) : L._fem_statik()); };
    // Lagerung prüfen, bevor lange gerechnet wird
    if (st.art !== "waerme") {
      this.randbedingungen(a, false);
      const f = this.frei();
      if (f.length && st.art !== "schwingung") throw new FemFehler("beweglich", undefined, f);
    }
    if (adaptiv) {
      for (let k = 0; k < dg; k++) {
        const p0 = [0.12, 0.3, 0.55][k], p1 = [0.2, 0.42, 0.8][k];
        this.randbedingungen(a, st.art === "waerme"); this.phase(p0, p1); linear();
        const w = st.art === "waerme" ? this.waermeWerte() : this.groessteWerte(); ort = w.ort;
        const fehler = L._fem_wert(0); stufen.push({ knoten: L._fem_anzahl(0), smax: w.smax, umax: w.umax, fehler });
        if (k === dg - 1) break;
        const alt = stufen[k - 1]; if (fehler < 0.01 && alt && Math.abs(alt.smax - w.smax) < 0.01 * w.smax) break;
        const max = ziel * (k || dg === 2 ? 1 : 0.62);
        if (st.art === "waerme" && fehler < 0.02) break;
        // erstes Ergebnis schon zeigen, während das Netz feiner wird
        if (!k && this.zwischen) { const n = L._fem_anzahl(0); this.zwischen(this.sammeln({ ...a, studie: { ...st, spannung: false } }, false, stufen, ort, tNetz, t0, st.art === "waerme" ? { T: this.feld(4, n), q: this.feld(5, n * 3) } : {})); }
        const n = L._fem_verfeinern(k ? 0.012 : 0.03, h / 40, h, max); if (!n) break;
        this.soll = max;
        const g = Float64Array.from(this.d(L._fem_outd(), n * 4));
        netz([0.2, 0.42][k], [0.3, 0.55][k], g);
      }
    }
    // eigentliche Rechnung
    this.phase(adaptiv ? 0.8 : 0.35, 1);
    let code = 0; const nl = st.art === "festigkeit" && (st.gross || st.plastisch || a.lager.some((l) => l.art === "auflage") || (a.koerper.length > 1 && a.kontakt?.typ === 2));
    let waermeErg: Partial<KernErgebnis> = {};
    if (st.art === "festigkeit") {
      if (nl) { this.randbedingungen(a, false); code = L._fem_nichtlinear(st.gross ? 1 : 0, st.plastisch ? 1 : 0, st.gross || st.plastisch ? st.stufen ?? 6 : 1, st.entlasten && st.plastisch ? 1 : 0); }
      else if (!adaptiv) linear();
    } else if (st.art === "schwingung") {
      if (st.vorspannung && !this.frei().length) { this.pruefe(L._fem_statik()); }
      code = L._fem_moden(st.anzahl ?? 6, st.vorspannung ? 1 : 0);
    } else if (st.art === "knicken") code = L._fem_knicken(st.anzahl ?? 3);
    else if (st.art === "leichtbau") { const s = new Speicher(L, "_fem_alloc", "_fem_free"); /* Flächen mit Lagern und Lasten bleiben immer stehen */ const k = [...new Set([...a.lager.flatMap((l) => l.flaechen), ...a.lasten.flatMap((l) => ("flaechen" in l ? l.flaechen : [])), ...(st.halten ?? [])])]; code = L._fem_leichtbau(st.rest ?? 0.4, st.runden ?? 45, k.length, s.i32(k)); s.leer(); }
    else {
      this.randbedingungen(a, true);
      code = L._fem_waerme(st.zeit ?? 0, st.schritte ?? 40, st.start ?? 20); this.pruefe(code);
      const n = L._fem_anzahl(0); waermeErg = { T: this.feld(4, n), q: this.feld(5, n * 3) };
      if (st.zeit) { const m = L._fem_anzahl(4), v = Array.from(this.d(L._fem_feld(8, 0), m)); waermeErg.verlauf = v; waermeErg.bilder = Array.from({ length: L._fem_anzahl(5) }, (_, i) => ({ t: v[3 * i], T: this.feld(9, n, i) })); }
      if (st.spannung) { this.randbedingungen(a, false); const f = this.frei(); if (f.length) throw new FemFehler("beweglich", undefined, f); L._fem_temperatur(2, 0, st.bezug ?? 20); code = L._fem_statik(); }
    }
    const meldung = L.UTF8ToString(L._fem_meldung());
    if (code && !(code === 4 && L._fem_wert(2) > 0.01) && code !== 5) this.pruefe(code);
    return this.sammeln(a, nl, stufen, ort, tNetz, t0, waermeErg, code, meldung);
  }

  /** Ergebnis aus dem Speicher des Rechenkerns holen */
  private sammeln(a: KernAuftrag, nl: boolean, stufen: NonNullable<KernErgebnis["genau"]>["stufen"], ort: V3 | undefined, tNetz: number, t0: number, extra: Partial<KernErgebnis> = {}, code = 0, meldung = ""): KernErgebnis {
    const { L } = this, st = a.studie;
    // Ergebnis einsammeln
    const n = L._fem_anzahl(0), ne = L._fem_anzahl(1), nt = L._fem_anzahl(2);
    const tg = this.i(L._fem_netz(2), nt * 2).slice();
    const r: KernErgebnis = {
      ok: true, meldung: code || meldung === "keinknick" ? meldung : undefined, X: this.feld(0, n * 3), tets: this.i(L._fem_netz(0), ne * 10).slice(), tetKoerper: this.i(L._fem_netz(3), ne).slice(),
      tri: this.i(L._fem_netz(1), nt * 6).slice(), triTag: Int32Array.from({ length: nt }, (_, i) => tg[2 * i]), knoten: n, elemente: ne, schritte: L._fem_anzahl(6), ms: { netz: 0, rechnen: 0 }, ...extra,
    };
    if (st.art !== "waerme" || st.spannung) {
      if (st.art !== "schwingung") { r.U = this.feld(1, n * 3); r.S = this.feld(2, n * 6); }
      if (st.art === "festigkeit" || st.art === "waerme") {
        const m = L._fem_anzahl(8), v = this.d(L._fem_feld(17, 0), m * 7).slice();
        r.auflager = Array.from({ length: m }, (_, i) => ({ id: v[7 * i], F: [v[7 * i + 1], v[7 * i + 2], v[7 * i + 3]], M: [v[7 * i + 4], v[7 * i + 5], v[7 * i + 6]] }));
        const F = this.d(L._fem_feld(16, 0), n * 3), s: V3 = [0, 0, 0]; for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) s[c] += F[3 * i + c]; r.lastsumme = s;
      }
    }
    if (nl) {
      if (st.plastisch && L._fem_anzahl(11)) r.ep = this.feld(3, n);
      if (st.gross || st.plastisch) r.verlauf = Array.from(this.d(L._fem_feld(8, 0), L._fem_anzahl(4)));
      r.erreicht = L._fem_wert(2);
      if (L._fem_anzahl(9)) { r.Urest = this.feld(11, n * 3); r.Srest = this.feld(13, n * 6); }
      const k = L._fem_anzahl(10); if (k) r.kontakt = this.feld(18, k * 4);
    }
    if (st.art === "schwingung" || st.art === "knicken") {
      const m = L._fem_anzahl(3), l = this.d(L._fem_feld(7, 0), m).slice(), p = st.art === "schwingung" ? this.d(L._fem_feld(10, 0), m * 3).slice() : null, mg = L._fem_wert(3);
      r.formen = Array.from({ length: m }, (_, i) => ({ wert: st.art === "schwingung" ? Math.sqrt(Math.max(0, l[i])) / (2 * Math.PI) : l[i], U: this.feld(6, n * 3, i), S: Float32Array.from(this.d(L._fem_form_spannung(i), n * 6)), anteil: p ? ([0, 1, 2].map((c) => (p[3 * i + c] ** 2) / mg) as V3) : undefined }));
      if (st.art === "schwingung") r.masse = mg;
    }
    if (st.art === "leichtbau") { r.dichte = this.feld(12, n); r.verlauf = Array.from(this.d(L._fem_feld(8, 0), L._fem_anzahl(4))); }
    if (stufen.length) { r.genau = { fehler: stufen[stufen.length - 1].fehler, stufen: [...stufen], ort }; }
    else if (st.art === "festigkeit" || st.art === "waerme") { const w = st.art === "waerme" ? this.waermeWerte() : this.groessteWerte(); r.genau = { fehler: L._fem_wert(0), stufen: [{ knoten: n, smax: w.smax, umax: w.umax, fehler: L._fem_wert(0) }], ort: w.ort }; }
    r.ms = { netz: tNetz, rechnen: performance.now() - t0 - tNetz };
    return r;
  }
  private waermeWerte(): { smax: number; umax: number; ort: V3 } {
    const n = this.L._fem_anzahl(0), T = this.d(this.L._fem_feld(4, 0), n), X = this.d(this.L._fem_feld(0, 0), n * 3); let m = -Infinity, lo = Infinity, o = 0;
    for (let i = 0; i < n; i++) { if (T[i] > m) { m = T[i]; o = i; } lo = Math.min(lo, T[i]); }
    return { smax: m, umax: lo, ort: [X[3 * o], X[3 * o + 1], X[3 * o + 2]] };
  }
}

export function mises(S: ArrayLike<number>, i: number): number {
  const a = S[i], b = S[i + 1], c = S[i + 2], d = S[i + 3], e = S[i + 4], f = S[i + 5];
  return Math.sqrt(Math.max(0, 0.5 * ((a - b) ** 2 + (b - c) ** 2 + (c - a) ** 2) + 3 * (d * d + e * e + f * f)));
}
/** Hauptspannungen, größte zuerst (für symmetrische 3×3-Matrix: xx, yy, zz, xy, yz, xz) */
export function hauptspannungen(S: ArrayLike<number>, i: number): V3 {
  const a = S[i], b = S[i + 1], c = S[i + 2], d = S[i + 3], e = S[i + 4], f = S[i + 5];
  const m = (a + b + c) / 3, A = a - m, B = b - m, C = c - m, p2 = (A * A + B * B + C * C + 2 * (d * d + e * e + f * f)) / 6;
  if (p2 < 1e-30) return [m, m, m];
  const p = Math.sqrt(p2), det = (A * (B * C - e * e) - d * (d * C - e * f) + f * (d * e - B * f)) / (2 * p2 * p), w = Math.acos(Math.max(-1, Math.min(1, det))) / 3;
  const s1 = m + 2 * p * Math.cos(w), s3 = m + 2 * p * Math.cos(w + (2 * Math.PI) / 3);
  return [s1, 3 * m - s1 - s3, s3];
}
export type { KernAuftrag, KernErgebnis, KernKoerper };
