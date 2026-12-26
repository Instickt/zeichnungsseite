import { describe, expect, it } from "vitest";
import { mergeEdits } from "../src/struktur/mergeEdits";
import { walk, type StrukturDoc, type Topic } from "../src/struktur/model";

const T = (id: string, children: Topic[] = [], extra: Partial<Topic> = {}): Topic => ({ id, text: id, children, ...extra });
const D = (...c: Topic[]): StrukturDoc => ({ version: 1, title: "r", view: "mindmap", root: T("r", c) });
const copy = (d: StrukturDoc): StrukturDoc => JSON.parse(JSON.stringify(d));
const show = (t: Topic): string => t.children.length ? `${t.text}(${t.children.map(show).join(",")})` : t.text;
const at = (d: StrukturDoc, id: string): Topic => { let f: Topic | null = null; walk(d.root, (t) => { if (t.id === id) f = t; }); return f!; };

describe("gleichzeitige Änderungen an einer Mindmap", () => {
  const base = D(T("a", [T("a1"), T("a2")]), T("b"));
  it("neue Themen von beiden bleiben, jedes an seinem Platz", () => {
    const m = copy(base), t = copy(base); at(m, "a").children.push(T("hier")); m.root.children.push(T("c")); at(t, "a").children.unshift(T("dort"));
    expect(show(mergeEdits(base, m, t).root)).toBe("r(a(dort,a1,a2,hier),b,c)");
  });
  it("verschiedene Angaben am selben Thema kommen zusammen, bei derselben gilt die von hier", () => {
    const m = copy(base), t = copy(base); at(m, "b").text = "neu"; at(t, "b").status = "offen"; at(t, "b").who = "x"; at(m, "a1").text = "hier"; at(t, "a1").text = "dort";
    const r = mergeEdits(base, m, t); expect(at(r, "b")).toMatchObject({ text: "neu", status: "offen", who: "x" }); expect(at(r, "a1").text).toBe("hier");
  });
  it("eine entfernte Angabe bleibt weg", () => {
    const b = copy(base); at(b, "b").who = "x"; const m = copy(b), t = copy(b); delete at(t, "b").who; at(m, "a").text = "A";
    expect(at(mergeEdits(b, m, t), "b").who).toBeUndefined();
  });
  it("Löschen gilt, außer das andere Gerät hat dort gerade gearbeitet", () => {
    const m = copy(base), t = copy(base); m.root.children.splice(0, 1); expect(show(mergeEdits(base, m, t).root)).toBe("r(b)");
    at(t, "a1").children.push(T("neu")); expect(show(mergeEdits(base, m, t).root)).toBe("r(a(a1(neu)),b)");
  });
  it("umhängen auf beiden Seiten macht nie einen Kreis und verliert nichts", () => {
    const m = copy(base), t = copy(base); const a = m.root.children.shift()!; at(m, "b").children.push(a); const b = t.root.children.pop()!; at(t, "a").children.push(b);
    const ids: string[] = []; walk(mergeEdits(base, m, t).root, (x) => ids.push(x.id)); expect(ids.sort()).toEqual(["a", "a1", "a2", "b", "r"]);
  });
  it("Reihenfolge: wer sie geändert hat, bestimmt sie", () => {
    const m = copy(base), t = copy(base); t.root.children.reverse(); expect(show(mergeEdits(base, m, t).root)).toBe("r(b,a(a1,a2))"); expect(show(mergeEdits(base, t, m).root)).toBe("r(b,a(a1,a2))");
  });
  it("zufällige Änderungen: kein Thema doppelt, Neues geht nie verloren", () => {
    let s = 5; const rnd = (n: number) => { s = (s * 48271) % 2147483647; return s % n; };
    for (let i = 0; i < 400; i++) {
      const b = D(); for (let k = 0; k < 8; k++) { const l: Topic[] = []; walk(b.root, (t) => l.push(t)); l[rnd(l.length)].children.push(T(`x${k}`)); }
      const added: string[] = [], edit = (d: StrukturDoc, w: string) => { for (let k = 0; k < 4; k++) { const l: [Topic, Topic | null][] = []; walk(d.root, (t, _n, p) => l.push([t, p])); const [t, p] = l[rnd(l.length)];
        if (rnd(3) === 0 && p) { p.children.splice(p.children.indexOf(t), 1); const inside = new Set<string>(); walk(t, (y) => inside.add(y.id)); const o = l.map((y) => y[0]).filter((y) => !inside.has(y.id)); o[rnd(o.length)].children.push(t); } else { t.children.push(T(`${w}${i}_${k}`)); added.push(`${w}${i}_${k}`); } } return d; };
      const r = mergeEdits(b, edit(copy(b), "m"), edit(copy(b), "t")), ids: string[] = []; walk(r.root, (t) => ids.push(t.id));
      expect(new Set(ids).size).toBe(ids.length); for (const id of [...added, "x0", "x7"]) expect(ids).toContain(id);
    }
  });
});
