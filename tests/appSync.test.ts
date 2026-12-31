import { afterEach, describe, expect, it, vi } from "vitest";
import { apply, collect, compare, createAppSync } from "../src/plan/appSync";
import { checksum } from "../src/plan/appLink";
import { mayPaper, readRights } from "../src/plan/appRights";
import { pack, unpack } from "../src/plan/pack";
import { loadCompany, loadDocs, newDoc, newPos, saveCompany, saveDocs, type SalesDoc } from "../src/plan/sales";
import { emptyEuer, entriesFromInvoices, invoicePaid, loadEuer, saveEuer, setInvoicePaid } from "../src/plan/euer";
import { withoutLink } from "../src/plan/customerPage";
import { emptyPlanProject } from "../src/plan/model";
import { parsePlan, serializePlan } from "../src/plan/storage";

const store = (): Storage => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), clear: () => m.clear(), key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size; } }; };
const firm = (s: Storage) => ({ ...loadCompany(s), name: "Muster Klima", street: "Weg 1", zip: "12345", city: "Musterstadt", taxId: "1" });
const invoice = (s: Storage, subject = "Montage"): SalesDoc => { const d = newDoc("rechnung", firm(s), loadDocs(s), "2026-12-25"); d.subject = subject; d.customer.name = "Familie Sommer"; d.positions = [{ ...newPos(19), title: "Montage", qty: 2, price: 100 }]; return d; };
type R = Parameters<typeof compare>[1][number];

/** Konto im Arbeitsspeicher, wie /api/app im Shop */
function account(konto = "k1", darf?: () => unknown) {
  const papers = new Map<string, R>(); let n = 0; const seen: unknown[][] = [];
  const f = async (_: string, i: RequestInit = {}) => {
    if (i.method !== "POST") return new Response(JSON.stringify({ stand: "da", konto, darf: darf?.(), papiere: [...papers.values()].filter((x) => mayPaper(readRights(darf?.()), x.art)), app: [], kunden: [], firma: null }));
    const b = JSON.parse(String(i.body)), am: Record<string, string> = {}; seen.push(b.papiere);
    for (const x of b.papiere) { if (x.daten === null) papers.delete(x.id); else { am[x.id] = `t${++n}`; papers.set(x.id, { ...structuredClone(x), am: am[x.id] }); } }
    return new Response(JSON.stringify({ stand: "da", am }));
  };
  vi.stubGlobal("fetch", vi.fn(f)); return { papers, seen };
}
afterEach(() => vi.unstubAllGlobals());

