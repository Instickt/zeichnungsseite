/**
 * Baugruppenbaum: Bauteile und Unterbaugruppen umbenennen, sortieren, ein-/ausblenden, sperren, isolieren, gruppieren.
 * Am PC auch per Ziehen, Doppelklick und Rechtsklick; auf dem Handy über „⋯“ und „Mehrere“.
 */
import { icon } from "../icons";
import { button, h, type App } from "./app";
import { baseName, dissolveGroup, groupChain, isHidden, isLocked, nodeId, partsIn, placeNode, treeOf, uid, type AsmGroup, type AsmPart, type Constraint, type TreeNode } from "./model";

export interface TreeOps {
  dofText(p: AsmPart): { text: string; cls: string };
  dofLong(p: AsmPart): string;
  remove(ids: string[]): void;
  recall(id: string): void;
  setFixed(id: string, on: boolean): void;
  replace(id: string): void;
  info(id: string): void;
  focus(ids: string[]): void;
  uniqueName(n: string): string;
  /** isolierte Teile (nur Ansicht, wird nicht gespeichert); null = alles */
  isolated(): Set<string> | null;
  isolate(ids: string[] | null): void;
}
type Item = [ic: string, text: string, fn: () => void, danger?: boolean] | null;

export function setupTree(app: App, ops: TreeOps) {
  const closed = new Set<string>();
  let multi = false, menu: HTMLElement | null = null, dragId: string | null = null, wantRename: string | null = null;
  const group = (id: string) => app.doc.groups.find((g) => g.id === id);
  const groupLocked = (g: AsmGroup) => groupChain(app.doc, g.id).some((x) => x.locked);
  const groupHidden = (g: AsmGroup) => groupChain(app.doc, g.id).some((x) => x.hidden);

  /* ---------- Menü ---------- */
  function closeMenu(): void { menu?.remove(); menu = null; }
  function openMenu(title: string, items: Item[], x: number, y: number): void {
    closeMenu();
    const m = h("div", { class: "asm-menu", id: "asm-menu", role: "menu", "aria-label": title }, h("strong", { text: title }));
    for (const it of items) {
      if (!it) { if (m.lastElementChild?.tagName !== "HR") m.append(h("hr")); continue; }
      m.append(button(it[1], () => { closeMenu(); it[2](); }, { role: "menuitem", class: it[3] ? "danger" : "" }, it[0]));
    }
    document.body.append(m);
    if (!document.documentElement.classList.contains("m")) {
      const r = m.getBoundingClientRect();
      m.style.left = `${Math.max(6, Math.min(x, innerWidth - r.width - 6))}px`;
      m.style.top = `${Math.max(6, Math.min(y, innerHeight - r.height - 6))}px`;
    }
    menu = m;
    (m.querySelector("button") as HTMLElement | null)?.focus({ preventScroll: true });
  }
  document.addEventListener("pointerdown", (e) => { if (menu && !menu.contains(e.target as Node)) closeMenu(); }, true);
  document.addEventListener("keydown", (e) => {
    if (!menu) return;
    if (e.key === "Escape") { e.stopPropagation(); closeMenu(); return; }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const b = [...menu.querySelectorAll("button")], i = b.indexOf(document.activeElement as HTMLButtonElement);
    b[(i + (e.key === "ArrowDown" ? 1 : b.length - 1)) % b.length].focus();
  }, true);

  /* ---------- Befehle ---------- */
  const siblings = (id: string): TreeNode[] => {
    const p = app.part(id), g = group(id), up = p ? p.group : g?.parent, l = treeOf(app.doc, up);
    // Normteile ohne Gruppe stehen in einem eigenen Abschnitt
    return up ? l : l.filter((n) => (n.kind === "part" && !!n.part.std) === !!p?.std);
  };
  function step(id: string, d: 1 | -1): void {
    const l = siblings(id), i = l.findIndex((n) => nodeId(n) === id), to = i + d;
    if (to < 0 || to >= l.length) return;
    const before = d < 0 ? nodeId(l[to]) : l[to + 1] ? nodeId(l[to + 1]) : null;
    app.change(() => { placeNode(app.doc, id, app.part(id)?.group ?? group(id)?.parent, before); });
  }
  function setLocked(ids: string[], on: boolean): void {
    app.change(() => { for (const id of ids) { const x = app.part(id) ?? group(id); if (x) x.locked = on || undefined; } });
    app.toast(on ? "Gesperrt: Lage, Name und Form sind vor Änderungen geschützt." : "Entsperrt.");
  }
  function hide(ids: string[], on: boolean): void { app.change(() => { for (const id of ids) { const p = app.part(id), g = group(id); if (p) p.hidden = on; else if (g) g.hidden = on || undefined; } }); }
  /** Teil wieder zeigen, auch wenn eine übergeordnete Gruppe ausgeblendet ist */
  function reveal(p: AsmPart): void { app.change(() => { p.hidden = false; for (const g of groupChain(app.doc, p.group)) g.hidden = undefined; }); }
  function showAll(): void { ops.isolate(null); if (app.doc.parts.some((p) => isHidden(app.doc, p))) app.change(() => { for (const p of app.doc.parts) p.hidden = false; for (const g of app.doc.groups) g.hidden = undefined; }); }
  function makeGroup(ids: string[]): void {
    const ps = ids.map((id) => app.part(id)).filter((p): p is AsmPart => !!p);
    if (!ps.length) return;
    // liegen alle in derselben Ebene, bleibt die neue Gruppe dort
    const parent = ps.every((p) => p.group === ps[0].group) ? ps[0].group : undefined;
    const names = new Set(app.doc.groups.map((g) => g.name));
    let n = 1; while (names.has(`Unterbaugruppe ${n}`)) n++;
    const rigid = !ps.some((p) => p.fixed) && ps.length > 1;
    const g: AsmGroup = { id: uid("g"), name: `Unterbaugruppe ${n}`, parent, rigid: rigid || undefined };
    app.change(() => { const at = treeOf(app.doc, parent).findIndex((x) => ids.includes(nodeId(x))); const next = treeOf(app.doc, parent).slice(at + 1).find((x) => !ids.includes(nodeId(x))); app.doc.groups.push(g); placeNode(app.doc, g.id, parent, next ? nodeId(next) : null); for (const p of ps) placeNode(app.doc, p.id, g.id, null); app.marked.clear(); });
    multi = false;
    app.toast(rigid ? "Unterbaugruppe angelegt. Sie bewegt sich als Ganzes (umschalten über „⋯“)." : "Unterbaugruppe angelegt.");
    wantRename = g.id; app.render();
  }
  /** weitere Instanz: gleiche Geometrie, eigene Lage */
  function copyParts(ps: AsmPart[], into: (p: AsmPart) => string | undefined): Map<string, string> {
    const map = new Map<string, string>();
    let x0 = Infinity, x1 = -Infinity;
    for (const p of ps) { const b = app.viewer.partBox(p.id); if (b) { x0 = Math.min(x0, b.min.x); x1 = Math.max(x1, b.max.x); } }
    const dx = Number.isFinite(x1 - x0) ? x1 - x0 + 10 : 20;
    for (const p of ps) {
      const id = uid("p"); map.set(p.id, id);
      app.doc.parts.push({ ...structuredClone(p), id, name: ops.uniqueName(baseName(p.name)), fixed: false, locked: undefined, hidden: false, group: into(p), ord: p.group ? p.ord : undefined, pose: { q: [...p.pose.q], p: [p.pose.p[0] + dx, p.pose.p[1], p.pose.p[2]] } });
    }
    return map;
  }
  function instance(p: AsmPart): void {
    let id = "";
    app.change(() => { id = copyParts([p], () => p.group).get(p.id)!; });
    app.select(id);
    const n = app.doc.parts.filter((x) => x.geom === p.geom).length;
    app.toast(`Weitere Instanz eingefügt. In der Stückliste steht das Teil jetzt mit Menge ${n}.`);
  }
  function duplicate(g: AsmGroup): void {
    const ps = partsIn(app.doc, g.id), inside = app.doc.groups.filter((x) => groupChain(app.doc, x.id).some((y) => y.id === g.id));
    app.change(() => {
      const gm = new Map(inside.map((x) => [x.id, uid("g")]));
      const names = new Set(app.doc.groups.map((x) => x.name)), base = baseName(g.name); let k = 2; while (names.has(`${base} (${k})`)) k++;
      for (const x of inside) app.doc.groups.push({ ...x, id: gm.get(x.id)!, parent: x === g ? g.parent : gm.get(x.parent!), name: x === g ? `${base} (${k})` : x.name, locked: undefined, ord: x === g ? undefined : x.ord });
      const pm = copyParts(ps, (p) => gm.get(p.group!));
      const cg = new Map<string, string>();
      const inner = app.doc.constraints.filter((c) => pm.has(c.a.part) && pm.has(c.b.part));
      for (const c of inner) {
        if (c.group && !cg.has(c.group)) cg.set(c.group, uid("g"));
        const n: Constraint = { ...structuredClone(c), id: uid("c"), group: c.group && cg.get(c.group) }; n.a.part = pm.get(c.a.part)!; n.b.part = pm.get(c.b.part)!; app.doc.constraints.push(n);
      }
    });
    app.toast(`„${baseName(g.name)}“ noch einmal eingefügt, mit den Abhängigkeiten darin.`);
  }
  function rename(id: string): void {
    const p = app.part(id), g = group(id), x = p ?? g;
    if (!x) return;
    if (p ? isLocked(app.doc, p) : groupLocked(g!)) { app.toast(`„${x.name}“ ist gesperrt. Zum Umbenennen erst entsperren.`, true); return; }
    const span = document.querySelector<HTMLElement>(`#asm-tree [data-node="${id}"] .asm-pname`);
    if (!span) return;
    const inp = h("input", { type: "text", class: "asm-rename", id: "asm-rename", value: x.name, maxlength: "120", "aria-label": "Neuer Name" });
    let done = false;
    const end = (save: boolean) => { if (done) return; done = true; const v = inp.value.trim(); inp.remove(); if (save && v && v !== x.name) app.change(() => { x.name = v; }); else app.render(); };
    inp.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") end(true); if (e.key === "Escape") end(false); });
    inp.addEventListener("blur", () => end(true));
    for (const t of ["click", "dblclick", "pointerdown"]) inp.addEventListener(t, (e) => e.stopPropagation());
    span.replaceWith(inp); inp.focus(); inp.select();
  }
  function moveInto(ids: string[], x: number, y: number): void {
    const own = new Set(ids), opts = app.doc.groups.filter((g) => !groupChain(app.doc, g.id).some((c) => own.has(c.id)));
    const go = (gid: string | undefined) => { app.change(() => { for (const id of ids) placeNode(app.doc, id, gid, null); app.marked.clear(); }); if (gid) closed.delete(gid); };
    openMenu("In Unterbaugruppe", [...opts.map((g): Item => ["subasm", g.name, () => go(g.id)]), null, ["assembly", "Oberste Ebene", () => go(undefined)], ...(app.part(ids[0]) ? [["new", "Neue Unterbaugruppe …", () => makeGroup(ids)] as Item] : [])], x, y);
  }
  function partMenu(p: AsmPart, x: number, y: number): void {
    const lock = isLocked(app.doc, p), l = siblings(p.id), i = l.findIndex((n) => nodeId(n) === p.id), hid = !app.visible(p);
    const items: Item[] = [
      ["focus", "Im Bild zeigen", () => { if (isHidden(app.doc, p)) reveal(p); if (ops.isolated() && !ops.isolated()!.has(p.id)) ops.isolate(null); app.select(p.id); ops.focus([p.id]); }],
      ops.isolated() ? ["isolate", "Alles wieder anzeigen", showAll] : ["isolate", "Isolieren (nur dieses Teil)", () => ops.isolate([p.id])],
      hid && isHidden(app.doc, p) ? ["eye", "Einblenden", () => reveal(p)] : ["eye", "Ausblenden", () => hide([p.id], true)],
      null];
    if (!lock) items.push(["edit", "Umbenennen", () => rename(p.id)], ["swap", "Ersetzen …", () => ops.replace(p.id)]);
    items.push(["copy", "Weitere Instanz einfügen", () => instance(p)], ["bom", "Stücklisten-Angaben …", () => ops.info(p.id)], null);
    if (p.locked) items.push(["unlock", "Entsperren", () => setLocked([p.id], false)]); else if (!lock) items.push(["lock", "Sperren", () => setLocked([p.id], true)]);
    if (!lock) items.push(["pin", p.fixed ? "Fixierung lösen" : "Fixieren", () => ops.setFixed(p.id, !p.fixed)], ["recall", "Zurückholen", () => ops.recall(p.id)]);
    items.push(null, ["subasm", "In Unterbaugruppe …", () => moveInto([p.id], x, y)]);
    if (i > 0) items.push(["up", "Nach oben", () => step(p.id, -1)]);
    if (i < l.length - 1) items.push(["down", "Nach unten", () => step(p.id, 1)]);
    if (!lock) items.push(null, ["delete", "Entfernen", () => ops.remove([p.id]), true]);
    openMenu(p.name, items, x, y);
  }
  function groupMenu(g: AsmGroup, x: number, y: number): void {
    const lock = groupLocked(g), ids = partsIn(app.doc, g.id).map((p) => p.id), l = siblings(g.id), i = l.findIndex((n) => nodeId(n) === g.id);
    const items: Item[] = [
      ["focus", "Im Bild zeigen", () => { if (groupHidden(g)) app.change(() => { for (const c of groupChain(app.doc, g.id)) c.hidden = undefined; }); if (ops.isolated()) ops.isolate(null); ops.focus(ids); }],
      ops.isolated() ? ["isolate", "Alles wieder anzeigen", showAll] : ["isolate", "Isolieren (nur diese Gruppe)", () => ops.isolate(ids)],
      ["eye", g.hidden ? "Einblenden" : "Ausblenden", () => hide([g.id], !g.hidden)], null];
    if (!lock) items.push(["edit", "Umbenennen", () => rename(g.id)], [g.rigid ? "check" : "link", g.rigid ? "Bewegt sich als Ganzes" : "Als Ganzes bewegen", () => {
      app.change(() => { g.rigid = !g.rigid || undefined; });
      app.toast(g.rigid ? "Die Unterbaugruppe bewegt sich jetzt als Ganzes." : "Die Teile bewegen sich jetzt einzeln.");
    }]);
    items.push(["copy", "Noch einmal einfügen", () => duplicate(g)], g.locked ? ["unlock", "Entsperren", () => setLocked([g.id], false)] : ["lock", "Sperren", () => setLocked([g.id], true)], null, ["subasm", "In Unterbaugruppe …", () => moveInto([g.id], x, y)]);
    if (i > 0) items.push(["up", "Nach oben", () => step(g.id, -1)]);
    if (i < l.length - 1) items.push(["down", "Nach unten", () => step(g.id, 1)]);
    if (!lock) items.push(null, ["subasm", "Gruppe auflösen (Teile bleiben)", () => { app.change(() => dissolveGroup(app.doc, g.id)); app.toast("Unterbaugruppe aufgelöst, die Teile bleiben."); }], ["delete", "Mit Teilen entfernen", () => { ops.remove(ids); }, true]);
    openMenu(g.name, items, x, y);
  }

  /* ---------- Zeilen ---------- */
  const act = (ic: string, title: string, fn: (e: MouseEvent) => void, cls = "") => { const b = h("button", { type: "button", class: `asm-eye ${cls}`, title, "aria-label": title }, icon(ic, 14)); b.addEventListener("click", (e) => { e.stopPropagation(); fn(e); }); return b; };
  const at = (e: MouseEvent, li: HTMLElement): [number, number] => { const r = (e.currentTarget as HTMLElement | null)?.getBoundingClientRect?.() ?? li.getBoundingClientRect(); return e.type === "contextmenu" ? [e.clientX, e.clientY] : [r.left, r.bottom + 2]; };
  function wire(li: HTMLElement, id: string, open: (x: number, y: number) => void, isGroup: boolean): void {
    li.dataset.node = id;
    li.append(act("more", "Mehr", (e) => open(...at(e, li)), "asm-more"));
    li.addEventListener("contextmenu", (e) => { e.preventDefault(); e.stopPropagation(); open(e.clientX, e.clientY); });
    li.addEventListener("dblclick", (e) => { e.preventDefault(); rename(id); });
    if (document.documentElement.classList.contains("m")) return;
    li.draggable = true;
    li.addEventListener("dragstart", (e) => { dragId = id; e.stopPropagation(); e.dataTransfer!.effectAllowed = "move"; e.dataTransfer!.setData("text/plain", id); });
    li.addEventListener("dragend", () => { dragId = null; clearDrop(); });
    const where = (e: DragEvent): "before" | "after" | "into" => { const r = li.getBoundingClientRect(), k = (e.clientY - r.top) / r.height; return isGroup && k > 0.25 && (k < 0.75 || !closed.has(id)) ? "into" : k < 0.5 ? "before" : "after"; };
    li.addEventListener("dragover", (e) => { if (!dragId || dragId === id) return; e.preventDefault(); clearDrop(); li.classList.add(`drop-${where(e)}`); });
    li.addEventListener("drop", (e) => {
      if (!dragId || dragId === id) return;
      e.preventDefault(); e.stopPropagation();
      const w = where(e), src = app.marked.has(dragId) ? app.doc.parts.filter((p) => app.marked.has(p.id)).map((p) => p.id) : [dragId], up = app.part(id)?.group ?? group(id)?.parent;
      dragId = null; clearDrop();
      if (src.includes(id)) return;
      const l = treeOf(app.doc, up), next = l[l.findIndex((n) => nodeId(n) === id) + 1];
      let ok = true;
      app.change(() => { for (const s of src) ok = (w === "into" ? placeNode(app.doc, s, id, null) : placeNode(app.doc, s, up, w === "before" ? id : next ? nodeId(next) : null)) && ok; });
      if (!ok) app.toast("Eine Unterbaugruppe kann nicht in sich selbst liegen.", true);
    });
  }
  const clearDrop = () => { for (const x of document.querySelectorAll(".drop-before,.drop-after,.drop-into")) x.classList.remove("drop-before", "drop-after", "drop-into"); };
  function toggleMark(ids: string[]): void { const all = ids.every((id) => app.marked.has(id)); for (const id of ids) if (all) app.marked.delete(id); else app.marked.add(id); app.render(); }

  function partRow(p: AsmPart, depth: number): HTMLElement {
    const dt = ops.dofText(p), hid = !app.visible(p), lock = isLocked(app.doc, p);
    const li = h("li", { class: `asm-part${app.selected === p.id ? " sel" : ""}${app.marked.has(p.id) ? " marked" : ""}${hid ? " hid" : ""}`, "data-part": p.id, title: `${p.name}\n${ops.dofLong(p)}` });
    li.style.setProperty("--d", String(depth));
    if (multi) li.append(h("span", { class: "asm-tick" }, ...(app.marked.has(p.id) ? [icon("check", 13)] : [])));
    const sw = h("span", { class: "asm-swatch" }); sw.style.background = p.color;
    const badge = h("span", { class: `asm-dof ${dt.cls}`, text: dt.text });
    if (p.fixed) badge.prepend(icon("pin", 12));
    li.append(sw, h("span", { class: "asm-pname", text: p.name }));
    if (lock) li.append(h("span", { class: "asm-lock", title: "gesperrt" }, icon("lock", 12)));
    li.append(badge, act("recall", "Zurückholen: zum Nullpunkt holen und gerade ausrichten", () => ops.recall(p.id), "asm-recall-row"),
      act("eye", hid ? "Einblenden" : "Ausblenden", () => { if (isHidden(app.doc, p)) reveal(p); else if (hid) ops.isolate(null); else hide([p.id], true); }));
    wire(li, p.id, (x, y) => partMenu(p, x, y), false);
    li.addEventListener("click", (e) => { if (multi || e.ctrlKey || e.metaKey) { if (!multi && !app.marked.size && app.selected && app.selected !== p.id) app.marked.add(app.selected); toggleMark([p.id]); } else { app.marked.clear(); app.select(p.id); } });
    return li;
  }
  function groupRow(n: TreeNode & { kind: "group" }, depth: number): HTMLElement[] {
    const g = n.group, ids = partsIn(app.doc, g.id).map((p) => p.id), shut = closed.has(g.id), hid = groupHidden(g);
    const li = h("li", { class: `asm-part asm-group${ids.length && ids.every((id) => app.marked.has(id)) ? " marked" : ""}${hid ? " hid" : ""}`, "data-group": g.id, title: g.rigid ? "Unterbaugruppe – bewegt sich als Ganzes" : "Unterbaugruppe" });
    li.style.setProperty("--d", String(depth));
    const tw = act(shut ? "right" : "down", shut ? "Aufklappen" : "Zuklappen", () => { if (shut) closed.delete(g.id); else closed.add(g.id); app.render(); }, "asm-twist");
    tw.setAttribute("aria-expanded", String(!shut));
    li.append(tw, icon("subasm", 15), h("span", { class: "asm-pname", text: g.name }));
    if (groupLocked(g)) li.append(h("span", { class: "asm-lock", title: "gesperrt" }, icon("lock", 12)));
    li.append(h("span", { class: "asm-dof", text: `${ids.length} Teil${ids.length === 1 ? "" : "e"}` }), act("eye", g.hidden ? "Einblenden" : "Ausblenden", () => hide([g.id], !g.hidden)));
    wire(li, g.id, (x, y) => groupMenu(g, x, y), true);
    li.addEventListener("click", (e) => { if (!multi && !e.ctrlKey && !e.metaKey) app.marked.clear(); toggleMark(ids); });
    return [li, ...(shut ? [] : rows(n.children, depth + 1))];
  }
  const rows = (l: TreeNode[], depth: number): HTMLElement[] => l.flatMap((n) => (n.kind === "part" ? [partRow(n.part, depth)] : groupRow(n, depth)));

  /** Kopf und Teile-Abschnitte des Baums */
  function render(t: HTMLElement): void {
    for (const id of [...app.marked]) if (!app.part(id)) app.marked.delete(id);
    const mb = button("Mehrere", () => { multi = !multi; if (!multi) app.marked.clear(); app.render(); }, { id: "asm-multi", class: "asm-multi", "aria-pressed": String(multi), title: "Mehrere Teile wählen (am PC auch Strg + Klick)" });
    t.append(h("div", { class: "asm-tree-head" }, icon("assembly", 16), h("strong", { text: app.doc.title }), ...(app.doc.parts.length > 1 ? [mb] : [])));
    const iso = ops.isolated(), hid = app.doc.parts.filter((p) => isHidden(app.doc, p)).length;
    if (iso || hid) t.append(h("div", { class: "asm-isobar", id: "asm-isobar" }, h("span", { text: iso ? `Isoliert: ${iso.size} Teil${iso.size === 1 ? "" : "e"}` : `${hid} ausgeblendet` }), button("Alle anzeigen", showAll, { id: "asm-show-all" })));
    if (app.marked.size) {
      const ids = [...app.marked], ps = ids.map((id) => app.part(id)!), locked = ps.every((p) => p.locked);
      t.append(h("div", { class: "asm-markbar", id: "asm-markbar" }, h("b", { text: `${ids.length} gewählt` }),
        button("", () => makeGroup(ids), { title: "Zu einer Unterbaugruppe zusammenfassen", "aria-label": "Gruppieren", id: "asm-mk-group" }, "subasm"),
        button("", () => { hide(ids, ps.some((p) => !isHidden(app.doc, p))); }, { title: "Ein-/ausblenden", "aria-label": "Ein- oder ausblenden", id: "asm-mk-hide" }, "eye"),
        button("", () => ops.isolate(ids), { title: "Isolieren: nur diese zeigen", "aria-label": "Isolieren", id: "asm-mk-iso" }, "isolate"),
        button("", () => setLocked(ids, !locked), { title: locked ? "Entsperren" : "Sperren", "aria-label": locked ? "Entsperren" : "Sperren", id: "asm-mk-lock" }, locked ? "unlock" : "lock"),
        button("", () => ops.remove(ids), { title: "Entfernen", "aria-label": "Entfernen", id: "asm-mk-del", class: "danger" }, "delete"),
        button("×", () => { app.marked.clear(); multi = false; app.render(); }, { title: "Auswahl aufheben", "aria-label": "Auswahl aufheben" })));
    }
    const top = treeOf(app.doc), own = top.filter((n) => n.kind === "group" || !n.part.std), std = top.filter((n) => n.kind === "part" && n.part.std);
    const sec = (title: string, id: string, l: TreeNode[]) => { const s = h("section", { class: "asm-tree-sec", id }, h("h3", { text: title })); s.append(h("ul", {}, ...rows(l, 0))); t.append(s); return s; };
    const s1 = sec(`Teile (${app.doc.parts.filter((p) => !p.std || p.group).length})`, "asm-tree-parts", own);
    if (!own.length) s1.append(h("p", { class: "help", text: "Noch keine Teile. „Teile laden“ oder „Beispiel“." }));
    if (std.length) sec(`Normteile (${std.length})`, "asm-tree-std", std);
    if (wantRename) { const id = wantRename; wantRename = null; queueMicrotask(() => rename(id)); }
  }
  return {
    render, rename, closeMenu, makeGroup, instance, duplicate, showAll,
    get multi() { return multi; }, toggleMark,
    endMulti(): boolean { const on = multi || app.marked.size > 0; multi = false; app.marked.clear(); return on; },
    /** wird gerade umbenannt? dann den Baum nicht neu aufbauen */
    get editing() { return document.activeElement?.id === "asm-rename"; },
  };
}
