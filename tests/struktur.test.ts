import { describe, expect, it } from "vitest";
import { addChild, addSibling, find, fromTemplate, move, numbering, parentOf, parse, parseOutline, progress, remove, serialize, shift, tasksCsv, toOutline, topic, type Topic } from "../src/struktur/model";
import { layout, timeRange } from "../src/struktur/layout";

const sample = (): Topic => topic("Projekt", [
  topic("Planung", [topic("Kühllast", [], { status: "arbeit", start: "2027-01-11", end: "2027-01-22", owner: "Marcel" }), topic("Leitungsplan")]),
  topic("Angebot", [topic("Senden", [], { status: "offen", end: "2027-02-05" })]),
  topic("Montage", [], { status: "erledigt" }),
]);
const byText = (r: Topic, s: string) => { let f: Topic | null = null; const w = (t: Topic) => { if (t.text === s) f = t; t.children.forEach(w); }; w(r); return f!; };

describe("Mindmap & Struktur: Baum", () => {
  it("legt Unter- und Nachbarthemen an und löscht", () => {
    const r = topic("A");
    const b = addChild(r, r.id, "B")!;
    const c = addSibling(r, b.id, "C")!;
    expect(r.children.map((x) => x.text)).toEqual(["B", "C"]);
    expect(remove(r, b.id)).toBe(c.id);
    expect(remove(r, r.id)).toBeNull();
  });
  it("hängt um, aber nie in den eigenen Ast", () => {
    const r = sample();
    const plan = byText(r, "Planung"), kl = byText(r, "Kühllast"), ang = byText(r, "Angebot");
    expect(move(r, plan.id, kl.id)).toBe(false);
    expect(move(r, kl.id, ang.id)).toBe(true);
    expect(parentOf(r, kl.id)?.text).toBe("Angebot");
    expect(shift(r, ang.id, -1)).toBe(true);
    expect(r.children[0].text).toBe("Angebot");
  });
  it("nummeriert wie ein Projektstrukturplan", () => {
    const r = sample();
    const n = numbering(r);
    expect(n.get(byText(r, "Leitungsplan").id)).toBe("1.2");
    expect(n.get(byText(r, "Senden").id)).toBe("2.1");
  });
  it("liest eingerückte Listen mit Aufzählungszeichen und Nummern", () => {
    const top = parseOutline("1. Planung\n  - Kühllast\n  - Geräte\n    Detail\nMontage\n• Übergabe");
    expect(top.map((t) => t.text)).toEqual(["Planung", "Montage", "Übergabe"]);
    expect(top[0].children.map((t) => t.text)).toEqual(["Kühllast", "Geräte"]);
    expect(top[0].children[1].children[0].text).toBe("Detail");
  });
  it("Fortschritt zählt nur echte Aufgaben", () => {
    expect(progress(sample())).toEqual({ done: 1, total: 3 });
  });
  it("Gliederung und CSV lassen Fehlendes leer", () => {
    const r = sample();
    expect(toOutline(r)).toContain("  1.1 Kühllast [in Arbeit, bis 22.01.2027, Marcel]");
    const csv = tasksCsv(r).split("\r\n");
    expect(csv[0]).toBe("Nr.;Aufgabe;Ast;Status;Beginn;Ende;Verantwortlich;Notiz");
    expect(csv).toContain("2.1;Senden;Angebot;offen;;05.02.2027;;");
  });
  it("speichert und lädt verlustfrei und verwirft Unsinn", () => {
    const d = { version: 1 as const, title: "Projekt", view: "roadmap" as const, root: sample() };
    const back = parse(serialize(d));
    expect(back.view).toBe("roadmap");
    expect(byText(back.root, "Kühllast").owner).toBe("Marcel");
    const bad = parse(JSON.stringify({ root: { text: "X", status: "kaputt", start: "morgen", link: "javascript:alert(1)", children: [{ text: "Y" }] }, view: "egal" }));
    expect(bad.view).toBe("mindmap");
    expect(bad.root.status).toBeUndefined();
    expect(bad.root.start).toBeUndefined();
    expect(bad.root.link).toBeUndefined();
    expect(bad.root.children[0].text).toBe("Y");
    expect(() => parse("{}")).toThrow();
  });
  it("Vorlagen enthalten nur Überschriften, keine Termine", () => {
    const f = fromTemplate("fishbone");
    expect(f.root.children.map((c) => c.text)).toEqual(["Mensch", "Maschine", "Material", "Methode", "Messung", "Mitwelt"]);
    const r = fromTemplate("roadmap");
    expect(JSON.stringify(r)).not.toMatch(/start|end|owner|status/);
  });
});

