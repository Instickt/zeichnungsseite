/**
 * Zeichnet eine berechnete Anordnung als SVG-Text – für den Bildschirm (dunkel) und für den Export
 * (dunkel oder hell). Alle Farben stehen direkt im SVG, damit der Export ohne Stylesheet gleich aussieht.
 */
import { esc, type Layout, type LNode } from "./layout";
import type { Topic } from "./model";

export interface Theme {
  bg: string; text: string; muted: string; card: string; cardStroke: string; grid: string; band: string; bandAlt: string; edgeNeutral: string; dark: boolean;
}
export const DARK: Theme = { bg: "#1a1d21", text: "#eef1f4", muted: "#9aa3ae", card: "#262b32", cardStroke: "#3a4048", grid: "#2c3138", band: "#20242a", bandAlt: "#23282e", edgeNeutral: "#8a94a0", dark: true };
export const LIGHT: Theme = { bg: "#ffffff", text: "#1d2025", muted: "#5d6670", card: "#f6f8fa", cardStroke: "#c9d0d8", grid: "#e3e7ec", band: "#f7f9fb", bandAlt: "#eef2f6", edgeNeutral: "#7d8794", dark: false };

const f = (n: number) => Math.round(n * 10) / 10;
/** Farbe mit Deckkraft über einem Hintergrund mischen (für Flächen) */
export function mix(hex: string, over: string, a: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [r1, g1, b1] = p(hex), [r2, g2, b2] = p(over);
  const m = (x: number, y: number) => Math.round(x * a + y * (1 - a)).toString(16).padStart(2, "0");
  return `#${m(r1, r2)}${m(g1, g2)}${m(b1, b2)}`;
}
/** Eigene, schlichte Symbole (12 × 12) */
const MARKS: Record<string, (c: string) => string> = {
  star: (c) => `<path d="M6 0.6 7.6 4.1 11.4 4.4 8.5 6.9 9.4 10.7 6 8.7 2.6 10.7 3.5 6.9 0.6 4.4 4.4 4.1Z" fill="${c}"/>`,
  warn: (c) => `<path d="M6 0.5 11.6 11H0.4Z" fill="${c}"/><path d="M6 4.2V7.6M6 9.1V9.6" stroke="#1a1d21" stroke-width="1.5" stroke-linecap="round"/>`,
  question: (c) => `<circle cx="6" cy="6" r="5.6" fill="${c}"/><path d="M4.3 4.6a1.8 1.8 0 1 1 2.5 1.6c-.5.2-.8.6-.8 1.1v.4M6 9.3v.2" stroke="#1a1d21" stroke-width="1.4" fill="none" stroke-linecap="round"/>`,
  idea: (c) => `<path d="M6 0.6a4 4 0 0 0-2.4 7.2V9.4h4.8V7.8A4 4 0 0 0 6 0.6Z" fill="${c}"/><path d="M4 10.8h4" stroke="${c}" stroke-width="1.3" stroke-linecap="round"/>`,
  money: (c) => `<circle cx="6" cy="6" r="5.6" fill="${c}"/><path d="M8.2 3.8a2.8 2.8 0 1 0 0 4.4M2.6 5.3h4M2.6 6.9h4" stroke="#1a1d21" stroke-width="1.2" fill="none" stroke-linecap="round"/>`,
  person: (c) => `<circle cx="6" cy="3.4" r="2.6" fill="${c}"/><path d="M1 11.4c.4-3 2.4-4.6 5-4.6s4.6 1.6 5 4.6Z" fill="${c}"/>`,
};
const MARK_COLOR: Record<string, string> = { star: "#ffc93c", warn: "#ff8a3c", question: "#7cb8ff", idea: "#ffe066", money: "#7ee2a0", person: "#d7a6ff" };
function statusIcon(s: string, x: number, y: number, th: Theme): string {
  const t = `transform="translate(${f(x - 7)} ${f(y - 7)})"`;
  if (s === "erledigt") return `<g ${t} data-status="erledigt"><rect width="14" height="14" rx="4" fill="#3fa65f"/><path d="M3.5 7.2 6 9.6 10.6 4.6" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>`;
  if (s === "arbeit") return `<g ${t} data-status="arbeit"><rect width="14" height="14" rx="4" fill="#f57c00"/><path d="M5 3.6 10.4 7 5 10.4Z" fill="#fff"/></g>`;
  return `<g ${t} data-status="offen"><rect x="1" y="1" width="12" height="12" rx="3.5" fill="none" stroke="${th.dark ? "#c9d1da" : "#5d6670"}" stroke-width="1.6"/></g>`;
}
const linkIcon = (x: number, y: number, c: string) => `<g transform="translate(${f(x - 6)} ${f(y - 6)})" class="sm-link" data-link="1"><rect x="-3" y="-3" width="18" height="18" fill="transparent"/><path d="M5 2H2v8h8V7M7 1h4v4M11 1 5.5 6.5" stroke="${c}" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>`;

