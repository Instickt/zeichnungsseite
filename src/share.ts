/**
 * „Teilen“ per Link – für alle Bereiche gleich.
 *
 * Der Link enthält die Datei selbst (komprimiert) hinter „#teilen=“. Was hinter dem # steht, schickt der
 * Browser nie an einen Server: Die Seite liest es nur auf dem Gerät, das den Link öffnet. Wer den Link
 * öffnet, bekommt eine Kopie vom aktuellen Stand – kein gemeinsames Arbeiten.
 */

import { keepInProgram } from "./desktop";
import { openWhatsapp, WA_HINT } from "./whatsapp";
import { STORE, loadShort, shortFromHash, shortLinksOn, storeShort } from "./shortLink";

export const SHARE_KEY = "teilen";
/** Längere Links schneiden Messenger und Mailprogramme oft ab → dann als Datei teilen */
export const MAX_LINK = 60_000;

interface Payload { v: 1; name: string; text: string }

export const toB64Url = (bytes: Uint8Array): string => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
export const fromB64Url = (s: string): Uint8Array => {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
};
async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const res = new Response(new Blob([data as BlobPart]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

/** Datei → Text für den Link (ohne Adresse). */
export async function encodeShare(name: string, text: string): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify({ v: 1, name, text } satisfies Payload));
  return toB64Url(await pipe(json, new CompressionStream("deflate-raw")));
}

/** Text aus dem Link → Datei; null, wenn er beschädigt ist (z. B. abgeschnitten). */
export async function decodeShare(code: string): Promise<{ name: string; text: string } | null> {
  try {
    const raw = await pipe(fromB64Url(code), new DecompressionStream("deflate-raw"));
    const p = JSON.parse(new TextDecoder().decode(raw)) as Payload;
    if (p?.v !== 1 || typeof p.name !== "string" || typeof p.text !== "string") return null;
    return { name: p.name, text: p.text };
  } catch {
    return null;
  }
}

/** Vollständiger Link auf diese Seite. */
export function shareUrl(code: string, loc: { origin: string; pathname: string } = location): string {
  return `${loc.origin}${loc.pathname}#${SHARE_KEY}=${code}`;
}

/** Teil hinter „#teilen=“ der aktuellen Adresse (oder null). */
export function codeFromHash(hash: string): string | null {
  const m = new RegExp(`^#${SHARE_KEY}=([A-Za-z0-9_-]+)$`).exec(hash);
  return m ? m[1] : null;
}


/** Hinweisbild: Stand wandert als Link vom PC aufs Handy (eigene SVG-Animation). */
const ANIM = `<svg class="share-anim" viewBox="0 0 460 130" aria-hidden="true">
  <rect x="20" y="22" width="130" height="80" rx="6" fill="#232833" stroke="#6b7586" stroke-width="2"/>
  <rect x="30" y="32" width="110" height="56" rx="3" fill="#1b2029"/>
  <path d="M46 76 70 52l18 14 22-22 20 18" fill="none" stroke="#f2a91c" stroke-width="3"/>
  <rect x="340" y="14" width="64" height="98" rx="10" fill="#232833" stroke="#6b7586" stroke-width="2"/>
  <rect x="348" y="26" width="48" height="74" rx="3" fill="#1b2029"/>
  <g opacity="0"><animate attributeName="opacity" values="0;0;1;1;0" keyTimes="0;0.55;0.7;0.95;1" dur="4s" repeatCount="indefinite"/>
    <path d="M354 80 364 64l8 6 10-12 8 8" fill="none" stroke="#f2a91c" stroke-width="2.5"/>
    <text x="372" y="94" text-anchor="middle" font-size="9" fill="#9aa6b8">Kopie</text></g>
  <g><animateTransform attributeName="transform" type="translate" values="0 0;0 0;180 0;180 0" keyTimes="0;0.15;0.55;1" dur="4s" repeatCount="indefinite"/>
    <animate attributeName="opacity" values="0;1;1;0;0" keyTimes="0;0.15;0.5;0.6;1" dur="4s" repeatCount="indefinite"/>
    <rect x="150" y="48" width="44" height="26" rx="13" fill="#f2a91c"/>
    <path d="M164 61h16M168 56l-5 5 5 5M176 56l5 5-5 5" fill="none" stroke="#1b1400" stroke-width="2.2"/></g>
  <text x="85" y="116" text-anchor="middle" font-size="11" fill="#9aa6b8">Teilen → Link</text>
  <text x="372" y="124" text-anchor="middle" font-size="11" fill="#9aa6b8">Link antippen</text>
</svg>`;

