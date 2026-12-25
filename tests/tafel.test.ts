import { describe, expect, it } from "vitest";
import { applyTicks, cleanTopic, topic } from "../src/struktur/model";
import { assign } from "../src/struktur/person";
import { fortschritt, trageEin, verschiebe, wo, type Aufgabe, type TafelDaten, type Termin } from "../src/team/tafel";

const jonas = { id: "j", name: "Jonas Weber", farbe: "#A9512A" };
describe("Aufgaben an Personen", () => {
  it("macht das Thema zur offenen Aufgabe und merkt sich die Person", () => {
    const t = topic("Rohre legen"); assign(t, jonas);
    expect(t).toMatchObject({ who: "j", owner: "Jonas Weber", status: "offen" });
    expect(cleanTopic(JSON.parse(JSON.stringify(t)))).toMatchObject({ who: "j", owner: "Jonas Weber" });
  });
  it("nimmt einen freien Namen ohne Konto und lässt sich wieder leeren", () => {
    const t = topic("Rohre legen"); assign(t, jonas); assign(t, null, " Herr Vogel ");
    expect(t.owner).toBe("Herr Vogel"); expect(t.who).toBeUndefined();
    assign(t, null); expect(t.owner).toBeUndefined(); expect(t.status).toBe("offen");
  });
});
describe("Haken aus „Mein Betrieb“", () => {
  const map = () => topic("Umbau", [topic("Bad", [], { id: "a", status: "offen" }), topic("Idee", [], { id: "b" })]);
  it("übernimmt neue und kennt danach ihren Stand", () => {
    const m = map(), r = applyTicks(m, { a: { status: "erledigt", am: "2" } }, "1");
    expect(m.children[0].status).toBe("erledigt"); expect(r).toEqual({ changed: true, until: "2" });
  });
  it("wendet alte nicht noch einmal an und macht aus Ideen keine Aufgaben", () => {
    const m = map(); expect(applyTicks(m, { a: { status: "erledigt", am: "1" } }, "1").changed).toBe(false);
    expect(applyTicks(m, { b: { status: "erledigt", am: "2" }, weg: { status: "offen", am: "3" }, a: { status: "kaputt", am: "3" } }, "1").changed).toBe(false);
    expect(m.children[1].status).toBeFalsy();
  });
});
describe("Verschieben auf der Tafel", () => {
  const map = () => topic("Umbau", [topic("Bad", [], { id: "a", status: "offen", start: "2026-12-28", end: "2026-12-29", who: "j", owner: "Jonas Weber" })]);
  it("übernimmt Tage und Person in die Mindmap", () => {
    const m = map(); expect(applyTicks(m, { a: { start: "2027-01-04", ende: "2027-01-05", wer: "x", name: "Mia", am: "2" } }, "1").changed).toBe(true);
    expect(m.children[0]).toMatchObject({ start: "2027-01-04", end: "2027-01-05", who: "x", owner: "Mia", status: "offen" });
  });
  it("leert Tage und Person und lässt Falsches weg", () => {
    const m = map(); applyTicks(m, { a: { start: "", ende: "", wer: "", name: "", am: "2" } }, "1"); const t = m.children[0];
    expect([t.start, t.end, t.who, t.owner]).toEqual([undefined, undefined, undefined, undefined]);
    const n = map(); expect(applyTicks(n, { a: { start: "morgen", ende: "", am: "2" } }, "1").changed).toBe(false); expect(n.children[0].start).toBe("2026-12-28");
  });
  const a = (start: string, ende: string): Aufgabe => ({ id: "a", text: "", ast: 0, status: "offen", start, ende, wer: "", name: "" });
  it("behält beim Verschieben die Dauer, auch über das Jahr", () => {
    expect(verschiebe(a("2026-12-30", "2027-01-02"), 3)).toEqual({ start: "2027-01-02", ende: "2027-01-05" });
    expect(verschiebe(a("", "2026-12-30"), 1)).toEqual({ start: "", ende: "2026-12-31" });
    expect(verschiebe(a("2026-12-10", "2026-12-12"), "2026-12-28")).toEqual({ start: "2026-12-28", ende: "2026-12-30" });
    expect(verschiebe(a("", ""), "2026-12-28")).toEqual({ start: "2026-12-28", ende: "2026-12-28" });
  });
  it("lässt sich zurücknehmen", () => {
    const x = a("2026-12-28", "2026-12-28"), alt = trageEin({ team: [jonas] } as unknown as TafelDaten, x, { wer: "j", start: "2026-12-30", ende: "2026-12-30" });
    expect(x).toMatchObject({ wer: "j", name: "Jonas Weber", start: "2026-12-30" }); expect(alt).toMatchObject({ wer: "", name: "", start: "2026-12-28" });
  });
});
describe("Wo ist wer", () => {
  const t = (x: Partial<Termin>): Termin => ({ id: "1", art: "klima", arbeit: "Wartung", tag: "2026-12-28", bis: "2026-12-28", zeit: "08:00", ende: "10:00", wer: ["j"], fertig: false, kunde: "Familie Sommer", ort: "Beispielort", ...x });
  const d = (...termine: Termin[]): TafelDaten => ({ ich: "m", firma: "", heute: "2026-12-28", team: [jonas], termine, mappen: [] });
  it("sagt nur, was im Kalender steht", () => {
    expect(wo(d(t({})), "j", "09:00").text).toBe("Jetzt: Familie Sommer, Beispielort");
    expect(wo(d(t({})), "j", "07:00").text).toBe("08:00 Uhr: Familie Sommer, Beispielort");
    expect(wo(d(t({})), "j", "12:00").text).toBe("Für heute fertig");
    expect(wo(d(), "j", "12:00").text).toBe("Heute kein Termin");
    expect(wo(d(t({})), "x", "09:00").text).toBe("Heute kein Termin");
  });
  it("zeigt bei Abwesenheit keinen Grund", () => expect(wo(d(t({ art: "frei", arbeit: "" })), "j", "09:00").text).toBe("Heute nicht da"));
  it("zählt erledigte Aufgaben", () => expect(fortschritt({ id: "", name: "", am: "", offen: true, aeste: [], aufgaben: [{ status: "erledigt" }, { status: "offen" }] as never })).toEqual({ fertig: 1, von: 2 }));
});
