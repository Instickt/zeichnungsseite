import { describe, expect, it } from "vitest";
import { BRIDGE, acceptGuest, branchForGuests, carrier, doorOf, guestMay, guestRestore, pushToGuests, tagNew, type Gone } from "../src/struktur/guest";
import { buildDoc, flattenDoc } from "../src/struktur/liveDoc";
import { serialize, topic, find, addChild, remove, type StrukturDoc } from "../src/struktur/model";
import { applyChanges, diffLocal, emptyState, liveEntries, type Change, type Entry, type SyncState } from "../src/live/sync";

const T = (id: string, text: string, ch: ReturnType<typeof topic>[] = []) => ({ ...topic(text, ch), id });
function world() {
  const doc: StrukturDoc = { version: 1, title: "Projekt", view: "mindmap", root: T("r", "Projekt", [T("a", "Geheim", [T("a1", "Preis 100")]), T("b", "Feedback", [T("b1", "Farbe"), T("b2", "Form")])]) };
  const main = emptyState(); diffLocal(main, flattenDoc(doc), "chef");
  const guest = emptyState(); const gone: Gone = new Map();
  const put = (s: SyncState, items: Map<string, Entry | null>, by: string) => { const ch: Change[] = []; for (const [id, e] of items) ch.push([id, e, s.clock + 1 + ch.length, by]); applyChanges(s, ch); return ch.length; };
  const sync = () => {
    const a = put(main, acceptGuest(liveEntries(main), (id) => { const v = main.items.get(id); return !!v && !v.e; }, "b", guest, gone), "chef");
    return a + put(guest, pushToGuests(branchForGuests(liveEntries(main), "b"), guest), BRIDGE);
  };
  const edit = (s: SyncState, by: string, fn: (d: StrukturDoc) => void) => {
    const d = buildDoc(liveEntries(s), "mindmap")!, flat = flattenDoc(d);
    fn(d); if (s === guest) tagNew(d.root, flat, by, by === "g1" ? "Anna" : "Ben");
    diffLocal(s, flattenDoc(d), by);
  };
  const names = (s: SyncState, id: string) => find(buildDoc(liveEntries(s), "mindmap")!.root, id)?.children.map((c) => c.text);
  sync();
  return { main, guest, sync, edit, names };
}

