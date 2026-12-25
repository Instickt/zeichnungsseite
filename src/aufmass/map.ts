/** Kleine Karten von oben: der gemessene Weg im Kamerabild und die Auswahl an Ecken und Durchbrüchen. */
import { add, dot, flat, mul, turn, v3, type V3 } from "./geo";
import { points, type Surface, type Survey } from "./survey";

/** Bild so drehen, dass `up` oben liegt */
const turned = (up: V3) => { const u = flat(up) ?? v3(0, 1, 0), r = turn(u, -90); return (p: V3): [number, number] => [dot(p, r), -dot(p, u)]; };
const f = (n: number) => n.toFixed(1), path = (p: [number, number][]) => `M${p.map((q) => `${f(q[0])} ${f(q[1])}`).join("L")}`;
const svg = (cls: string, box: string, inner: string): SVGSVGElement => { const t = document.createElement("div"); t.innerHTML = `<svg class="${cls}" viewBox="${box}" aria-hidden="true">${inner}</svg>`; return t.firstElementChild as SVGSVGElement; };

/** Weg von oben, Blick auf die Wand nach oben; `live` = laufende Strecke */
export function wayMap(s: Survey, up: V3, live: { from: V3; to: V3 | null; surf: Surface; dir: V3 | null } | null): SVGSVGElement {
  const T = turned(up), runs = s.runs.map((r) => points(r).map(T)), now = live && T(live.from), to = live?.to ? T(live.to) : null;
  const all = [...runs.flat(), ...(now ? [now] : []), ...(to ? [to] : [])], xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), k = 74 / Math.max(2000, x1 - x0, y1 - y0);
  const P = (p: [number, number]): [number, number] => [56 + (p[0] - (x0 + x1) / 2) * k, 56 + (p[1] - (y0 + y1) / 2) * k];
  let wall = "", tip = "";
  if (live && now) {
    const n = live.surf.kind === "wand" ? flat(live.surf.n) : null, c = P(now), e = P(to ?? now);
    if (n) { const o = T(mul(n, -5)), w = T(turn(n, 90)); wall = `<path class="m-wall" d="${path([[c[0] + o[0] - w[0] * 130, c[1] + o[1] - w[1] * 130], [c[0] + o[0] + w[0] * 130, c[1] + o[1] + w[1] * 130]])}"/>`; }
    const d = live.dir && flat(live.dir); if (d) { const q = T(d), a = Math.atan2(q[1], q[0]) * 180 / Math.PI; tip = `<path class="m-tip" transform="translate(${f(e[0])} ${f(e[1])}) rotate(${f(a)})" d="M3 -7 15 0 3 7z"/>`; }
    tip = `${to ? `<path class="m-live" d="${path([c, e])}"/>` : ""}${tip}<circle class="m-now" cx="${f(e[0])}" cy="${f(e[1])}" r="4"/>`;
  }
  return svg("au-map-svg", "0 0 112 112", wall + runs.filter((r) => r.length > 1).map((r) => `<path class="m-way" d="${path(r.map(P))}"/>`).join("") + s.holes.map((h) => { const p = P(T(h.p)); return `<circle class="m-hole" cx="${f(p[0])}" cy="${f(p[1])}" r="5"/>`; }).join("") + tip);
}

/**
 * Auswahlbild von oben: Leitung kommt aus `from`, geht nach `to` weiter. `walls` = Wände (Richtung zum Raum hin), `hole` = der Pfeil geht durch die Wand.
 * Die Wand, vor der man steht, ist oben; die Figur zeigt, wo man selbst ist.
 */
