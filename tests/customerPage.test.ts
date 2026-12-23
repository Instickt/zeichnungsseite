import { describe, expect, it } from "vitest";
import worker, { CustomerPage as Page } from "../server/live/worker.js";
import { buildOverview, closePage, createPage, emptyCustomer, loadPage, makeAsk, pageFromHash, pageHash, parseCustomer, parseOverview, updatePage, withoutLink } from "../src/plan/customerPage";
import { customerPages } from "../src/plan/customerPayload";
import { customerPlan } from "../src/plan/customerShare";
import { PlanEditor } from "../src/plan/editor";
import { makeDevice, makeNote } from "../src/plan/elements";
import { buildPlan, flattenPlan } from "../src/plan/liveDoc";
import { emptyPlanProject, makePage } from "../src/plan/model";
import { parsePlan, serializePlan } from "../src/plan/storage";
import { makeStep } from "../src/plan/assembly";

/** Server im Arbeitsspeicher */
function server() {
  const pages = new Map<string, { data: Map<string, unknown>; obj: InstanceType<typeof Page> }>();
  const env = { PAGES: { idFromName: (n: string) => n, get: (n: string) => {
    if (!pages.has(n)) { const data = new Map<string, unknown>(); pages.set(n, { data, obj: new Page({ storage: { get: async (k: string) => data.get(k), put: async (k: string, v: unknown) => void data.set(k, v), deleteAll: async () => data.clear(), setAlarm: async () => {}, deleteAlarm: async () => {} } }) }); }
    return { fetch: (u: string, i: RequestInit) => pages.get(n)!.obj.fetch(new Request(u, i)) };
  } } };
  const f = ((u: string, i: RequestInit = {}) => worker.fetch(new Request(u, { method: i.method, body: i.body, headers: { Origin: "https://instickt.github.io" } }), env)) as unknown as typeof fetch;
  return { f, pages, env };
}
const LINK = { id: "a".repeat(16), key: "k".repeat(22), secret: "s".repeat(32), at: "", name: "X" };

describe("Kundenübersicht: Server", () => {
  it("anlegen, ansehen, aktualisieren, abschalten; der Server kennt weder Inhalt noch Codes", async () => {
    const { f, pages } = server(), l = await createPage({ text: "Büro" }, "Büro", f);
    expect(l.id).toHaveLength(16); expect(pageFromHash(pageHash(l))).toEqual({ id: l.id, key: l.key });
    const stored = JSON.stringify([...pages.get(l.id)!.data]); for (const x of ["Büro", l.key, l.secret]) expect(stored).not.toContain(x);
    const a = (await loadPage(l, 0, f))!; expect(a.payload).toEqual({ text: "Büro" }); expect(await loadPage(l, a.at, f)).toBeNull();
    await new Promise((r) => setTimeout(r, 3)); const n = await updatePage(l, { text: "neu" }, f); expect(n.id).toBe(l.id); expect((await loadPage(l, a.at, f))!.payload).toEqual({ text: "neu" });
    await closePage(l, f); await expect(loadPage(l, 0, f)).rejects.toMatchObject({ status: 410 }); expect(pages.get(l.id)!.data.has("page")).toBe(false);
  });
  it("nur mit dem Betriebs-Code änderbar; Unsinn und fremde Seiten werden abgelehnt", async () => {
    const { f, env } = server(), l = await createPage({ text: "a" }, "", f), bad = { ...l, secret: "x".repeat(32) };
    await expect(updatePage(bad, { text: "b" }, f)).rejects.toMatchObject({ status: 403 }); await expect(closePage(bad, f)).rejects.toMatchObject({ status: 403 }); expect((await loadPage(l, 0, f))!.payload).toEqual({ text: "a" });
    await expect(loadPage(LINK, 0, f)).rejects.toMatchObject({ status: 404 });
    const post = async (path: string, body: string, origin = "https://instickt.github.io") => (await worker.fetch(new Request(`https://x${path}`, { method: "POST", body, headers: { Origin: origin } }), env)).status;
    expect(await post("/v", "{}")).toBe(400); expect(await post("/v", "kein json")).toBe(400); expect(await post("/v", "{}", "https://boese.example")).toBe(403); expect(await post(`/v/${l.id}`, JSON.stringify({ secret: l.secret }))).toBe(400); expect(await post("/v", "x".repeat(910000))).toBe(413);
  });
});

