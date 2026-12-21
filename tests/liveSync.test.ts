import { describe, expect, it } from "vitest";
import { applyChanges, diffLocal, emptyState, liveEntries, packState, unpackState, type Change } from "../src/live/sync";
import { buildDoc, flattenDoc } from "../src/struktur/liveDoc";
import type { StrukturDoc, Topic } from "../src/struktur/model";
import { allowed, cleanRules } from "../server/live/worker.js";

const T = (id: string, text: string, children: Topic[] = [], extra: Partial<Topic> = {}): Topic => ({ id, text, children, ...extra });
const D = (root: Topic): StrukturDoc => ({ version: 1, title: root.text, view: "mindmap", root });
const texts = (t: Topic): string => `${t.text}${t.children.length ? `(${t.children.map(texts).join(",")})` : ""}`;

/** ein Gerät: Stand + Dokument */
function device(me: string, start: StrukturDoc) {
  const st = emptyState();
  let doc = JSON.parse(JSON.stringify(start)) as StrukturDoc;
  return {
    me, st,
    get doc() { return doc; },
    edit(fn: (d: StrukturDoc) => void): Change[] { fn(doc); return diffLocal(st, flattenDoc(doc), me); },
    receive(ch: Change[]) { applyChanges(st, ch); doc = buildDoc(liveEntries(st), doc.view)!; },
  };
}

describe("Live-Abgleich Mindmap", () => {
  const base = () => D(T("r", "Projekt", [T("a", "Planung"), T("b", "Montage")]));
  function room() {
    const owner = emptyState();
    diffLocal(owner, flattenDoc(base()), "o");
    const snap = packState(owner);
    const mk = (me: string) => { const d = device(me, base()); applyChanges(d.st, unpackState(snap).items.size ? packState(unpackState(snap)).ch : []); return d; };
    return [mk("A"), mk("B"), mk("C")];
  }

  it("zerlegt und baut die Mindmap verlustfrei wieder auf", () => {
    const d = D(T("r", "Projekt", [T("a", "Planung", [T("a1", "Termin", [], { status: "offen", start: "2026-12-01" })], { color: "#ff0000" }), T("b", "Montage")]));
    const back = buildDoc(flattenDoc(d), "mindmap")!;
    expect(back).toEqual(d);
  });
  it("Änderungen von zwei Personen gleichzeitig landen bei allen gleich", () => {
    const [A, B, C] = room();
    const a = A.edit((d) => d.root.children[0].children.push(T("x", "Von A")));
    const b = B.edit((d) => { d.root.children[1].text = "Montage (B)"; d.root.children.push(T("y", "Von B")); });
    // unterschiedliche Reihenfolge beim Empfang
    A.receive(b); B.receive(a); C.receive(b); C.receive(a);
    expect(texts(A.doc.root)).toBe(texts(B.doc.root));
    expect(texts(C.doc.root)).toBe(texts(A.doc.root));
    expect(texts(A.doc.root)).toContain("Von A");
    expect(texts(A.doc.root)).toContain("Montage (B)");
  });
  it("gleiches Thema gleichzeitig umbenannt: alle bekommen denselben Text", () => {
    const [A, B] = room();
    const a = A.edit((d) => { d.root.children[0].text = "A sagt"; });
    const b = B.edit((d) => { d.root.children[0].text = "B sagt"; });
    A.receive(b); B.receive(a);
    expect(A.doc.root.children[0].text).toBe(B.doc.root.children[0].text);
  });
  it("Ast gelöscht, während ein anderer darunter etwas anlegt: nichts geht verloren", () => {
    const [A, B] = room();
    const a = A.edit((d) => { d.root.children.splice(0, 1); });
    const b = B.edit((d) => { d.root.children[0].children.push(T("z", "Neu unter Planung")); });
    A.receive(b); B.receive(a);
    expect(texts(A.doc.root)).toBe(texts(B.doc.root));
    expect(texts(A.doc.root)).toContain("Neu unter Planung");
    expect(texts(A.doc.root)).not.toContain("Planung(");
  });
  it("gegenseitig untereinander gehängt (Kreis): beide Äste bleiben sichtbar", () => {
    const [A, B] = room();
    const a = A.edit((d) => { const b = d.root.children.splice(1, 1)[0]; d.root.children[0].children.push(b); });
    const b = B.edit((d) => { const a = d.root.children.splice(0, 1)[0]; d.root.children[0].children.push(a); });
    A.receive(b); B.receive(a);
    expect(texts(A.doc.root)).toBe(texts(B.doc.root));
    expect(texts(A.doc.root)).toContain("Planung"); expect(texts(A.doc.root)).toContain("Montage");
  });
  it("eingeklappt bleibt persönlich und wird nicht geteilt", () => {
    const [A, B] = room();
    const a = A.edit((d) => { d.root.children[0].collapsed = true; });
    expect(a).toEqual([]);
    B.receive(a);
    expect(B.doc.root.children[0].collapsed).toBeUndefined();
  });
  it("gelöschtes Thema taucht durch alte Nachrichten nicht wieder auf", () => {
    const [A, B] = room();
    const old = A.edit((d) => { d.root.children[1].text = "alt"; });
    const del = B.edit((d) => { d.root.children.splice(1, 1); });
    A.receive(del); B.receive(old);
    expect(texts(A.doc.root)).toBe(texts(B.doc.root));
  });
});

describe("Live-Server Spielregeln", () => {
  const r = cleanRules({});
  it("Grundeinstellung: Bearbeiten-Link ändert, Ansehen-Link nie", () => {
    expect(allowed("edit", "edit", r)).toBe(true);
    expect(allowed("view", "edit", r)).toBe(false);
    expect(allowed("owner", "edit", { ...r, editing: false })).toBe(true);
    expect(allowed("edit", "edit", { ...r, editing: false })).toBe(false);
  });
  it("Chat und Sprechen: alle / nur Bearbeiter / aus", () => {
    expect(allowed("view", "chat", cleanRules({ chat: "bearbeiter" }))).toBe(false);
    expect(allowed("edit", "chat", cleanRules({ chat: "bearbeiter" }))).toBe(true);
    expect(allowed("edit", "voice", cleanRules({ voice: "aus" }))).toBe(false);
    expect(allowed("owner", "voice", cleanRules({ voice: "aus" }))).toBe(true);
    expect(cleanRules({ chat: "quatsch" }).chat).toBe("alle");
  });
});
