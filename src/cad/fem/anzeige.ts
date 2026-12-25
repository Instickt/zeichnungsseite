/**
 * Darstellung der FEM-Analyse in der 3D-Ansicht: Ergebnis in Farbe (verformt, bewegt, aufgeschnitten, mit Messpunkten),
 * Zeichen für Lager und Lasten, die Bewegung eines nicht gehaltenen Teils und das Leichtbau-Ergebnis als Körper.
 */
import * as THREE from "three";
import type { Viewer3D } from "../viewer";
import type { GeoAntwort } from "./geo";
import type { SkalaArt } from "./auswertung";
import type { Frei, KernErgebnis, V3 } from "./typen";

/* ---------------- Farben ---------------- */
const FOLGE = ["#2f3fb0", "#2f73e0", "#27a5dd", "#1fc7b0", "#4fd36b", "#a6dc3c", "#efd42f", "#f9a02b", "#ee5a25", "#c41d1d"];
const ZWEI = ["#1f4fae", "#4580d3", "#84aee6", "#c3d6ef", "#eceff2", "#eceff2", "#f3cfc2", "#e9977d", "#d5583f", "#a81e22"];
const WARM = ["#1b1440", "#43186e", "#6f1f7c", "#9c2a6f", "#c43c57", "#e35a3b", "#f28125", "#f9ab28", "#f9d64f", "#fbf6b8"];
/** Sicherheit: feste Stufen, unter 1 immer rot */
export const SICHER_STUFEN = [0, 1, 1.5, 2, 3, 5, 10];
const SICHER = ["#c41d1d", "#f0792a", "#efd42f", "#9bd84a", "#35b56c", "#2f73e0"];
export const farben = (s: SkalaArt): string[] => (s === "zweiseitig" ? ZWEI : s === "warm" ? WARM : s === "sicherheit" ? SICHER : FOLGE);
export interface Skala { art: SkalaArt; min: number; max: number }
/** Wert → 0…1 auf dem Farbbalken */
export function lage(s: Skala, v: number): number {
  if (s.art === "sicherheit") { for (let i = 0; i < 6; i++) if (v < SICHER_STUFEN[i + 1]) return (i + (v - SICHER_STUFEN[i]) / (SICHER_STUFEN[i + 1] - SICHER_STUFEN[i])) / 6; return 1; }
  return s.max > s.min ? (v - s.min) / (s.max - s.min) : 0.5;
}
function farbband(art: SkalaArt): THREE.DataTexture {
  const f = farben(art), d = new Uint8Array(f.length * 4);
  f.forEach((c, i) => { const n = parseInt(c.slice(1), 16); d.set([n >> 16, (n >> 8) & 255, n & 255, 255], 4 * i); });
  const t = new THREE.DataTexture(d, f.length, 1);
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.NearestFilter; t.needsUpdate = true;
  return t;
}

/* ---------------- Netz für die Anzeige ---------------- */
// 6-Knoten-Dreieck: Ecken 0,1,2, Seitenmitten 3 (0-1), 4 (1-2), 5 (2-0)
const VIER = [0, 3, 5, 3, 1, 4, 5, 4, 2, 3, 4, 5];
// 10-Knoten-Tetraeder in acht kleine: Seitenmitten 4 (01), 5 (12), 6 (02), 7 (03), 8 (13), 9 (23)
export const ACHT = [0, 4, 6, 7, 4, 1, 5, 8, 6, 5, 2, 9, 7, 8, 9, 3, 4, 6, 7, 8, 4, 5, 6, 8, 6, 7, 8, 9, 5, 6, 8, 9];

interface Flaechennetz { geo: THREE.BufferGeometry; knoten: Int32Array; idx: Uint32Array; kanten: Uint32Array; netz: Uint32Array }
export interface Sonde { p: V3; wert: number }

export class FemAnzeige {
  readonly gruppe = new THREE.Group();
  private zeichen = new THREE.Group();
  private erg: KernErgebnis | null = null;
  private fl: Flaechennetz | null = null;
  private teil: THREE.Mesh | null = null;
  private rand: THREE.LineSegments | null = null;
  private randAlt: THREE.LineSegments | null = null;
  private gitter: THREE.LineSegments | null = null;
  private deckel: THREE.Mesh | null = null;
  private topo: THREE.Mesh | null = null;
  private frei: { m: THREE.Mesh; f: Frei; laenge: number } | null = null;
  private U: Float32Array | null = null;
  private werte: Float32Array | null = null;
  private skala: Skala = { art: "folge", min: 0, max: 1 };
  private faktor = 0;
  private uhr = 0;
  private lauf = 0;
  /** Bewegung: 0…1 hin und her */
  private phase = 1;
  netzAn = false;