describe("Mindmap & Struktur: Anordnung", () => {
  it("Mindmap: Äste links und rechts, nichts überlappt auf einer Seite", () => {
    const L = layout(sample(), "mindmap");
    const d1 = [...L.nodes.values()].filter((n) => n.depth === 1);
    expect(d1.some((n) => n.x > 0) && d1.some((n) => n.x < 0)).toBe(true);
    const right = [...L.nodes.values()].filter((n) => n.depth >= 1 && n.x > 0).sort((a, b) => a.y - b.y);
    for (const depth of [1, 2]) {
      const col = right.filter((n) => n.depth === depth);
      for (let i = 1; i < col.length; i++) expect(col[i].y - col[i].h / 2).toBeGreaterThanOrEqual(col[i - 1].y + col[i - 1].h / 2 - 0.01);
    }
  });
  it("Strukturplan: Hauptäste in einer Reihe unter dem Hauptthema", () => {
    const L = layout(sample(), "struktur");
    const r = sample();
    const ys = [...L.nodes.values()].filter((n) => n.depth === 1).map((n) => n.y);
    expect(new Set(ys).size).toBe(1);
    expect(ys[0]).toBeGreaterThan(0);
    expect(L.nodes.size).toBe(7);
    expect(r).toBeTruthy();
  });
  it("Roadmap: Balken, Meilenstein, ohne Termin", () => {
    const r = sample();
    const L = layout(r, "roadmap", undefined, new Date(2027, 0, 15));
    expect(L.nodes.get(byText(r, "Kühllast").id)!.kind).toBe("bar");
    expect(L.nodes.get(byText(r, "Senden").id)!.kind).toBe("milestone");
    expect(L.nodes.get(byText(r, "Leitungsplan").id)!.kind).toBe("undated");
    expect(L.nodes.get(byText(r, "Planung").id)!.kind).toBe("lane");
    const bar = L.nodes.get(byText(r, "Kühllast").id)!;
    const ms = L.nodes.get(byText(r, "Senden").id)!;
    expect(ms.x).toBeGreaterThan(bar.x + bar.w / 2); // 05.02. liegt nach dem 22.01.
    expect(L.deco).toContain("heute");
  });
  it("Roadmap ohne Termine erfindet keine – zeigt nur einen Zeitraum ab heute", () => {
    const tr = timeRange(topic("X", [topic("A")]), new Date(2027, 4, 10));
    expect(tr.hasDates).toBe(false);
    expect(new Date(tr.from).getUTCMonth()).toBe(4);
  });
  it("Fischgräte: Kopf rechts, Gräten abwechselnd oben und unten", () => {
    const r = fromTemplate("fishbone").root;
    const L = layout(r, "fishbone");
    const head = L.nodes.get(r.id)!;
    const cats = r.children.map((c) => L.nodes.get(c.id)!);
    expect(cats.every((c) => c.x < head.x)).toBe(true);
    expect(cats.filter((c) => c.y < 0).length).toBe(3);
    expect(cats.filter((c) => c.y > 0).length).toBe(3);
  });
  it("eingeklappte Äste zählen ihre versteckten Themen", () => {
    const r = sample();
    byText(r, "Planung").collapsed = true;
    const L = layout(r, "mindmap");
    expect(L.nodes.has(byText(r, "Kühllast").id)).toBe(false);
    expect(L.nodes.get(byText(r, "Planung").id)!.hiddenKids).toBe(2);
    expect(find(r, byText(r, "Kühllast").id)).toBeTruthy();
  });
});