describe("Kundenübersicht: Projekt", () => {
  const sample = () => { const p = emptyPlanProject(); p.meta.name = "Halle"; p.assembly.steps.push({ ...makeStep("Rohre", "GEHEIM"), start: "2027-01-01", staff: "GEHEIM", note: "GEHEIM" }); p.customer = { ...emptyCustomer(), asks: [makeAsk("Farbe?")], link: { ...LINK } }; return p; };
  it("bleibt in der Datei, fehlt ohne Eintrag und beim Weitergeben fehlt der Link", () => {
    const p = sample(), back = parsePlan(serializePlan({ project: p, assets: {} })).project; expect(back.customer).toEqual(p.customer);
    expect(parsePlan(serializePlan({ project: emptyPlanProject(), assets: {} })).project).not.toHaveProperty("customer");
    expect(withoutLink(p).customer!.link).toBeNull(); expect(p.customer!.link).not.toBeNull();
    expect(parseCustomer({ asks: "x", link: { id: "../x", key: "k", secret: "s" } })).toBeUndefined();
  });
  it("im Raum: Punkte gemeinsam, Link bleibt beim Ersteller", () => {
    const p = sample(), e = flattenPlan(p, new Map()); expect(JSON.stringify([...e])).not.toContain(LINK.secret); expect(JSON.stringify([...e])).not.toContain(LINK.key);
    expect(buildPlan(e, null)!.customer).toMatchObject({ link: null, asks: [{ text: "Farbe?" }] }); expect(buildPlan(e, p)!.customer!.link).toEqual(p.customer!.link);
  });
  it("Rückgängig nimmt Punkte zurück, vergisst aber den Link nicht", () => {
    const ed = new PlanEditor(emptyPlanProject()); ed.commit("Punkt", (p) => { p.customer = { ...emptyCustomer(), asks: [makeAsk("a")] }; }); ed.setCustomerLink({ ...LINK });
    ed.undo(); expect(ed.project.customer).toMatchObject({ asks: [], link: LINK }); ed.setCustomerLink(null); ed.redo(); expect(ed.project.customer).toMatchObject({ asks: [{ text: "a" }], link: null });
  });
  it("Kunde sieht nur Freigegebenes", () => {
    const p = sample(), o = buildOverview(p); expect(JSON.stringify(o)).not.toContain("GEHEIM"); expect(o.steps).toEqual([{ title: "Rohre", start: "2027-01-01", end: "", done: false }]); expect(parseOverview(JSON.parse(JSON.stringify(o)))).toEqual(o); expect(parseOverview(undefined)).toBeNull();
    p.customer!.show.dates = false; expect(buildOverview(p).steps[0].start).toBe(""); p.customer!.show.steps = false; expect(buildOverview(p).steps).toEqual([]);
  });
  it("Pläne ohne Fotos, Hinweise, Schall und Link", () => {
    const p = sample(), d = makeDevice({ x: 0, y: 0 }, "aussengeraet", "AG"); d.note = "GEHEIM"; d.sound = { lw: 60, distance: 3, place: null, tone: null, zone: null };
    p.pages[0].elements.push(d, { ...makeNote({ x: 0, y: 0 }, { x: 1, y: 1 }), text: "GEHEIM" }); const f = makePage("photo", "Foto"); f.elements.push(makeDevice({ x: 0, y: 0 }, "wandgeraet", "X")); p.pages.push(f, makePage("plan", "leer"));
    const g = customerPages(p); expect(g.map((x) => x.id)).toEqual([p.pages[0].id]); const t = customerPlan(p, g, {}, true, "Halle"); for (const x of ["GEHEIM", "sound", LINK.secret, LINK.id, "Foto"]) expect(t).not.toContain(x);
  });
});