  constructor(private v: Viewer3D) { this.gruppe.name = "fem"; this.zeichen.name = "fem-zeichen"; v.scene.add(this.gruppe, this.zeichen); }

  /* ---------------- Ergebnis ---------------- */
  setzeErgebnis(e: KernErgebnis | null): void {
    if (e === this.erg) return;
    this.stoppe(); this.raeume(this.gruppe);
    this.teil = this.rand = this.randAlt = this.gitter = this.deckel = this.topo = null; this.frei = null; this.fl = null; this.U = this.werte = null;
    this.erg = e;
    if (!e) return;
    const fl = (this.fl = flaechennetz(e)), clip = [this.v.clipEbene];
    this.teil = new THREE.Mesh(fl.geo, new THREE.MeshLambertMaterial({ color: 0x9a9a9a, map: farbband("folge"), emissive: 0xffffff, emissiveIntensity: 0.62, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, clippingPlanes: clip }));
    const linien = (idx: Uint32Array, color: number, opacity: number): THREE.LineSegments => { const g = new THREE.BufferGeometry(); g.setAttribute("position", fl.geo.getAttribute("position")); g.setIndex(new THREE.BufferAttribute(idx, 1)); return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity, clippingPlanes: clip })); };
    this.rand = linien(fl.kanten, 0x10141a, 1);
    this.gitter = linien(fl.netz, 0x10141a, 0.45); this.gitter.visible = this.netzAn;
    // Umriss vom unverformten Teil
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(ruhe(e, fl), 3)); g.setIndex(new THREE.BufferAttribute(fl.kanten, 1));
    this.randAlt = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xc4cdd7, transparent: true, opacity: 0.5, clippingPlanes: clip })); this.randAlt.visible = false;
    this.gruppe.add(this.teil, this.rand, this.gitter, this.randAlt);
  }
  get ergebnis(): KernErgebnis | null { return this.erg; }

  zeigeWerte(werte: Float32Array | null, skala: Skala): void {
    if (!this.fl || !this.teil) return;
    const mat = this.teil.material as THREE.MeshLambertMaterial;
    if (this.skala.art !== skala.art || !mat.emissiveMap) { mat.map?.dispose(); mat.map = mat.emissiveMap = farbband(skala.art); mat.needsUpdate = true; if (this.deckel) this.wegDeckel(); }
    this.skala = skala; this.werte = werte;
    const uv = this.fl.geo.getAttribute("uv") as THREE.BufferAttribute, k = this.fl.knoten;
    for (let i = 0; i < k.length; i++) uv.setXY(i, werte ? Math.min(0.9999, Math.max(0.0001, lage(skala, werte[k[i]]))) : 0.5, 0.5);
    uv.needsUpdate = true;
    this.schneide(); this.v.render();
  }
  /** Verformung mit diesem Faktor (0 = Teil in Ruhe) */
  zeigeWeg(U: Float32Array | null | undefined, faktor: number): void {
    this.U = U ?? null; this.faktor = faktor; this.phase = 1;
    this.forme(); this.schneide(); this.v.render();
  }
  private forme(): void {
    if (!this.fl || !this.erg) return;
    const { geo, knoten } = this.fl, p = geo.getAttribute("position") as THREE.BufferAttribute, a = p.array as Float32Array, X = this.erg.X, U = this.U, f = U ? this.faktor * this.phase : 0;
    for (let i = 0; i < knoten.length; i++) { const k = 3 * knoten[i]; for (let c = 0; c < 3; c++) a[3 * i + c] = X[k + c] + (U ? f * U[k + c] : 0); }
    p.needsUpdate = true;
    normalen(a, this.fl.idx, geo.getAttribute("normal") as THREE.BufferAttribute);
    geo.boundingSphere = null; geo.boundingBox = null;
    if (this.randAlt) this.randAlt.visible = Math.abs(f) > 0 && !!this.U && !!this.rand?.visible;
  }
  netz(an: boolean): void { this.netzAn = an; if (this.gitter) this.gitter.visible = an; this.v.render(); }

  /** hin und her bewegen; schwingend = in beide Richtungen */
  bewege(an: boolean, schwingend: boolean): void {
    this.stoppe();
    if (!an || !this.erg) { this.phase = 1; this.forme(); this.schneide(); this.v.render(); return; }
    this.uhr = performance.now();
    const t = (): void => {
      const s = (performance.now() - this.uhr) / 1000;
      this.phase = schwingend ? Math.sin(s * 4) : (1 - Math.cos(s * 2.6)) / 2;
      this.forme(); this.schneide(); this.v.render();
      this.lauf = requestAnimationFrame(t);
    };
    this.lauf = requestAnimationFrame(t);
  }
  get bewegt(): boolean { return this.lauf !== 0; }
  private stoppe(): void { cancelAnimationFrame(this.lauf); this.lauf = 0; }

  /** Schnittfläche im Inneren: Werte dort, wo die Schnittebene durch die Elemente geht */
  schneide(): void {
    const e = this.erg, w = this.werte, pl = this.v.sectionPlane;
    if (!e || !w || !pl || !this.teil?.visible) { this.wegDeckel(); return; }
    const f = this.U ? this.faktor * this.phase : 0, U = this.U, n = e.knoten, d = new Float32Array(n), P = new Float32Array(3 * n);
    for (let i = 0; i < n; i++) { for (let c = 0; c < 3; c++) P[3 * i + c] = e.X[3 * i + c] + (U ? f * U[3 * i + c] : 0); d[i] = pl.normal.x * P[3 * i] + pl.normal.y * P[3 * i + 1] + pl.normal.z * P[3 * i + 2] + pl.constant; }
    const pos: number[] = [], uv: number[] = [];
    const punkt = (a: number, b: number): void => { const t = d[a] / (d[a] - d[b]); for (let c = 0; c < 3; c++) pos.push(P[3 * a + c] + t * (P[3 * b + c] - P[3 * a + c])); uv.push(Math.min(0.9999, Math.max(0.0001, lage(this.skala, w[a] + t * (w[b] - w[a])))), 0.5); };
    for (let el = 0; el < e.elemente; el++) {
      const T = 10 * el; let pl0 = 0; for (let k = 0; k < 10; k++) if (d[e.tets[T + k]] >= 0) pl0++;
      if (pl0 === 0 || pl0 === 10) continue;
      for (let s = 0; s < 32; s += 4) {
        const q = [e.tets[T + ACHT[s]], e.tets[T + ACHT[s + 1]], e.tets[T + ACHT[s + 2]], e.tets[T + ACHT[s + 3]]], a = q.filter((x) => d[x] >= 0), b = q.filter((x) => d[x] < 0);
        if (a.length === 1) { punkt(a[0], b[0]); punkt(a[0], b[1]); punkt(a[0], b[2]); }
        else if (a.length === 3) { punkt(b[0], a[0]); punkt(b[0], a[1]); punkt(b[0], a[2]); }
        else if (a.length === 2) { punkt(a[0], b[0]); punkt(a[0], b[1]); punkt(a[1], b[1]); punkt(a[0], b[0]); punkt(a[1], b[1]); punkt(a[1], b[0]); }
      }
    }
    this.wegDeckel();
    if (!pos.length) return;
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    this.deckel = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: (this.teil.material as THREE.MeshLambertMaterial).map, side: THREE.DoubleSide }));
    this.gruppe.add(this.deckel);
  }
  private wegDeckel(): void { if (!this.deckel) return; this.gruppe.remove(this.deckel); this.deckel.geometry.dispose(); (this.deckel.material as THREE.Material).dispose(); this.deckel = null; }

  /** Wert an der angetippten Stelle */
  sonde(x: number, y: number): (Sonde & { knoten: [number, number, number]; g: V3 }) | null {
    if (!this.teil || !this.werte || !this.fl) return null;
    const ray = this.v.rayAt(x, y), pl = this.v.sectionPlane;
    const treffer = ray.intersectObjects([this.teil, ...(this.deckel ? [this.deckel] : [])]).find((h) => h.object === this.deckel || !pl || pl.distanceToPoint(h.point) >= -1e-6);
    if (!treffer?.face) return null;
    if (treffer.object === this.deckel) { const t = treffer.uv!.x, s = this.skala; if (s.art === "sicherheit") { const i = Math.min(5, Math.floor(t * 6)); return { p: treffer.point.toArray(), wert: SICHER_STUFEN[i] + (t * 6 - i) * (SICHER_STUFEN[i + 1] - SICHER_STUFEN[i]), knoten: [-1, -1, -1], g: [0, 0, 0] }; } return { p: treffer.point.toArray(), wert: s.min + t * (s.max - s.min), knoten: [-1, -1, -1], g: [0, 0, 0] }; }
    const pos = this.fl.geo.getAttribute("position"), v = [treffer.face.a, treffer.face.b, treffer.face.c], b = new THREE.Vector3();
    THREE.Triangle.getBarycoord(treffer.point, ...(v.map((i) => new THREE.Vector3().fromBufferAttribute(pos, i)) as [THREE.Vector3, THREE.Vector3, THREE.Vector3]), b);
    const k = v.map((i) => this.fl!.knoten[i]) as V3, g = b.toArray() as V3;
    return { p: treffer.point.toArray(), wert: k.reduce((s, q, i) => s + g[i] * this.werte![q], 0), knoten: k, g };
  }
  /** Liegt der Punkt hinter dem Teil? (Punkt auf dem Bildschirm und im Raum) */
  verdeckt(x: number, y: number, p: V3): boolean {
    if (!this.teil) return false;
    const ray = this.v.rayAt(x, y), pl = this.v.sectionPlane, b = this.erg!.X, q = new THREE.Vector3(...p), weit = ray.ray.direction.dot(q.sub(ray.ray.origin));
    let g = 0; for (let i = 0; i < Math.min(b.length, 3000); i++) g = Math.max(g, Math.abs(b[i]));
    const h = ray.intersectObjects([this.teil, ...(this.deckel ? [this.deckel] : [])]).find((t) => t.object === this.deckel || !pl || pl.distanceToPoint(t.point) >= -1e-6);
    return !!h && h.distance < weit - 0.02 * g;
  }
  /** gerade sichtbare Lage eines Knotens */
  knotenOrt(i: number): V3 { const e = this.erg!, f = this.U ? this.faktor * this.phase : 0; return [0, 1, 2].map((c) => e.X[3 * i + c] + (this.U ? f * this.U[3 * i + c] : 0)) as V3; }

  /* ---------------- Leichtbau: Körper aus der Dichte ---------------- */
  zeigeTopo(netz: { pos: Float32Array; idx: Uint32Array } | null): void {
    if (this.topo) { this.gruppe.remove(this.topo); this.topo.geometry.dispose(); (this.topo.material as THREE.Material).dispose(); this.topo = null; }
    const an = !!netz;
    if (this.teil) this.teil.visible = !an;
    if (this.rand) { this.rand.visible = true; (this.rand.material as THREE.LineBasicMaterial).color.set(an ? 0x7f8b98 : 0x10141a); }
    if (this.gitter) this.gitter.visible = this.netzAn && !an;
    if (netz) {
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(netz.pos, 3)); g.setIndex(new THREE.BufferAttribute(netz.idx, 1)); g.computeVertexNormals();
      this.topo = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x4fc38a, metalness: 0.1, roughness: 0.55, side: THREE.DoubleSide, clippingPlanes: [this.v.clipEbene] }));
      this.gruppe.add(this.topo);
    }
    this.wegDeckel(); this.v.render();
  }

  /* ---------------- Teil ist nicht festgehalten: Bewegung zeigen ---------------- */
  zeigeFrei(g: GeoAntwort | null, f: Frei | null): void {
    if (this.frei) { this.stoppe(); this.gruppe.remove(this.frei.m); this.frei.m.geometry.dispose(); (this.frei.m.material as THREE.Material).dispose(); this.frei = null; this.v.render(); }
    if (!g || !f) return;
    const k = g.koerper[f.koerper] ?? g.koerper[0], b = new THREE.BufferGeometry();
    b.setAttribute("position", new THREE.Float32BufferAttribute(Float32Array.from(k.pos), 3)); b.setAttribute("normal", new THREE.Float32BufferAttribute(Float32Array.from(k.nrm), 3)); b.setIndex(Array.from(k.tri)); b.translate(-f.mitte[0], -f.mitte[1], -f.mitte[2]);
    const m = new THREE.Mesh(b, new THREE.MeshStandardMaterial({ color: 0xff6b5e, transparent: true, opacity: 0.6, roughness: 0.6, side: THREE.DoubleSide, depthWrite: false }));
    m.matrixAutoUpdate = false; this.gruppe.add(m);
    const L = Math.hypot(...[0, 1, 2].map((i) => g.box[1][i] - g.box[0][i])); this.frei = { m, f, laenge: L };
    const s = new THREE.Vector3(...f.schub), w = new THREE.Vector3(...f.drehung), dr = w.length(), sl = s.length(), dreht = dr * L * 0.3 > sl, start = performance.now(), M = new THREE.Vector3(...f.mitte);
    const t = (): void => {
      const a = Math.sin((performance.now() - start) / 420), q = new THREE.Quaternion(), p = M.clone();
      if (dreht) { q.setFromAxisAngle(w.clone().normalize(), 0.16 * a); p.addScaledVector(s, (0.16 * a) / dr); } else p.addScaledVector(s, (0.09 * L * a) / (sl || 1));
      m.matrix.compose(p, q, new THREE.Vector3(1, 1, 1)); m.matrixWorldNeedsUpdate = true; this.v.render();
      this.lauf = requestAnimationFrame(t);
    };
    this.lauf = requestAnimationFrame(t);
  }

  /* ---------------- Zeichen für Lager und Lasten ---------------- */
  setzeZeichen(g: GeoAntwort | null, liste: Zeichen[]): void {
    this.raeume(this.zeichen);
    if (g) for (const z of liste) this.zeichne(g, z);
    this.v.render();
  }
  private zeichne(g: GeoAntwort, z: Zeichen): void {
    const L = Math.hypot(...[0, 1, 2].map((i) => g.box[1][i] - g.box[0][i])) || 1, r = L * 0.075, hell = z.aktiv ? 1 : 0.85;
    const pkt: { p: V3; n: V3 }[] = [];
    if (z.flaechen.length) {
      const pos: number[] = [], nrm: number[] = [], fl = new Set(z.flaechen), dr: { p: V3; n: V3; a: number }[] = [];
      for (const k of g.koerper) for (let t = 0; t < k.tag.length; t++) if (fl.has(k.tag[t])) {
        const e = [0, 1, 2].map((c) => k.tri[3 * t + c]), P = e.map((i) => new THREE.Vector3(k.pos[3 * i], k.pos[3 * i + 1], k.pos[3 * i + 2]));
        for (const i of e) for (let c = 0; c < 3; c++) { pos.push(k.pos[3 * i + c]); nrm.push(k.nrm[3 * i + c]); }
        const x = P[1].clone().sub(P[0]).cross(P[2].clone().sub(P[0])), n = x.lengthSq() > 0 ? (x.normalize().toArray() as V3) : null;
        // große Dreiecke teilen, damit sich die Zeichen gleichmäßig verteilen
        const teile = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, tiefe: number): void => {
          if (tiefe && Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) > L * 0.08) { const ab = a.clone().lerp(b, 0.5), bc = b.clone().lerp(c, 0.5), ca = c.clone().lerp(a, 0.5); teile(a, ab, ca, tiefe - 1); teile(ab, b, bc, tiefe - 1); teile(ca, bc, c, tiefe - 1); teile(ab, bc, ca, tiefe - 1); return; }
          const f = b.clone().sub(a).cross(c.clone().sub(a)).length() / 2; if (f > 0 && n) dr.push({ p: a.clone().add(b).add(c).divideScalar(3).toArray(), n, a: f });
        };
        teile(P[0], P[1], P[2], 5);
      }
      const b = new THREE.BufferGeometry(); b.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); b.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
      this.zeichen.add(new THREE.Mesh(b, new THREE.MeshBasicMaterial({ color: z.farbe, transparent: true, opacity: z.aktiv ? 0.5 : 0.3, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, clippingPlanes: [this.v.clipEbene] })));
      pkt.push(...streue(dr, z.einzeln ? 1 : 9, Math.min(L * 0.16, 0.55 * Math.sqrt(dr.reduce((s, x) => s + x.a, 0)))));
    }
    for (const k of z.kanten) {
      const v: THREE.Vector3[] = []; for (let i = 0; i < k.length; i += 3) v.push(new THREE.Vector3(k[i], k[i + 1], k[i + 2]));
      const seil = new THREE.CatmullRomCurve3(v.length > 2 ? v : [v[0], v[0].clone().lerp(v[1], 0.5), v[1]]), rohr = new THREE.TubeGeometry(seil, Math.max(2, v.length), L * 0.005, 6);
      this.zeichen.add(new THREE.Mesh(rohr, new THREE.MeshBasicMaterial({ color: z.farbe })));
      for (const t of [0.1, 0.5, 0.9]) pkt.push({ p: seil.getPointAt(t).toArray(), n: [0, 0, 1] });
    }
    const mat = new THREE.MeshLambertMaterial({ color: z.farbe, emissive: z.farbe, emissiveIntensity: 0.35 * hell }), up = new THREE.Vector3(0, 1, 0);
    const setze = (geo: THREE.BufferGeometry, p: THREE.Vector3, d: THREE.Vector3): void => { const m = new THREE.Mesh(geo, mat); m.position.copy(p); m.quaternion.setFromUnitVectors(up, d.clone().normalize()); this.zeichen.add(m); };
    const pfeil = (spitze: THREE.Vector3, d: THREE.Vector3, l: number): void => { const k = l * 0.32, s = new THREE.CylinderGeometry(l * 0.035, l * 0.035, l - k, 10), c = new THREE.ConeGeometry(l * 0.11, k, 16); setze(c, spitze.clone().addScaledVector(d, -k / 2), d); setze(s, spitze.clone().addScaledVector(d, -k - (l - k) / 2), d); };
    if (z.punkt) pkt.splice(0, pkt.length, { p: z.punkt, n: [0, 0, 1] });
    for (const q of pkt) {
      const p = new THREE.Vector3(...q.p), n = new THREE.Vector3(...q.n);
      if (z.form === "kegel") setze(new THREE.ConeGeometry(r * 0.3, r * 0.62, 4), p.clone().addScaledVector(n, r * 0.31), n.clone().negate());
      else if (z.form === "kugel") { setze(new THREE.SphereGeometry(r * 0.16, 14, 10), p.clone().addScaledVector(n, r * 0.16), n); }
      else if (z.form === "feder") setze(spirale(r * 0.16, r * 0.7), p.clone().addScaledVector(n, r * 0.35), n);
      else if (z.form === "welle") setze(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([0, 1, 2, 3, 4].map((i) => new THREE.Vector3((i % 2 ? 1 : -1) * r * 0.12, i * r * 0.22, 0))), 20, r * 0.035, 6), p.clone(), z.hinein ? n : n);
      else {
        const d = z.dir ? new THREE.Vector3(...z.dir) : n.clone().multiplyScalar(z.hinein === false ? 1 : -1);
        // Pfeil außerhalb vom Teil: drückt er auf die Fläche, liegt die Spitze an, zieht er, liegt das Ende an
        const zug = !z.punkt && d.dot(n) > 0.05;
        pfeil(zug ? p.clone().addScaledVector(d, r * 1.25) : p, d, r * 1.25);
      }
    }
    if (z.drehung) {
      const d = new THREE.Vector3(...z.drehung.d).normalize(), R = Math.min(L * 0.32, Math.max(r * 1.1, z.drehung.r)), P = new THREE.Vector3(...z.drehung.p), ring = new THREE.TorusGeometry(R, r * 0.045, 8, 48, Math.PI * 1.5), m = new THREE.Mesh(ring, mat);
      m.position.copy(P); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d); this.zeichen.add(m);
      const a = Math.PI * 1.5, sp = new THREE.Vector3(Math.cos(a) * R, Math.sin(a) * R, 0).applyQuaternion(m.quaternion).add(P), ri = new THREE.Vector3(-Math.sin(a), Math.cos(a), 0).applyQuaternion(m.quaternion);
      setze(new THREE.ConeGeometry(r * 0.16, r * 0.42, 14), sp.addScaledVector(ri, r * 0.15), ri);
    }
  }
  private raeume(g: THREE.Group): void { g.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); (m.material as THREE.Material | undefined)?.dispose?.(); }); g.clear(); }
  /** alles weg (Reiter verlassen) */
  leer(): void { this.zeigeFrei(null, null); this.setzeErgebnis(null); this.raeume(this.zeichen); this.v.render(); }
  zeichenAn(an: boolean): void { this.zeichen.visible = an; this.v.render(); }
}