export interface ShareEnv {
  /** Name des Bereichs im Satz, z. B. „die Mindmap“ */
  what: string;
  /** „Teilen“-Knopf */
  button: HTMLElement;
  /** Datei-Eingabe des Bereichs („Öffnen“) – darüber wird ein empfangener Link geöffnet wie eine Datei */
  fileInput: HTMLInputElement;
  /** aktuelle Arbeit als Datei */
  getFile: () => { name: string; text: string };
  /** eigene Arbeit vorher speichern (wie „Speichern“) */
  save: () => void;
  toast: (text: string, error?: boolean) => void;
  /** erst nach dem Laden der eigenen Arbeit (z. B. aus dem Browser-Speicher) nachfragen */
  ready?: Promise<unknown>;
  /** Zusammenführen statt ersetzen (Mindmap, Baugruppe) – nur angeboten, wenn schon etwas offen ist */
  merge?: {
    /** ist schon eigene Arbeit offen? */
    has: () => boolean;
    /** Knopftext, z. B. „Zusammenführen“ */
    label: string;
    /** ein Satz, was dabei passiert */
    note: string;
    run: (text: string, name: string) => void | Promise<void>;
  };
}

/** Mini-Datei (wenige KB): öffnet einen Link. Zum Verschicken als Anhang, z. B. per WhatsApp – lange Links lassen sich am Handy oft nicht teilen. */
export interface MiniText {
  /** kleine Zeile oben, z. B. „Ihre 3D-Ansicht“ */
  kicker: string;
  /** groß: Projekt bzw. Name */
  title: string;
  /** darunter, z. B. „von Muster Kälte GmbH“ */
  sub: string;
  /** Knopftext */
  button: string;
  /** optional: Firmenlogo als data:-URL */
  logo?: string;
}
const MINI_ART = `<svg viewBox="0 0 220 120" width="220" height="120" aria-hidden="true"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfe6ff"/><stop offset="1" stop-color="#eef6ff"/></linearGradient></defs><rect width="220" height="120" rx="14" fill="url(#g)"/><ellipse cx="110" cy="100" rx="92" ry="14" fill="#a5d68a"/><path d="M60 86 110 62l50 24-50 24z" fill="#8fc46f"/><path d="M60 86V56l50-24v30z" fill="#e8ecf1" stroke="#9aa6b5"/><path d="M110 62V32l50 24v30z" fill="#c9d1db" stroke="#9aa6b5"/><path d="M74 66h20M74 74h20" stroke="#1565c0" stroke-width="3" stroke-linecap="round"/><path d="M118 52l30 14" stroke="#f57c00" stroke-width="3" stroke-linecap="round"/><g fill="#5a9a46"><path d="M28 92l8-26 8 26z"/><path d="M186 94l7-22 7 22z"/></g><g><animateTransform attributeName="transform" type="rotate" values="-6 110 70;6 110 70;-6 110 70" dur="5s" repeatCount="indefinite"/><path d="M168 30a46 30 0 0 1 10 22" fill="none" stroke="#f57c00" stroke-width="2.5" stroke-linecap="round"/><path d="m174 50 4 4 3-6" fill="none" stroke="#f57c00" stroke-width="2.5" stroke-linecap="round"/></g></svg>`;
/**
 * viewer gesetzt (Kundenansicht): Die 3D-Ansicht startet direkt in der Datei – das Programm wird von der
 * Webseite nachgeladen, der Plan steckt in der Datei. Kein Sprung auf eine andere Adresse nötig
 * (WhatsApp & Co. öffnen Anhänge in einem eigenen Fenster, das keine Links aufruft).
 */