describe("Ast für Gäste", () => {
  it("nur der Ast kommt in den Gast-Raum, nichts vom Rest", () => {
    const w = world();
    expect([...liveEntries(w.guest).keys()].sort()).toEqual(["b", "b1", "b2"]);
    expect(JSON.stringify([...w.guest.items])).not.toMatch(/Geheim|Preis|Projekt/);
    expect(w.sync()).toBe(0);
  });
  it("Punkt vom Gast kommt in die Haupt-Mindmap, mit Namen; Löschen und Rückgängig auch", () => {
    const w = world();
    let id = "";
    w.edit(w.guest, "g1", (d) => { id = addChild(d.root, "b1", "Lieber blau")!.id; });
    w.sync();
    expect(w.names(w.main, "b1")).toEqual(["Lieber blau"]);
    expect((liveEntries(w.main).get(id)!.f as { gast: { n: string } }).gast.n).toBe("Anna");
    expect(w.sync()).toBe(0);
    w.edit(w.guest, "g1", (d) => { find(d.root, id)!.text = "Lieber grün"; }); w.sync();
    expect(w.names(w.main, "b1")).toEqual(["Lieber grün"]);
    w.edit(w.guest, "g1", (d) => { remove(d.root, id); }); w.sync();
    expect(w.names(w.main, "b1")).toEqual([]);
    const back = { ...T(id, "Lieber grün"), gast: { id: "g1", n: "Anna" } };
    w.edit(w.guest, "g1", (d) => { find(d.root, "b1")!.children.push(back); }); w.sync();
    expect(w.names(w.main, "b1")).toEqual(["Lieber grün"]);
  });
  it("fremde Punkte bleiben, auch wenn der Gast sie an der Oberfläche vorbei ändert", () => {
    const w = world(); let mine = "";
    w.edit(w.guest, "g1", (d) => { mine = addChild(d.root, "b", "von Anna")!.id; }); w.sync();
    w.edit(w.guest, "g2", (d) => { remove(d.root, "b1"); find(d.root, "b2")!.text = "gehackt"; remove(d.root, mine); d.root.text = "x"; }); w.sync();
    expect(w.names(w.main, "b")).toEqual(["Farbe", "Form", "von Anna"]);
    expect(w.names(w.guest, "b")).toEqual(["Farbe", "Form", "von Anna"]);
    expect(find(buildDoc(liveEntries(w.guest), "mindmap")!.root, "b")!.text).toBe("Feedback");
  });
  it("eigener Punkt mit fremdem Unterpunkt wird nicht gelöscht", () => {
    const w = world(); let mine = "";
    w.edit(w.guest, "g1", (d) => { mine = addChild(d.root, "b", "von Anna")!.id; }); w.sync();
    w.edit(w.main, "chef", (d) => { addChild(d.root, mine, "Antwort"); }); w.sync();
    w.edit(w.guest, "g1", (d) => { remove(d.root, mine); }); w.sync();
    expect(w.names(w.main, mine)).toEqual(["Antwort"]); expect(w.names(w.guest, mine)).toEqual(["Antwort"]);
  });
  it("Reihenfolge: zwischen zwei Punkten eingefügt bleibt dazwischen", () => {
    const w = world();
    w.edit(w.guest, "g1", (d) => { d.root.children.splice(1, 0, T("n1", "Mitte"), T("n2", "Mitte 2")); }); w.sync();
    expect(w.names(w.main, "b")).toEqual(["Farbe", "Mitte", "Mitte 2", "Form"]);
    expect(w.names(w.guest, "b")).toEqual(["Farbe", "Mitte", "Mitte 2", "Form"]);
  });
  it("in der Haupt-Mindmap gelöscht: beim Gast auch weg und kommt nicht wieder", () => {
    const w = world(); let mine = "";
    w.edit(w.guest, "g1", (d) => { mine = addChild(d.root, "b", "Quatsch")!.id; }); w.sync();
    w.edit(w.main, "chef", (d) => { remove(d.root, mine); });
    w.edit(w.guest, "g1", (d) => { find(d.root, mine)!.text = "Quatsch!"; }); w.sync();
    expect(w.names(w.main, "b")).toEqual(["Farbe", "Form"]); expect(w.names(w.guest, "b")).toEqual(["Farbe", "Form"]);
  });
  it("Kreise, fremde Elternthemen und unbekannte Angaben landen sauber am Ast", () => {
    const w = world();
    applyChanges(w.guest, [["x", { p: "y", o: 0, f: { text: "X", mark: "kaputt", gs: 1, link: "javascript:alert(1)" } }, 50, "g1"], ["y", { p: "x", o: 0, f: { text: "Y" } }, 51, "g1"], ["z", { p: "a1", o: 0, f: { text: "Z" } }, 52, "g1"]]);
    w.sync();
    const m = liveEntries(w.main), f = JSON.stringify([m.get("x"), m.get("y")]);
    expect(f).not.toMatch(/kaputt|javascript|"gs"/);
    expect(w.names(w.main, "a1")).toEqual([]);
    const b = find(buildDoc(m, "mindmap")!.root, "b")!; for (const id of ["x", "y", "z"]) expect(find(b, id)).toBeTruthy();
    expect(w.sync()).toBe(0);
  });
  it("beim Gast: nur eigene Änderungen erlaubt, Rückgängig lässt Fremdes stehen", () => {
    const w = world();
    const d = buildDoc(liveEntries(w.guest), "mindmap")!, old = structuredClone(d), flat = flattenDoc(d);
    addChild(d.root, "b1", "neu"); tagNew(d.root, flat, "g1", "Anna");
    expect(guestMay(flat, flattenDoc(d), "g1")).toBe(true);
    const bad = structuredClone(d); find(bad.root, "b2")!.text = "anders"; expect(guestMay(flat, flattenDoc(bad), "g1")).toBe(false);
    const del = structuredClone(d); remove(del.root, "b2"); expect(guestMay(flat, flattenDoc(del), "g1")).toBe(false);
    d.root.children.push(T("c", "vom Chef"));
    const u = guestRestore(d, old, "g1", "mindmap");
    expect(find(u.root, "b1")!.children).toHaveLength(0); expect(find(u.root, "c")).toBeTruthy();
    expect(serialize(d)).not.toMatch(/gast|"gr"/);
  });
  it("Beiträge trägt immer genau einer ein: der Besitzer, sonst der Erste mit Bearbeiten-Recht", () => {
    const p = (id: string, role: "owner" | "edit" | "view" | "op", perm: { edit?: boolean } | null = null) => ({ id, role, name: id, perm, muted: false });
    const R = { editing: true, chat: "alle", voice: "alle", max: 5 } as const;
    expect(carrier([p("b", "edit"), p("z", "owner"), p("a", "edit")], R)).toBe("z");
    expect(carrier([p("c", "edit"), p("a", "view"), p("b", "edit")], R)).toBe("b");
    expect(carrier([p("a", "edit", { edit: false }), p("b", "op")], R)).toBe("b");
    expect(carrier([p("a", "view")], R)).toBeNull();
    expect(carrier([p("a", "edit")], { ...R, editing: false })).toBeNull();
  });
  it("Zugang zum Mitlesen: nur gültige Angaben, nie beim Gast und nie in Dateien", () => {
    const gs = { r: "raum1234", k: "schluessel", v: "ansehen1" };
    expect(doorOf({ p: null, o: 0, f: { gs } })).toEqual(gs);
    for (const bad of [1, null, { ...gs, r: "../x" }, { r: "raum1234" }]) expect(doorOf({ p: null, o: 0, f: { gs: bad } })).toBeNull();
    const m = new Map<string, Entry>([["b", { p: null, o: 0, f: { text: "B", gs } }]]);
    expect(JSON.stringify([...branchForGuests(m, "b")])).not.toMatch(/ansehen1/);
    expect(serialize(buildDoc(m, "mindmap")!)).not.toMatch(/ansehen1/);
  });
});