export interface Zeichen {
  farbe: number; form: "kegel" | "kugel" | "feder" | "pfeil" | "welle"; flaechen: number[]; kanten: number[][]; aktiv?: boolean; einzeln?: boolean;
  /** Richtung der Pfeile; ohne = senkrecht zur Fläche (hinein, außer hinein === false) */
  dir?: V3; hinein?: boolean; punkt?: V3; drehung?: { p: V3; d: V3; r: number };
}

function spirale(r: number, l: number): THREE.BufferGeometry { const p: THREE.Vector3[] = []; for (let i = 0; i <= 60; i++) { const a = (i / 60) * Math.PI * 8; p.push(new THREE.Vector3(Math.cos(a) * r, (i / 60 - 0.5) * l, Math.sin(a) * r)); } return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 90, r * 0.16, 5); }
/** Punkte gut verteilt auf den Flächen (der nächste ist immer der, der am weitesten weg liegt) */
function streue(d: { p: V3; n: V3; a: number }[], n: number, ab: number): { p: V3; n: V3 }[] {
  if (!d.length) return [];
  const m: V3 = [0, 0, 0]; let A = 0; for (const x of d) { A += x.a; for (let c = 0; c < 3; c++) m[c] += x.a * x.p[c]; } for (let c = 0; c < 3; c++) m[c] /= A;
  const dist = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  let i0 = 0; d.forEach((x, i) => { if (dist(x.p, m) < dist(d[i0].p, m)) i0 = i; });
  const out = [d[i0]], nah = d.map((x) => dist(x.p, d[i0].p));
  while (out.length < n) { let b = 0; for (let i = 1; i < nah.length; i++) if (nah[i] > nah[b]) b = i; if (nah[b] < ab) break; out.push(d[b]); d.forEach((x, i) => { nah[i] = Math.min(nah[i], dist(x.p, d[b].p)); }); }
  return out;
}
const ruhe = (e: KernErgebnis, f: Flaechennetz): Float32Array => { const a = new Float32Array(f.knoten.length * 3); f.knoten.forEach((k, i) => { for (let c = 0; c < 3; c++) a[3 * i + c] = e.X[3 * k + c]; }); return a; };
function normalen(p: Float32Array, idx: Uint32Array, n: THREE.BufferAttribute): void {
  const N = n.array as Float32Array; N.fill(0);
  for (let i = 0; i < idx.length; i += 3) {
    const a = 3 * idx[i], b = 3 * idx[i + 1], c = 3 * idx[i + 2], ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const q of [a, b, c]) { N[q] += x; N[q + 1] += y; N[q + 2] += z; }
  }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; }
  n.needsUpdate = true;
}
function flaechennetz(e: KernErgebnis): Flaechennetz {
  const nt = e.triTag.length, nr = new Map<number, number>(), knoten: number[] = [], idx = new Uint32Array(nt * 12), B = e.knoten, netz: number[] = [], kante = new Map<number, number>(), kanten: number[] = [], K = (t: number, k: number): number => { const key = t * B + k; let i = nr.get(key); if (i === undefined) { nr.set(key, (i = knoten.length)); knoten.push(k); } return i; };
  for (let t = 0; t < nt; t++) {
    const v = [0, 1, 2, 3, 4, 5].map((k) => K(e.triTag[t], e.tri[6 * t + k]));
    VIER.forEach((k, i) => { idx[12 * t + i] = v[k]; });
    for (const [a, b, m] of [[0, 1, 3], [1, 2, 4], [2, 0, 5]]) {
      netz.push(v[a], v[m], v[m], v[b]);
      const key = e.tri[6 * t + m], o = kante.get(key);
      if (o === undefined) kante.set(key, e.triTag[t]); else if (o !== e.triTag[t]) kanten.push(v[a], v[m], v[m], v[b]);
    }
  }
  const g = new THREE.BufferGeometry(), n = knoten.length;
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(3 * n), 3)); g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(3 * n), 3)); g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(2 * n), 2)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  return { geo: g, knoten: Int32Array.from(knoten), idx, kanten: Uint32Array.from(kanten), netz: Uint32Array.from(netz) };
}