export function wayPic(up: V3, from: V3 | null, to: V3, walls: { n: V3; from: V3 | null; dir: V3 | null }[], hole = false): SVGSVGElement {
  const T = turned(up), at: [number, number] = [70, 42], L = (d: V3, n: number): [number, number] => { const q = T(d); return [at[0] + q[0] * n, at[1] + q[1] * n]; };
  const w = walls.map((x) => {
    const n = flat(x.n)!, off = mul(n, -9), along = turn(n, 90), ends = x.dir ? [mul(x.dir, -4), mul(x.dir, 90)] : x.from ? [mul(x.from, -90), mul(x.from, 4)] : [mul(along, -90), mul(along, 90)];
    return `<path class="m-block" d="${path(ends.map((q) => L(add(q, off), 1)))}"/>`;
  }).join("");
  // die Figur steht im Raum, nicht in einer Wand
  const side = walls.map((x) => T(flat(x.n)!)[0]).find((x) => Math.abs(x) > 0.5), man = from ? T(from)[0] * -30 : side ? Math.sign(side) * 30 : 0;
  const q = T(to), a = Math.atan2(q[1], q[0]) * 180 / Math.PI, end = L(to, 32);
  return svg("au-pic", "0 0 140 100", `${w}${from ? `<path class="m-way" d="${path([L(from, -80), at])}"/>` : ""}<path class="m-go" d="${path([at, end])}"/><path class="m-head" transform="translate(${f(end[0])} ${f(end[1])}) rotate(${f(a)})" d="M-3 -10 13 0 -3 10z"/><circle class="${hole ? "m-hole" : "m-now"}" cx="${at[0]}" cy="${at[1]}" r="5"/><g class="m-man" transform="translate(${f(man)} 0)"><circle cx="70" cy="84" r="6"/><path d="M59 95q11 -9 22 0"/></g>`);
}

/** Raum von oben mit Nummern an den Wänden; `hot` = die Wand, um die es geht, `at` = wo man steht */
export function roomPic(P: V3[], hot: number, at: V3 | null, open = false): SVGSVGElement {
  const all = at ? [...P, at] : P, xs = all.map((p) => p.x), ys = all.map((p) => p.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const W = 240, H = 150, k = Math.min((W - 64) / Math.max(1, x1 - x0), (H - 56) / Math.max(1, y1 - y0)), T = (p: V3): [number, number] => [W / 2 + (p.x - (x0 + x1) / 2) * k, H / 2 - (p.y - (y0 + y1) / 2) * k];
  const Q = P.map(T), cx = Q.reduce((a, p) => a + p[0], 0) / Q.length, cy = Q.reduce((a, p) => a + p[1], 0) / Q.length, walls = Q.slice(0, open ? -1 : undefined);
  const mid = (i: number): [number, number, number, number] => { const a = Q[i], b = Q[(i + 1) % Q.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l; const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], c = at ? T(at) : [cx, cy]; if (nx * (m[0] - c[0]) + ny * (m[1] - c[1]) < 0) { nx = -nx; ny = -ny; } return [m[0], m[1], nx, ny]; };
  const num = walls.map((_, i) => { const [x, y, nx, ny] = mid(i), h = i === hot; return `<g class="${h ? "m-num hot" : "m-num"}" data-w="${i}"><path class="m-touch" d="${path([Q[i], Q[(i + 1) % Q.length]])}"/><circle cx="${f(x + nx * 15)}" cy="${f(y + ny * 15)}" r="${h ? 12 : 9}"/><text x="${f(x + nx * 15)}" y="${f(y + ny * 15 + (h ? 5 : 4))}">${i + 1}</text></g>`; }).join("");
  const a = Q[hot] ?? Q[0], b = Q[(hot + 1) % Q.length], me = at && T(at);
  return svg("au-room-pic", `0 0 ${W} ${H}`, `<path class="m-room" d="${path(Q)}${open ? "" : "Z"}"/>${hot >= 0 ? `<path class="m-hot" d="${path([a, b])}"/>` : ""}${me ? `<path class="m-look" d="M0 0L30 -13V13z" transform="translate(${f(me[0])} ${f(me[1])})"/><circle class="m-me" cx="${f(me[0])}" cy="${f(me[1])}" r="6"/>` : ""}${num}`);
}