export function miniHtml(url: string, t: MiniText, viewer?: { data: string; script: string }): string {
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
  const logo = t.logo && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(t.logo) ? `<img class="logo" src="${t.logo}" alt="">` : "";
  const css = `body.mini{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:linear-gradient(180deg,#f4f8fc,#e6eef7);color:#1f2933;text-align:center}#mini{margin:1rem;padding:1.6rem 1.4rem 1.3rem;max-width:26rem;background:#fff;border-radius:20px;box-shadow:0 10px 40px rgba(30,60,100,.12)}#mini .logo{max-width:150px;max-height:56px;display:block;margin:0 auto .8rem}#mini svg{max-width:100%;height:auto;margin:.2rem 0 .8rem}#mini .k{font-size:.85rem;letter-spacing:.06em;text-transform:uppercase;color:#f57c00;font-weight:700}#mini h1{font-size:1.6rem;margin:.25rem 0 .3rem}#mini p{color:#5b6775;margin:.2rem 0 1.3rem}#mini .go{display:inline-block;padding:.95rem 2rem;border:0;border-radius:999px;background:linear-gradient(135deg,#ffb74d,#f57c00);color:#1d1f23;font:700 1.1rem system-ui,sans-serif;text-decoration:none;box-shadow:0 4px 14px rgba(245,124,0,.35);cursor:pointer}#mini small{display:block;margin-top:1.2rem;color:#8a95a3;font-size:.75rem}#mini .alt{margin-top:1rem;font-size:.8rem;color:#6b7480}#mini .alt a{color:#1565c0}#mini textarea{width:100%;height:3.2rem;font-size:.7rem;margin-top:.4rem;border:1px solid #cfd6de;border-radius:8px}#mini .wait{display:none;color:#5b6775;margin-top:1rem}`;
  const head = `<!doctype html>
<html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${esc(t.kicker)}: ${esc(t.title)}</title><style>${css}</style></head>
<body class="mini"><main id="mini">${logo}${MINI_ART}<div class="k">${esc(t.kicker)}</div><h1>${esc(t.title)}</h1><p>${esc(t.sub)}</p>`;
  if (viewer) {
    const data = viewer.data.replace(/</g, "\\u003c");
    return `${head}
<button type="button" class="go" id="go">${esc(t.button)}</button><div class="wait" id="wait">3D-Ansicht wird geladen …</div>
<div class="alt" id="alt" hidden>Die Ansicht braucht eine Internetverbindung. <a href="${esc(url)}">Im Browser öffnen</a></div><small>erstellt mit bkbCAD X</small></main>
<script type="application/json" id="ansicht-data">${data}</script>
<script>(function(){var started=false;function go(){if(started)return;started=true;document.getElementById("go").style.display="none";document.getElementById("wait").style.display="block";
var s=document.createElement("script");s.src=${JSON.stringify(viewer.script).replace(/</g, "\\u003c")};
s.onload=function(){var m=document.getElementById("mini");if(m)m.remove();document.body.classList.remove("mini");};
s.onerror=function(){started=false;document.getElementById("wait").style.display="none";document.getElementById("go").style.display="";document.getElementById("alt").hidden=false;};
try{if(matchMedia("(max-width: 900px), (pointer: coarse) and (max-width: 1400px)").matches)document.documentElement.classList.add("m");}catch(e){}
document.body.append(s);}
document.getElementById("go").addEventListener("click",go);setTimeout(go,1500);})();</script></body></html>
`;
  }
  return `${head}
<a class="go" id="go" href="${esc(url)}">${esc(t.button)}</a>
<div class="alt">Öffnet sich nichts (z. B. in WhatsApp)? Oben rechts über ⋮ „Im Browser öffnen“ wählen – oder diesen Link kopieren und im Browser einfügen:<textarea readonly onclick="this.select()">${esc(url)}</textarea></div>
<small>erstellt mit bkbCAD X</small></main>
<script>setTimeout(function(){location.href=document.getElementById("go").href},1500)</script></body></html>
`;
}