describe("Abgleich mit der Betriebs-App", () => {
  it("Prüfsumme hängt nicht an der Reihenfolge der Felder", () => {
    expect(checksum({ a: 1, b: { c: 2, d: undefined } })).toBe(checksum({ b: { c: 2 }, a: 1 }));
    expect(checksum({ a: 1 })).not.toBe(checksum({ a: 2 })); expect(checksum([1, 2])).not.toBe(checksum([2, 1]));
  });
  it("lädt vor dem Verbinden nichts hoch", async () => {
    const s = store(), a = account(); saveDocs([invoice(s)], s);
    const x = createAppSync(s, () => true); await x.sync();
    expect(x.state()).toBe("bereit"); expect(a.seen).toHaveLength(0);
  });
  it("bringt ein Papier auf ein zweites Gerät und Änderungen zurück", async () => {
    const s = store(), t = store(), a = account(); saveCompany(firm(s), s); saveDocs([invoice(s)], s);
    const x = createAppSync(s, () => true), y = createAppSync(t, () => true);
    await x.connect(); expect(x.state()).toBe("gespeichert"); expect(a.papers.size).toBe(2);
    await y.connect(); expect(loadDocs(t)).toEqual(loadDocs(s)); expect(loadCompany(t).name).toBe("Muster Klima");
    const d = loadDocs(t); d[0].subject = "Geändert"; saveDocs(d, t); await y.sync();
    const sent = a.seen.length; await x.sync(); expect(loadDocs(s)[0].subject).toBe("Geändert");
    await x.sync(); expect(a.seen).toHaveLength(sent); // nichts geändert, nichts geschickt
  });
  it("löscht nur, was bewusst gelöscht wurde", async () => {
    const s = store(), a = account(); saveDocs([invoice(s)], s); const x = createAppSync(s, () => true); await x.connect();
    const id = loadDocs(s)[0].id; saveDocs([], s); await x.sync(); expect(loadDocs(s)).toHaveLength(1); // Browserdaten weg: kommt zurück
    saveDocs([], s); x.forget(id); await x.sync(); expect(a.papers.size).toBe(0); expect(loadDocs(s)).toHaveLength(0);
  });
  it("Mitarbeiter: schickt nur, was er darf, nie die Firmendaten, und verliert Papiere ohne Recht", async () => {
    let r: Record<string, unknown> = { plan: "sehen", rechnungen: true };
    const s = store(), a = account("k1", () => r); a.papers.set("firma-1", { id: "firma-1", art: "firma", am: "t0", daten: { ...firm(s), name: "Vom Chef" } });
    saveCompany(firm(s), s); const offer = { ...invoice(s, "Privat"), type: "angebot" as const }; saveDocs([offer, invoice(s)], s);
    const x = createAppSync(s, () => true); await x.connect();
    expect(x.state()).toBe("gespeichert"); expect([...a.papers.values()].map((p) => p.art)).toEqual(["firma", "rechnung"]); expect(loadCompany(s).name).toBe("Vom Chef");
    saveCompany({ ...loadCompany(s), name: "Falsch" }, s); await x.sync(); expect(loadCompany(s).name).toBe("Vom Chef"); expect((a.papers.get("firma-1")!.daten as { name: string }).name).toBe("Vom Chef");
    r = { plan: "sehen", angebote: true }; await x.sync(); expect(loadDocs(s).map((d) => d.subject)).toEqual(["Privat"]); expect(a.papers.size).toBe(3); // Rechnung bleibt im Konto, sein Angebot kommt dazu
  });
  it("Rechte: Fehlendes ist das kleinere Recht, Maß nehmen braucht das Zeichnen", () => {
    expect(readRights(null)).toBeNull(); expect(readRights({})).toEqual({ plan: "nein", aufmass: false, angebote: false, rechnungen: false, euer: false });
    expect(readRights({ plan: "sehen", aufmass: true })!.aufmass).toBe(false); expect(readRights({ plan: "bearbeiten", aufmass: true })!.aufmass).toBe(true);
    expect(mayPaper(null, "eintrag")).toBe(true); expect(mayPaper(readRights({ rechnungen: true }), "eintrag")).toBe(false); expect(mayPaper(readRights({ angebote: true }), "firma")).toBe(true);
  });
  it("mischt nie zwei Konten", async () => {
    const s = store(); account("k1"); saveDocs([invoice(s)], s); const x = createAppSync(s, () => true); await x.connect();
    const b = account("k2"); await x.sync(); expect(x.state()).toBe("bereit"); expect(x.connected()).toBe(false); expect(b.seen).toHaveLength(0);
  });
  it("beide Seiten geändert: das Gerät gilt; im Konto gelöscht: auch hier weg, außer es wurde hier geändert", () => {
    const l = [{ id: "a", art: "rechnung" as const, daten: { v: 2 } }, { id: "b", art: "rechnung" as const, daten: { v: 1 } }, { id: "c", art: "rechnung" as const, daten: { v: 9 } }];
    const p = compare(l, [{ id: "a", art: "rechnung", am: "2", daten: { v: 3 } }], { konto: "k", weg: [], stand: { a: { am: "1", sum: checksum({ v: 1 }) }, b: { am: "1", sum: checksum({ v: 1 }) }, c: { am: "1", sum: checksum({ v: 1 }) } } });
    expect(p.push.map((x) => x.id)).toEqual(["a", "c"]); expect(p.drop).toEqual(["b"]); expect(p.take).toEqual([]);
  });
  it("übernimmt Papiere, ohne andere anzufassen, und behält ein großes Logo auf dem Gerät", () => {
    const s = store(), d = invoice(s), e = invoice(s, "Zweite"); saveDocs([d], s); saveCompany({ ...firm(s), logo: "data:image/png;base64," + "x".repeat(430_000), logoFormat: "PNG" } as never, s);
    const f = collect(s).find((x) => x.art === "firma")!; expect((f.daten as { logo: string }).logo).toBe("");
    apply([{ id: e.id, art: "rechnung", am: "1", daten: e }, { ...f, am: "1" } as R], [], s);
    expect(loadDocs(s).map((x) => x.subject).sort()).toEqual(["Montage", "Zweite"]); expect(loadCompany(s).logo.length).toBeGreaterThan(430_000);
  });
});

describe("Bezahlte Rechnung steht nur in der EÜR", () => {
  it("eintragen, ändern, zurücknehmen", () => {
    const s = store(), d = invoice(s), e = emptyEuer(2026), c = firm(s);
    expect(setInvoicePaid(e, d, c, "2026-12-26")).toBe(true); expect(e.entries).toHaveLength(1); expect(e.entries[0].id).toBe(`eu-r-${d.id}`); expect(invoicePaid(e, d.id)).toBe("2026-12-26");
    setInvoicePaid(e, d, c, ""); expect(e.entries).toHaveLength(1); expect(invoicePaid(e, d.id)).toBe(""); expect(entriesFromInvoices([d], c, e)).toHaveLength(0);
    saveEuer(e, s); expect(loadEuer(2026, s).entries).toHaveLength(1);
  });
});

describe("Plan beim Kunden", () => {
  it("packt den Plan in Stücke und wieder aus", async () => {
    const t = "Leitung äöü €".repeat(9000) + Array.from({ length: 60_000 }, () => Math.random().toString(36).slice(2)).join(""), p = await pack(t);
    expect(p.length).toBeGreaterThan(1); expect(Math.max(...p.map((x) => x.length))).toBeLessThan(480_000); expect(await unpack(p)).toBe(t);
  });
  it("merkt sich die Zuordnung in der Datei, gibt sie beim Teilen aber nicht weiter", () => {
    const id = "11111111-2222-4333-8444-555555555555", p = { ...emptyPlanProject(), appPlan: id };
    expect(parsePlan(serializePlan({ project: p, assets: {} })).project.appPlan).toBe(id);
    expect(parsePlan(serializePlan({ project: { ...p, appPlan: "<b>" }, assets: {} })).project.appPlan).toBeUndefined();
    expect(withoutLink(p).appPlan).toBeUndefined();
  });
});