function textLines(n: LNode, x: number, anchor: "middle" | "start", fill: string, weight?: string): string {
  const lh = n.size * 1.3;
  const y0 = n.y - ((n.lines.length - 1) * lh) / 2 + n.size * 0.35;
  return `<text x="${f(x)}" y="${f(y0)}" text-anchor="${anchor}" fill="${fill}" style="font:${n.font}${weight ? `;font-weight:${weight}` : ""}">${n.lines.map((l, i) => `<tspan x="${f(x)}" ${i ? `dy="${f(lh)}"` : ""}>${esc(l)}</tspan>`).join("")}</text>`;
}

/** Farben der Leute aus dem Team, damit ein Kopf hier und auf der Tafel gleich aussieht */
const people = new Map<string, string>();
export const setPeople = (l: { id: string; farbe: string }[]): void => { people.clear(); for (const p of l) if (/^#[0-9a-f]{6}$/i.test(p.farbe)) people.set(p.id, p.farbe); };
export const initials = (name: string): string => name.split(/[\s,]+/).map((w) => w[0] ?? "").join("").slice(0, 2).toUpperCase();

/** Ein einzelnes Thema */
export function nodeSvg(n: LNode, t: Topic, th: Theme, selected: boolean, num?: string, tags = false): string {
  const L = n.x - n.w / 2, T = n.y - n.h / 2;
  const shape = t.shape ?? (num !== undefined ? "rect" : n.kind === "leaf" || n.kind === "cause" ? "plain" : "pill");
  const c = n.color;
  let body = "", textFill = th.text, weight: string | undefined;
  const sel = selected ? `<rect x="${f(L - 5)}" y="${f(T - 5)}" width="${f(n.w + 10)}" height="${f(n.h + 10)}" rx="${f(shape === "rect" || n.kind === "bar" || n.kind === "undated" ? 9 : (n.h + 10) / 2)}" fill="none" stroke="#5aa6ff" stroke-width="2.5" class="sm-sel"/>` : "";
  let tx = n.x;
  let anchor: "middle" | "start" = "middle";
  const padIcons = () => { if (t.status) tx += 10; if (t.mark) tx -= 10; if (t.link) tx -= 9; };
  switch (n.kind) {
    case "root":
    case "head": {
      const rx = n.kind === "head" ? 16 : n.h / 2;
      body = `<rect x="${f(L)}" y="${f(T)}" width="${f(n.w)}" height="${f(n.h)}" rx="${f(shape === "rect" ? 10 : rx)}" fill="url(#sm-root-grad)" filter="url(#sm-glow)"/>`;
      textFill = "#fff"; padIcons();
      break;
    }
    case "lane": {
      body = `<rect x="${f(L)}" y="${f(T + 4)}" width="${f(n.w)}" height="${f(n.h - 8)}" rx="8" fill="${mix(c, th.bg, 0.18)}" stroke="${c}" stroke-width="1.6"/>`;
      padIcons(); weight = "700";
      break;
    }
    case "bar": {
      const done = t.status === "erledigt";
      body = `<rect x="${f(L)}" y="${f(T)}" width="${f(n.w)}" height="${f(n.h)}" rx="7" fill="${done ? mix(c, th.bg, 0.45) : c}" stroke="${c}" stroke-width="1.5"/>`;
      if (done) body += `<path d="M${f(L + 8)} ${f(n.y)} l4 4 7-8" stroke="#fff" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
      if (n.outside) { anchor = "start"; tx = n.x + n.w / 2 + 8; textFill = th.text; }
      else { textFill = th.dark || !done ? "#fff" : th.text; if (done) tx += 9; }
      break;
    }
    case "milestone": {
      const r = 10;
      body = `<path d="M${f(n.x)} ${f(n.y - r)} L${f(n.x + r)} ${f(n.y)} L${f(n.x)} ${f(n.y + r)} L${f(n.x - r)} ${f(n.y)}Z" fill="${t.status === "erledigt" ? "#3fa65f" : c}" stroke="${th.bg}" stroke-width="2"/>`;
      anchor = "start"; tx = n.x + 16;
      break;
    }
    case "undated": {
      body = `<rect x="${f(L)}" y="${f(T)}" width="${f(n.w)}" height="${f(n.h)}" rx="7" fill="none" stroke="${c}" stroke-width="1.4" stroke-dasharray="5 4"/>`;
      textFill = th.muted; padIcons();
      break;
    }
    default: {
      if (shape === "plain") {
        body = `<rect x="${f(L)}" y="${f(T)}" width="${f(n.w)}" height="${f(n.h)}" fill="transparent"/>`;
        if (n.kind !== "cause") body += `<path d="M${f(L)} ${f(T + n.h)} H${f(L + n.w)}" stroke="${c}" stroke-width="${n.depth === 2 ? 3 : 2}" stroke-linecap="round"/>`;
      } else {
        const rx = shape === "rect" ? 6 : shape === "ellipse" ? n.h / 2 : n.h / 2;
        const isCard = num !== undefined;
        if (shape === "ellipse") body = `<ellipse cx="${f(n.x)}" cy="${f(n.y)}" rx="${f(n.w / 2 + 6)}" ry="${f(n.h / 2 + 4)}" fill="${mix(c, th.bg, n.depth === 1 ? 0.2 : 0.1)}" stroke="${c}" stroke-width="${n.depth === 1 ? 2.2 : 1.5}"/>`;
        else if (isCard) body = `<rect x="${f(L)}" y="${f(T)}" width="${f(n.w)}" height="${f(n.h)}" rx="8" fill="${n.depth === 1 ? mix(c, th.bg, 0.2) : th.card}" stroke="${n.depth === 1 ? c : th.cardStroke}" stroke-width="${n.depth === 1 ? 2 : 1.2}"/><rect x="${f(L)}" y="${f(T + 3)}" width="4" height="${f(n.h - 6)}" rx="2" fill="${c}"/>`;
        else body = `<rect x="${f(L)}" y="${f(T)}" width="${f(n.w)}" height="${f(n.h)}" rx="${f(rx)}" fill="${mix(c, th.bg, n.depth === 1 ? 0.2 : 0.1)}" stroke="${c}" stroke-width="${n.depth === 1 ? 2.2 : 1.5}"/>`;
      }
      if (n.depth === 1) weight = "600";
      padIcons();
    }
  }
  let extra = "";
  if (num !== undefined && num) {
    // Nummer im Strukturplan vor den Text
    const nx = L + 12 + (t.status ? 20 : 0);
    extra += `<text x="${f(nx)}" y="${f(n.y + n.size * 0.35 - ((n.lines.length - 1) * n.size * 1.3) / 2)}" fill="${c}" style="font:700 ${n.size}px system-ui, sans-serif">${esc(num)}</text>`;
    tx += (num.length * 7.5 + 10) / 2;
  }
  const inBox = !(n.kind === "bar" && n.outside) && n.kind !== "milestone";
  if (t.status && inBox && n.kind !== "bar") extra += statusIcon(t.status, L + (num !== undefined ? 19 : n.kind === "leaf" || n.kind === "cause" ? 9 : 15), n.y, th);
  if (t.status && n.kind === "milestone") extra += statusIcon(t.status, n.x - 20, n.y, th);
  const right = n.kind === "milestone" || (n.kind === "bar" && n.outside) ? null : L + n.w - (n.kind === "leaf" || n.kind === "cause" ? 4 : 12);
  if (t.mark && right !== null) extra += `<g transform="translate(${f(right - 12 - (t.link ? 18 : 0))} ${f(n.y - 6)})">${MARKS[t.mark](MARK_COLOR[t.mark])}</g>`;
  if (t.link && right !== null) extra += linkIcon(right - 6, n.y, n.kind === "root" || n.kind === "head" || (n.kind === "bar" && !n.outside) ? "#fff" : "#7cb8ff");
  if (n.hiddenKids) {
    const bx = n.kind === "lane" ? n.x + n.w / 2 + 14 : n.side === -1 ? L - 14 : n.x + n.w / 2 + 14;
    extra += `<g class="sm-more" data-more="1"><circle cx="${f(bx)}" cy="${f(n.y)}" r="11" fill="${th.bg}" stroke="${c}" stroke-width="1.6"/><text x="${f(bx)}" y="${f(n.y + 4)}" text-anchor="middle" fill="${c}" style="font:700 11px system-ui, sans-serif">+${n.hiddenKids}</text></g>`;
  }
  if (t.note && n.kind !== "bar" && n.kind !== "milestone") extra += `<circle cx="${f(L + n.w - 3)}" cy="${f(T + 3)}" r="3.5" fill="#ffd75e" stroke="${th.bg}" stroke-width="1"><title>Notiz</title></circle>`;
  const label = textLines({ ...n, x: tx }, tx, anchor, textFill, weight);
  // wer es macht: Anfangsbuchstaben unten rechts am Thema
  if (t.owner && n.kind !== "milestone") {
    const cx = L + n.w - 7, cy = T + n.h - 1, own = t.who ? people.get(t.who) : undefined;
    extra += `<g class="sm-owner"><circle cx="${f(cx)}" cy="${f(cy)}" r="9.5" fill="${own ?? "#66717d"}" stroke="${th.bg}" stroke-width="2"/><text x="${f(cx)}" y="${f(cy + 3)}" text-anchor="middle" fill="#fff" style="font:700 8.5px system-ui, sans-serif">${esc(initials(t.owner))}</text><title>${esc(t.owner)}</title></g>`;
  }
  // im gemeinsamen Raum: Ast für Gäste freigegeben, Beitrag eines Gasts (nur am Bildschirm, nicht im Export)
  if (tags && (t.gs || t.gast)) {
    const s = t.gast ? (t.gast.n === "Gast" ? "Gast" : `Gast: ${t.gast.n}`) : "Für Gast offen", w = s.length * 4.7 + 12;
    extra += `<g class="${t.gast ? "sm-by-guest" : "sm-shared"}"><rect x="${f(L + 6)}" y="${f(T - 9)}" width="${f(w)}" height="13" rx="6.5" fill="${t.gast ? "#20304a" : "#1f4a2c"}" stroke="${t.gast ? "#7cb8ff" : "#5cc46a"}" stroke-width="1"/><text x="${f(L + 6 + w / 2)}" y="${f(T + 0.6)}" text-anchor="middle" fill="${t.gast ? "#cfe3ff" : "#c9f2d2"}" style="font:600 8.5px system-ui, sans-serif">${esc(s)}</text></g>`;
  }
  // neu aus geteiltem Link: grüner Rahmen, bis „Gesehen“
  const fresh = t.fresh ? `<rect class="sm-fresh-ring" x="${f(L - 4)}" y="${f(T - 4)}" width="${f(n.w + 8)}" height="${f(n.h + 8)}" rx="10" fill="none" stroke="#43a047" stroke-width="2.5"/>` : "";
  return `<g class="sm-node sm-${n.kind}${selected ? " selected" : ""}${t.fresh ? " sm-fresh" : ""}" data-id="${esc(n.id)}">${fresh}${sel}${body}${label}${extra}</g>`;
}

export function defs(): string {
  return `<defs><linearGradient id="sm-root-grad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff9a2e"/><stop offset="1" stop-color="#e86a00"/></linearGradient>
<filter id="sm-glow" x="-30%" y="-60%" width="160%" height="220%"><feGaussianBlur stdDeviation="7" in="SourceAlpha"/><feFlood flood-color="#f57c00" flood-opacity=".45"/><feComposite operator="in" in2="SourceAlpha"/><feGaussianBlur stdDeviation="6"/><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`;
}

/** Inhalt (ohne äußeres svg): Deko, Kanten, Themen */
export function contentSvg(L: Layout, byId: Map<string, Topic>, th: Theme, selected: string | null, nums?: Map<string, string>, tags = false): string {
  const deco = L.view === "roadmap" ? themeRoadmap(L.deco, th) : L.view === "fishbone" ? L.deco.replace(/class="sm-fb-tail"/, `fill="none" stroke="${th.edgeNeutral}" stroke-width="5" stroke-linejoin="round"`).replace(/class="sm-fb-arrow"/, `fill="none" stroke="${th.edgeNeutral}" stroke-width="5"`) : L.deco;
  const edges = L.edges.map((e) => `<path d="${e.d}" fill="none" stroke="${e.cls?.includes("sm-spine") ? th.edgeNeutral : e.color === "#8a94a0" ? th.edgeNeutral : e.color}" stroke-width="${e.width}" stroke-linecap="round" stroke-linejoin="round" class="${e.cls ?? "sm-edge"}"/>`).join("");
  const nodes = L.order.map((id) => { const n = L.nodes.get(id)!, t = byId.get(id); return t ? nodeSvg(n, t, th, id === selected, L.view === "struktur" ? nums?.get(id) ?? "" : undefined, tags) : ""; }).join("");
  return `<g class="sm-deco">${deco}</g><g class="sm-edges">${edges}</g><g class="sm-nodes">${nodes}</g>`;
}
function themeRoadmap(d: string, th: Theme): string {
  return d.replace(/class="sm-rm-band alt"/g, `fill="${th.bandAlt}"`).replace(/class="sm-rm-band"/g, `fill="${th.band}"`)
    .replace(/class="sm-rm-grid"/g, `stroke="${th.grid}" stroke-width="1"`)
    .replace(/class="sm-rm-month"/g, `fill="${th.muted}" style="font:600 12px system-ui, sans-serif"`)
    .replace(/class="sm-rm-row"/g, `fill="${th.muted}" style="font:500 12.5px system-ui, sans-serif"`)
    .replace(/class="sm-rm-today"/g, `stroke="#f57c00" stroke-width="2" stroke-dasharray="4 4"`)
    .replace(/class="sm-rm-today-t"/g, `fill="#f57c00" text-anchor="middle" style="font:700 11px system-ui, sans-serif"`)
    .replace(/class="sm-rm-none"/g, `fill="${th.muted}" opacity=".7" style="font:italic 500 12px system-ui, sans-serif"`)
    .replace(/class="sm-rm-empty"/g, `fill="${th.muted}" style="font:500 14px system-ui, sans-serif"`);
}

/** Eigenständiges SVG für den Export */
export function standaloneSvg(L: Layout, byId: Map<string, Topic>, th: Theme, nums: Map<string, string>, pad = 40): { svg: string; w: number; h: number } {
  const w = Math.ceil(L.box.w + pad * 2), h = Math.ceil(L.box.h + pad * 2);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${f(L.box.x - pad)} ${f(L.box.y - pad)} ${w} ${h}">${defs()}<rect x="${f(L.box.x - pad)}" y="${f(L.box.y - pad)}" width="${w}" height="${h}" fill="${th.bg}"/>${contentSvg(L, byId, th, null, nums)}</svg>`;
  return { svg, w, h };
}