/** Mini-Datei verschicken (Teilen-Menü am Handy) oder speichern. true = erledigt. */
export async function sendMiniFile(o: { url: string; text: MiniText; viewer?: { data: string; script: string }; fileName: string; toast: (t: string) => void }): Promise<boolean> {
  const file = new File([miniHtml(o.url, o.text, o.viewer)], o.fileName, { type: "text/html" });
  try {
    if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: o.text.title }); return true; }
  } catch (e) { if ((e as Error).name === "AbortError") return false; }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file); a.download = file.name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  o.toast(`„${file.name}“ gespeichert (${Math.max(1, Math.round(file.size / 1024))} KB) – als Anhang verschicken, z. B. per WhatsApp oder Mail.`);
  return true;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (k === "text") e.textContent = v; else e.setAttribute(k, v);
  e.append(...kids);
  return e;
};

export function setupShare(env: ShareEnv): { open: () => Promise<void> } {
  /* ---------- Teilen: nur noch kurzer Link ---------- */
  const dlg = el("dialog", { class: "share-dlg", id: "share-dlg", "aria-labelledby": "share-title" });
  document.body.append(dlg);
  const close = () => dlg.close();
  dlg.addEventListener("click", (e) => { if (e.target === dlg) close(); });

  async function open(): Promise<void> {
    const f = env.getFile();
    dlg.replaceChildren();
    dlg.append(el("h3", { id: "share-title", text: "Teilen" }));
    const art = el("div");
    art.innerHTML = ANIM;
    dlg.append(art.firstElementChild!);
    dlg.append(el("p", { class: "share-lead", text: "Erstelle einen kurzen Link und schick ihn z. B. per WhatsApp oder Mail. Wer ihn antippt, sieht erst eine Vorschau und bekommt nach dem Bestätigen eine eigene Kopie vom aktuellen Stand – ihr arbeitet nicht gleichzeitig darin." }));
    const actions = el("div", { class: "share-actions" });
    const x = el("button", { type: "button", id: "share-close", text: "Schließen" });
    x.addEventListener("click", close);
    if (!shortLinksOn()) {
      dlg.append(el("p", { class: "share-warn", id: "share-off", text: "Kurze Links sind gerade abgeschaltet." }));
    } else {
      const mk = el("button", { type: "button", class: "primary", id: "share-short", text: "Kurzen Link erstellen" });
      const note = el("p", { class: "share-note", id: "share-short-note", text: `Der Stand wird auf deinem Gerät verschlüsselt und nur verschlüsselt auf ${STORE.name} abgelegt. Der Schlüssel steht allein im Link – auf dem Server liegt nur Datensalat.` });
      mk.addEventListener("click", async () => {
        mk.disabled = true; mk.textContent = "Wird erstellt …";
        try {
          const code = await encodeShare(f.name, f.text);
          const s = await storeShort(code);
          const url = `${location.origin}${location.pathname}#k=${s}`;
          dlg.querySelector("#share-short-err")?.remove();
          const field = el("input", { id: "share-link", type: "text", readonly: "", "aria-label": "Kurzer Link" });
          field.value = url;
          field.addEventListener("focus", () => field.select());
          const row = el("div", { class: "share-actions" });
          const copy = el("button", { type: "button", class: "primary", id: "share-copy", text: "Kurzen Link kopieren" });
          copy.addEventListener("click", async () => {
            try { await navigator.clipboard.writeText(url); env.toast("Kurzer Link kopiert – jetzt z. B. in WhatsApp oder eine Mail einfügen."); close(); }
            catch { field.focus(); field.select(); env.toast("Kopieren ging nicht automatisch – der Link ist markiert, bitte mit Strg+C kopieren.", true); }
          });
          const wa = el("button", { type: "button", id: "share-wa", text: "WhatsApp" });
          wa.addEventListener("click", () => { openWhatsapp(url, true); env.toast(WA_HINT); });
          row.append(copy, wa);
          if (typeof navigator.share === "function") {
            const sh = el("button", { type: "button", id: "share-send", text: "Senden an …" });
            sh.addEventListener("click", async () => { try { await navigator.share({ title: f.name, url }); close(); } catch { /* abgebrochen */ } });
            row.append(sh);
          }
          mk.replaceWith(field, row);
        } catch (e) {
          mk.disabled = false; mk.textContent = "Nochmal versuchen";
          let er = dlg.querySelector<HTMLElement>("#share-short-err");
          if (!er) { er = el("p", { class: "share-warn", id: "share-short-err" }); mk.after(er); }
          const m = (e as Error).message || String(e);
          er.textContent = /\(413\)/.test(m)
            ? `Für einen Link ist ${env.what} zu groß (meist wegen eingefügter Bilder oder Teile).`
            : `Kurzer Link ging nicht. Grund: ${/fetch|network|Load failed/i.test(m) ? "Der Server ist gerade nicht erreichbar" : m}. Bitte gleich nochmal versuchen.`;
        }
      });
      dlg.append(mk, note);
    }
    actions.append(x);
    dlg.append(actions);
    if (!dlg.open) dlg.showModal();
  }
  env.button.addEventListener("click", () => void open());
  keepInProgram(env);

  /* ---------- Empfangen: erst Vorschau, dann bestätigen ---------- */
  void (async () => {
    const long = codeFromHash(location.hash);
    const short = shortFromHash(location.hash);
    if (!long && !short) return;
    // Adresse gleich aufräumen: Neuladen soll nicht nochmal fragen
    history.replaceState(null, "", location.pathname + location.search);
    let code = long;
    if (!code && short) {
      try { code = await loadShort(short); }
      catch (e) {
        await env.ready?.catch(() => {});
        env.toast((e as Error).message === "gone" ? "Dieser geteilte Link ist nicht mehr vorhanden. Bitte einen neuen schicken lassen." : "Der geteilte Link kann gerade nicht geladen werden (keine Verbindung?). Bitte später nochmal antippen.", true);
        return;
      }
    }
    const f = code ? await decodeShare(code) : null;
    if (!f) { env.toast("Der geteilte Link ist unvollständig oder beschädigt (vielleicht beim Kopieren abgeschnitten). Bitte nochmal schicken lassen.", true); return; }
    await env.ready?.catch(() => {});
    const canMerge = !!env.merge && env.merge.has();
    const rd = el("dialog", { class: "share-dlg", id: "share-in", "aria-labelledby": "share-in-title" });
    rd.append(
      el("h3", { id: "share-in-title", text: "Geteilten Stand ansehen?" }),
      el("p", { class: "share-lead" }, "Dir wurde eine Kopie geschickt: ", el("b", { id: "share-in-name", text: `„${f.name}“` }), "."),
      el("p", { class: "share-note", text: "Du siehst zuerst eine Vorschau. Erst mit „Übernehmen“ wird sie wirklich gesetzt – bei „Abbrechen“ bleibt alles wie gehabt." }),
    );
    if (canMerge) rd.append(el("p", { class: "share-note", id: "share-in-merge-note", text: env.merge!.note }));
    const actions = el("div", { class: "share-actions" });
    const closeIn = () => { rd.close(); rd.remove(); };
    if (canMerge) {
      const mg = el("button", { type: "button", class: "primary", id: "share-in-merge", text: `Vorschau: ${env.merge!.label} (empfohlen)` });
      mg.addEventListener("click", () => { closeIn(); void preview(f, "merge"); });
      actions.append(mg);
    }
    const ok = el("button", { type: "button", class: canMerge ? "" : "primary", id: "share-in-open", text: canMerge ? "Vorschau: Ersetzen" : "Vorschau ansehen" });
    const no = el("button", { type: "button", id: "share-in-cancel", text: "Nicht öffnen" });
    actions.append(ok, no);
    rd.append(actions);
    document.body.append(rd);
    no.addEventListener("click", closeIn);
    ok.addEventListener("click", () => { closeIn(); void preview(f, "replace"); });
    // Startfenster beim ersten Besuch (z. B. „Womit möchtest du starten?“) tritt hinter die Rückfrage zurück
    for (const d of document.querySelectorAll<HTMLDialogElement>("dialog[open]")) d.close();
    rd.showModal();
  })();

  /** wie „Öffnen“ mit einer Datei – gleicher Weg, gleiche Prüfungen */
  function openText(name: string, text: string): void {
    const dt = new DataTransfer();
    dt.items.add(new File([text], name, { type: "application/json" }));
    env.fileInput.files = dt.files;
    env.fileInput.dispatchEvent(new Event("change", { bubbles: true }));
  }

  /** geteilten Stand zur Probe setzen; Leiste oben: Übernehmen oder Verwerfen (bisheriger Stand zurück) */
  async function preview(f: { name: string; text: string }, how: "merge" | "replace"): Promise<void> {
    const before = env.getFile();
    // Vorschau-Zustand: Neues wird (wie überall im Programm) gelb gezeigt, bis übernommen oder verworfen
    document.body.classList.add("share-previewing");
    const finish = () => { document.body.classList.remove("share-previewing"); window.dispatchEvent(new Event("share-preview-end")); };
    try {
      if (how === "merge") await env.merge!.run(f.text, f.name);
      else openText(f.name, f.text);
    } catch (e) { finish(); env.toast(`Vorschau ging nicht: ${(e as Error).message}`, true); return; }
    document.getElementById("share-preview")?.remove();
    document.getElementById("share-preview-tint")?.remove();
    const bar = el("div", { class: "share-preview", id: "share-preview", role: "region", "aria-label": "Vorschau" });
    const take = el("button", { type: "button", class: "primary", id: "share-preview-ok", text: "Übernehmen" });
    const drop = el("button", { type: "button", id: "share-preview-drop", text: "Abbrechen" });
    bar.append(
      el("span", { class: "share-preview-txt" }, el("b", { text: "Vorschau" }), ` – ${how === "merge" ? `das Gelbe kommt aus „${f.name}“ dazu` : `„${f.name}“`}. Übernehmen?`),
      take, drop,
    );
    document.body.append(bar);
    // Ersetzen: alles ist neu → ganze Arbeitsfläche gelblich. Zusammenführen: nur das Neue ist gelb (im Bereich selbst).
    const tint = el("div", { class: "share-preview-tint", id: "share-preview-tint", "aria-hidden": "true" });
    if (how === "replace") document.body.append(tint);
    const place = () => {
      const ws = document.getElementById("ws3d");
      const t = ws && !ws.hidden && ws.offsetParent ? ws : document.querySelector("main") ?? document.body;
      const r = t.getBoundingClientRect();
      Object.assign(tint.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${Math.min(r.height, innerHeight - r.top)}px` });
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(document.body);
    window.addEventListener("resize", place);
    const timer = window.setInterval(place, 500);
    const endTint = () => { finish(); ro.disconnect(); window.removeEventListener("resize", place); clearInterval(timer); tint.remove(); };
    take.addEventListener("click", () => { endTint(); bar.remove(); env.toast(how === "merge" ? "Zusammengeführt und übernommen." : `„${f.name}“ übernommen.`); });
    drop.addEventListener("click", () => { endTint(); bar.remove(); openText(before.name, before.text); env.toast("Abgebrochen – alles ist wie vorher."); });
  }
  return { open };
}
