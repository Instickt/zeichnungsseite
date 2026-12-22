/** Explosionsansicht: gespeicherte Schritte, Positionsnummern, Verbindungslinien und daraus die Montageanleitung. */
import { Pop, button, field, h, numOf, select, type App } from "./app";
import { autoSteps, dirName, stepOffsets, stepPaths } from "./explode";
import { sortedSteps, uid, type ExplodeStep } from "./model";
import { add, dot, fmt, norm, tdir, type V3 } from "./vec";

const DIRS: [string, string, V3][] = [["x", "nach rechts (+X)", [1, 0, 0]], ["-x", "nach links (−X)", [-1, 0, 0]], ["y", "nach hinten (+Y)", [0, 1, 0]], ["-y", "nach vorne (−Y)", [0, -1, 0]], ["z", "nach oben (+Z)", [0, 0, 1]], ["-z", "nach unten (−Z)", [0, 0, -1]]];

export function setupExplode(app: App, posOf: () => Map<string, string>, slider: HTMLInputElement, mountPdf: () => Promise<void>) {
  let t = 0, balloons = false, lines = true, edit: string | null = null, playing = 0;
  const pop = new Pop(app.host, "asm-ex-pop", () => { halt(); edit = null; apply(); app.viewer.fit(); });
  const steps = () => sortedSteps(app.doc);
  const setT = (v: number) => { t = Math.max(0, Math.min(1, v)); slider.value = String(Math.round(t * 100)); const s = document.getElementById("asm-ex-at") as HTMLInputElement | null; if (s) s.value = String(Math.round(t * 1000)); apply(); };

  /** Anzeige an Regler, Schritte und Schalter anpassen */
  function apply(): void {
    const v = app.viewer, st = steps();
    if (st.length) v.setOffsets(stepOffsets(st, t));
    else v.setExplode(t);
    const home = (id: string) => v.homeCenter(id), paths: V3[][] = [];
    if (lines && t > 0) {
      const show = (id: string) => { const p = app.part(id); return !!p && app.visible(p); };
      if (st.length) for (const [id, l] of stepPaths(st, t)) { const c = home(id); if (c && show(id)) paths.push(l.map((x) => add(c, x))); }
      else for (const p of app.doc.parts) { const c = home(p.id), o = v.offsetOf(p.id); if (c && show(p.id) && Math.hypot(...o) > 1) paths.push([c, add(c, o)]); }
    }
    v.setPaths(paths);
    // jede Position einmal beschriften
    const seen = new Set<string>(), pos = posOf(), b: { part: string; text: string }[] = [];
    if (balloons && (t > 0 || pop.open)) for (const p of app.doc.parts) { const n = pos.get(p.id); if (!n || seen.has(n) || !app.visible(p)) continue; seen.add(n); b.push({ part: p.id, text: n }); }
    v.setBalloons(b);
  }
  function halt(): void { cancelAnimationFrame(playing); playing = 0; }
  function play(): void {
    if (playing) { halt(); draw(); return; }
    const n = Math.max(1, steps().length), dur = n * 1100, from = t >= 0.999 ? 0 : t, t0 = performance.now();
    const step = () => { const k = from + (performance.now() - t0) / dur; setT(k); if (k < 1) playing = requestAnimationFrame(step); else { playing = 0; draw(); } };
    playing = requestAnimationFrame(step); draw();
  }
  function open(): void {
    if (!app.doc.parts.length) { app.toast("Erst Teile laden.", true); return; }
    pop.show("Explosionsansicht");
    if (t === 0) setT(1);
    draw(); app.viewer.fit();
  }
  const chosen = (): string[] => { const m = [...app.marked].filter((id) => app.part(id)); return m.length ? m : app.selected ? [app.selected] : []; };
  function addStep(): void {
    const ids = chosen();
    if (!ids.length) { app.toast("Erst Teile auswählen: im Bild antippen oder im Baum mehrere wählen (Strg bzw. „Mehrere“).", true); return; }
    const p = app.part(ids[0])!, dir: V3 = p.std ? tdir(p.pose, [0, 0, 1]) : [0, 0, 1];
    const s: ExplodeStep = { id: uid("s"), name: ids.length === 1 ? p.name : `${ids.length} Teile`, ord: steps().length, parts: ids, dir, dist: 50 };
    app.change(() => { app.doc.steps.push(s); });
    edit = s.id; setT(1); draw();
  }
  const renum = (l: ExplodeStep[]) => app.change(() => { l.forEach((s, i) => { s.ord = i; }); });
  function draw(): void {
    if (!pop.open) return;
    const st = steps(), scroll = pop.body.scrollTop;
    const at = h("input", { type: "range", id: "asm-ex-at", min: "0", max: "1000", value: String(Math.round(t * 1000)), "aria-label": "Explosion" });
    at.addEventListener("input", () => { halt(); setT(Number(at.value) / 1000); });
    const tick = (id: string, text: string, on: boolean, fn: (v: boolean) => void) => { const c = h("input", { type: "checkbox", id }); c.checked = on; c.addEventListener("change", () => { fn(c.checked); apply(); }); return h("label", { class: "toggle" }, c, document.createTextNode(` ${text}`)); };
    const kids: Node[] = [
      h("div", { class: "asm-pop-row asm-ex-play" }, button("", play, { id: "asm-ex-play", title: playing ? "Anhalten" : "Abspielen", "aria-label": playing ? "Anhalten" : "Abspielen" }, playing ? "pause" : "play"), at),
      h("div", { class: "asm-pop-row" }, tick("asm-ex-pos", "Positionsnummern", balloons, (v) => { balloons = v; }), tick("asm-ex-lines", "Verbindungslinien", lines, (v) => { lines = v; })),
    ];
    if (!st.length) kids.push(h("p", { class: "asm-pop-note", text: "Noch keine Schritte gespeichert: Der Regler zieht alles gleichzeitig auseinander. Mit Schritten legst du fest, was wann herauskommt." }));
    else {
      const ol = h("ol", { class: "asm-ex-list", id: "asm-ex-list" });
      st.forEach((s, i) => {
        const li = h("li", { class: edit === s.id ? "on" : "", "data-step": s.id });
        const row = h("div", { class: "asm-ex-row" });
        const nm = button("", () => { edit = edit === s.id ? null : s.id; halt(); setT((i + 1) / st.length); draw(); }, { class: "asm-ex-name", title: "Ansehen und ändern" });
        nm.append(h("b", { text: `${i + 1}` }), h("span", { text: s.name }), h("small", { text: `${s.parts.length} Teil${s.parts.length === 1 ? "" : "e"} · ${fmt(s.dist, 0)} mm ${dirName(s.dir)}` }));
        const mv = (d: number) => { const l = [...st]; l.splice(i, 1); l.splice(i + d, 0, s); renum(l); setT(1); draw(); };
        const up = button("", () => mv(-1), { class: "asm-mini", title: "Früher", "aria-label": "Früher" }, "up"), down = button("", () => mv(1), { class: "asm-mini", title: "Später", "aria-label": "Später" }, "down");
        up.disabled = i === 0; down.disabled = i === st.length - 1;
        row.append(nm, up, down, button("", () => { app.change(() => { app.doc.steps = app.doc.steps.filter((x) => x.id !== s.id); }); if (edit === s.id) edit = null; apply(); draw(); }, { class: "asm-mini", title: "Schritt löschen", "aria-label": "Schritt löschen" }, "delete"));
        li.append(row);
        if (edit === s.id) li.append(form(s, i, st.length));
        ol.append(li);
      });
      kids.push(ol);
    }
    kids.push(h("div", { class: "asm-pop-row" },
      button("Schritt hinzufügen", addStep, { id: "asm-ex-add", title: "Die gewählten Teile in einem neuen Schritt herausziehen" }, "part"),
      button(st.length ? "Neu vorschlagen" : "Schritte vorschlagen", () => { const n = autoSteps(app.doc, app.ctx()); if (!n.length) { app.toast("Hier gibt es nichts auseinanderzuziehen.", true); return; } app.change(() => { app.doc.steps = n; }); edit = null; setT(1); draw(); app.viewer.fit(); app.toast(`${n.length} Schritte vorgeschlagen${st.length ? " – die alten holt „Rückgängig“ zurück" : ""}.`); }, { id: "asm-ex-auto", class: st.length ? "" : "primary" }, "auto-screw")));
    if (st.length) kids.push(h("div", { class: "asm-pop-row" }, button("Montageanleitung (PDF)", () => void mountPdf(), { class: "primary", id: "asm-ex-pdf" }, "report")), h("p", { class: "asm-pop-note", text: "Die Anleitung liest die Schritte rückwärts: Was zuletzt herauskommt, wird zuerst montiert." }));
    pop.body.replaceChildren(...kids);
    pop.body.scrollTop = scroll;
  }
  function form(s: ExplodeStep, i: number, n: number): HTMLElement {
    const box = h("div", { class: "asm-ex-form" });
    const name = h("input", { type: "text", id: "asm-ex-sname", value: s.name, maxlength: "120" });
    name.addEventListener("change", () => { const v = name.value.trim(); if (v) { app.change(() => { s.name = v; }); draw(); } });
    const cur = DIRS.find((d) => dot(d[2], norm(s.dir)) > 0.9999)?.[0] ?? "own", std = s.parts.map((x) => app.part(x)).find((p) => p?.std);
    const opts: [string, string][] = DIRS.map((d) => [d[0], d[1]]);
    if (std) opts.push(["ax", "entlang der Schraubenachse"]);
    if (cur === "own") opts.push(["own", "schräg (wie jetzt)"]);
    const dir = select("asm-ex-dir", opts, cur, (v) => { const d = v === "ax" ? tdir(std!.pose, [0, 0, 1]) : DIRS.find((x) => x[0] === v)?.[2]; if (d) { app.change(() => { s.dir = [...d]; }); setT((i + 1) / n); draw(); } });
    const dist = h("input", { type: "text", id: "asm-ex-dist", inputmode: "decimal", value: fmt(s.dist, 1), autocomplete: "off" });
    const old = s.dist;
    // Vorschau beim Tippen, übernommen erst beim Bestätigen
    dist.addEventListener("input", () => { const v = numOf(dist.value); if (Number.isFinite(v)) { s.dist = v; setT((i + 1) / n); s.dist = old; } });
    dist.addEventListener("change", () => { const v = numOf(dist.value); if (Number.isFinite(v)) { app.change(() => { s.dist = v; }); setT((i + 1) / n); draw(); } });
    const names = s.parts.map((x) => app.part(x)?.name ?? "").filter(Boolean);
    box.append(field("Name", name), field("Richtung", dir), field("Strecke", dist, "mm"), h("p", { class: "asm-pop-note", text: names.slice(0, 6).join(", ") + (names.length > 6 ? ` und ${names.length - 6} weitere` : "") }),
      button("Teile durch Auswahl ersetzen", () => { const ids = chosen(); if (!ids.length) { app.toast("Erst Teile auswählen.", true); return; } app.change(() => { s.parts = ids; }); setT((i + 1) / n); draw(); }, { id: "asm-ex-parts" }));
    return box;
  }
  slider.addEventListener("input", () => { halt(); setT(Number(slider.value) / 100); });
  return {
    open, apply, draw, halt, get isOpen() { return pop.open; },
    /** Teile sind auseinandergezogen (dann kein Ziehen von Teilen) */
    get on() { return t > 0; }, get t() { return t; }, set: setT,
    /** Schritte aufräumen, wenn Teile gelöscht wurden */
    prune(): void { const ids = new Set(app.doc.parts.map((p) => p.id)); if (app.doc.steps.some((s) => s.parts.some((p) => !ids.has(p)))) app.doc.steps = app.doc.steps.map((s) => ({ ...s, parts: s.parts.filter((p) => ids.has(p)) })).filter((s) => s.parts.length); },
    get balloons() { return balloons; },
  };
}
