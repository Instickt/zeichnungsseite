import { describe, expect, it } from "vitest";
import { applyTicks, cleanTopic, topic } from "../src/struktur/model";
import { assign } from "../src/struktur/person";
import { fortschritt, wo, type TafelDaten, type Termin } from "../src/team/tafel";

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
