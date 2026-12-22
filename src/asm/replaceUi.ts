/** Bauteil ersetzen: neues Teil wählen, vorher sehen, welche Abhängigkeiten bleiben, dann austauschen. */
import { Pop, button, field, h, select, type App } from "./app";
import { baseName, CTYPE, isLocked, itemKey, type AsmPart, type Constraint } from "./model";
import { FINISHES, GRADES, KIND_INFO, kindsOf, lengthsOf, sizesOf, stdName, type Size, type StdKind, type StdSpec } from "./normteile";
import { planReplace, refsOf, remap, replacedPose, type ReplacePlan } from "./replace";
import { refLabel } from "./solver";
import type { PartGeom } from "./topo";

interface Next { geom: string; g: PartGeom; name: string; file?: string; std?: StdSpec }

export function setupReplace(app: App, loadStep: (f: File) => Promise<{ key: string; name: string; file: string } | null>) {
  let id: string | null = null, next: Next | null = null, all = false, spec: StdSpec | null = null, source = "", token = 0;
  const pop = new Pop(app.host, "asm-rep-pop", () => { id = null; next = null; token++; app.viewer.setGhosts([]); });
  const file = h("input", { type: "file", id: "asm-rep-file", accept: ".step,.stp,.STEP,.STP", hidden: "" });
  app.host.append(file);
  const others = () => { const p = app.part(id!)!; return [...new Map(app.doc.parts.filter((x) => x.geom !== p.geom).map((x) => [x.geom, x])).values()]; };
  const twins = () => { const p = app.part(id!)!; return app.doc.parts.filter((x) => x.geom === p.geom && !isLocked(app.doc, x)); };
  const targets = (): AsmPart[] => (all ? twins() : [app.part(id!)!]);

  function open(pid: string): void {
    const p = app.part(pid);
    if (!p) return;
    if (isLocked(app.doc, p)) { app.toast(`„${p.name}“ ist gesperrt. Zum Ersetzen erst entsperren.`, true); return; }
    pop.show(`Ersetzen: ${p.name}`);
    id = pid; next = null; all = false; source = ""; spec = p.std ? { ...p.std } : null;
    draw(); app.uncover([pid]);
  }
  async function useStd(): Promise<void> {
    if (!spec) return;
    const s = { ...spec }, my = ++token;
    if (KIND_INFO[s.kind].screw) { const L = lengthsOf(s.kind, s.size); if (!s.length || !L.includes(s.length)) s.length = L.find((l) => l >= (s.length ?? 20)) ?? L[L.length - 1]; } else s.length = undefined;
    spec = s;
    const { key, geom } = await app.busy("Normteil wird erzeugt …", () => app.stdGeom(s));
    if (my !== token || !id) return;
    next = { geom: key, g: geom, name: stdName(s), std: s };
    draw();
  }
  const planFor = (p: AsmPart): ReplacePlan => planReplace(app.geoms.get(p.geom)!, next!.g, refsOf(app.doc.constraints, p.id));
  /** alle betroffenen Teile nacheinander umschreiben */
  function dry(): { cons: Constraint[]; lost: Constraint[]; plans: Map<string, ReplacePlan>; total: number } {
    let cons = app.doc.constraints; const lost: Constraint[] = [], plans = new Map<string, ReplacePlan>(), t = targets(), ids = new Set(t.map((p) => p.id));
    const total = cons.filter((c) => ids.has(c.a.part) || ids.has(c.b.part)).length;
    for (const p of t) { const plan = planFor(p), r = remap(cons, p, plan); plans.set(p.id, plan); cons = r.keep; lost.push(...r.lost); }
    return { cons, lost, plans, total };
  }
  function apply(): void {
    if (!next || !id) return;
    const n = next, r = dry(), t = targets(), old = app.part(id)!, info = app.doc.items[itemKey(old)];
    app.change(() => {
      for (const p of t) {
        const auto = p.std ? baseName(p.name) === stdName(p.std) : baseName(p.name) === baseName(old.name);
        p.pose = replacedPose(p.pose, r.plans.get(p.id)!.shift);
        p.geom = n.geom; p.file = n.file; p.std = n.std ? { ...n.std } : undefined;
        if (auto) { p.name = ""; const base = baseName(n.name); let k = 1, nm = base; while (app.doc.parts.some((x) => x !== p && x.name === nm)) nm = `${base} (${++k})`; p.name = nm; }
      }
      // Teilnummer und Werkstoff gehören zum alten Bauteil: nur der Werkstoff wandert mit, das Gewicht nicht
      if (info && !n.std && !app.doc.items[n.geom]) app.doc.items[n.geom] = { material: info.material, density: info.density };
      app.doc.constraints = r.cons;
    });
    const kept = r.total - r.lost.length;
    pop.close();
    app.toast(`${t.length > 1 ? `${t.length} Teile` : `„${old.name}“`} ersetzt. ${r.total ? `${kept} von ${r.total} Abhängigkeiten übernommen.` : "Die Einbaulage ist geblieben."}`, r.lost.length > 0);
  }
  function draw(): void {
    const p = id ? app.part(id) : null;
    if (!p) return;
    const kids: Node[] = [];
    if (spec) {
      const s = spec, type = KIND_INFO[s.kind].type;
      const up = (x: Partial<StdSpec>) => { spec = { ...s, ...x }; if (!sizesOf(spec.kind).includes(spec.size)) spec.size = "M8"; void useStd(); };
      kids.push(field("Norm", select("asm-rep-kind", kindsOf(type).map((k) => [k, `${KIND_INFO[k].norm} ${KIND_INFO[k].short}`]), s.kind, (v) => up({ kind: v as StdKind }))),
        h("div", { class: "asm-pop-row" }, field("Größe", select("asm-rep-size", sizesOf(s.kind).map((x) => [x, x]), s.size, (v) => up({ size: v as Size }))),
          ...(KIND_INFO[s.kind].screw ? [field("Länge", select("asm-rep-len", lengthsOf(s.kind, s.size).map((l) => [String(l), `${l} mm`]), String(s.length), (v) => up({ length: Number(v) })))] : [])),
        h("div", { class: "asm-pop-row" }, field("Ausführung", select("asm-rep-grade", [["", "ohne Angabe"], ...GRADES[type].map((g) => [g, g] as [string, string])], s.grade ?? "", (v) => up({ grade: v || undefined }))),
          field("Oberfläche", select("asm-rep-finish", [["", "ohne Angabe"], ...FINISHES.map((g) => [g, g] as [string, string])], s.finish ?? "", (v) => up({ finish: v || undefined })))));
    } else {
      const o = others();
      kids.push(field("Ersetzen durch", select("asm-rep-src", [["", "bitte wählen …"], ...o.map((x) => [x.geom, `${baseName(x.name)} (schon in der Baugruppe)`] as [string, string]), ["file", "STEP-Datei laden …"]], source, (v) => {
        if (v === "file") { file.value = ""; file.click(); return; }
        source = v;
        const x = o.find((y) => y.geom === v), g = app.geoms.get(v);
        next = x && g ? { geom: x.geom, g, name: baseName(x.name), file: x.file, std: x.std } : null;
        draw();
      })));
      if (next && source === "file") kids.push(h("p", { class: "asm-pop-note", text: `Neues Teil: ${next.name}` }));
    }
    const tw = twins().length;
    if (tw > 1) kids.push(field("Wo?", select("asm-rep-scope", [["one", "nur dieses Teil"], ["all", `alle ${tw} gleichen Teile`]], all ? "all" : "one", (v) => { all = v === "all"; draw(); })));
    if (next) {
      const r = dry(), kept = r.total - r.lost.length;
      app.viewer.setGhosts(targets().map((x) => ({ geom: next!.g, pose: replacedPose(x.pose, r.plans.get(x.id)!.shift), color: r.lost.length ? "#ffd166" : "#7ee2a0" })));
      kids.push(h("p", { class: r.lost.length ? "asm-pop-warn" : "asm-ok", id: "asm-rep-sum", text: !r.total ? "Das Teil hat keine Abhängigkeiten. Die Einbaulage bleibt." : r.lost.length ? `${kept} von ${r.total} Abhängigkeiten bleiben, ${r.lost.length} ${r.lost.length === 1 ? "geht" : "gehen"} verloren:` : `Alle ${r.total} Abhängigkeiten bleiben erhalten.` }));
      if (r.lost.length) kids.push(h("ul", { class: "asm-rep-lost" }, ...r.lost.slice(0, 5).map((c) => h("li", { text: `${CTYPE[c.type].short}: ${refLabel(app.ctx(), c.a)} ↔ ${refLabel(app.ctx(), c.b)}` }))), h("p", { class: "asm-pop-note", text: "Dafür gibt es am neuen Teil keine passende Fläche oder Kante. Nach dem Ersetzen dort neu verbinden." }));
    } else { app.viewer.setGhosts([]); if (!spec) kids.push(h("p", { class: "asm-pop-note", text: "Das neue Teil kommt an denselben Platz. Passende Flächen, Bohrungen und Kanten übernehmen die Abhängigkeiten." })); else kids.push(h("p", { class: "asm-pop-note", text: "Andere Norm, Größe, Länge oder Ausführung wählen – die Vorschau erscheint am Teil." })); }
    const ok = button("Ersetzen", apply, { class: "primary", id: "asm-rep-ok" });
    ok.disabled = !next;
    kids.push(h("div", { class: "asm-pop-row" }, ok, button("Abbrechen", () => pop.close())));
    pop.body.replaceChildren(...kids);
  }
  file.addEventListener("change", async () => {
    const f = file.files?.[0], my = ++token;
    if (!f || !id) return;
    const r = await loadStep(f);
    if (!r || my !== token || !id) { if (id) draw(); return; }
    source = "file"; next = { geom: r.key, g: app.geoms.get(r.key)!, name: r.name, file: r.file };
    draw();
  });
  return { open, refresh: () => { if (pop.open) { if (id && app.part(id)) draw(); else pop.close(); } } };
}
