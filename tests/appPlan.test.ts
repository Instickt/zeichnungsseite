import { describe, expect, it } from "vitest";
import { appPlan, appPlanFromHash } from "../src/ansicht/appPlan";
import { has3d } from "../src/ansicht/overview";
import { makeDevice } from "../src/plan/elements";
import { emptyPlanProject } from "../src/plan/model";
import { pack } from "../src/plan/pack";
import { contentBounds } from "../src/plan/planSheet";

const LINK = { token: "a".repeat(32), plan: "11111111-1111-4111-8111-111111111111" };

describe("3D-Ansicht auf der Seite des Kunden in der Betriebs-App", () => {
  it("liest den Link und nichts anderes", () => {
    expect(appPlanFromHash(`#app=${LINK.token}.${LINK.plan}`)).toEqual(LINK);
    for (const h of ["", "#app=", `#app=${LINK.token}`, `#app=${LINK.token}.../x`, `#app=${LINK.token.slice(1)}.${LINK.plan}`]) expect(appPlanFromHash(h)).toBeNull();
  });

  it("setzt die Teile zusammen, zeigt Name und Firma aus der App und lädt nur Neues", async () => {
    const parts = await pack(JSON.stringify({ kind: "x", project: "alt", company: "alt", contact: "", plan: "Büro" })), asked: string[] = [];
    let stand = "f1", status = 200;
    const f = (async (u: string) => { asked.push(u); const i = Number(new URL(u, "https://x").searchParams.get("teil")); return new Response(JSON.stringify({ fassung: stand, name: "Büro oben", firma: "Muster Klima", telefon: "0123", anzahl: parts.length, daten: parts[i] }), { status }); }) as unknown as typeof fetch;
    const a = (await appPlan(LINK, "", f))!;
    expect(a.stand).toBe("f1"); expect(JSON.parse(a.text)).toMatchObject({ project: "Büro oben", company: "Muster Klima", contact: "0123", plan: "Büro" });
    expect(asked).toHaveLength(parts.length); expect(await appPlan(LINK, "f1", f)).toBeNull();
    stand = "f2"; expect((await appPlan(LINK, "f1", f))!.stand).toBe("f2");
    status = 404; await expect(appPlan(LINK, "", f)).rejects.toThrow("weg");
  });

  it("bietet 3D auch bei selbst gezeichneten Wänden an, aber nicht ohne Höhe im Plan", () => {
    const g = emptyPlanProject().pages[0]; expect(has3d(g)).toBe(false);
    g.elements.push({ id: "w", type: "wall", shape: "rect", points: [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 4000 }, { x: 0, y: 4000 }], height: 2800 } as never); expect(has3d(g)).toBe(true);
  });

  it("schneidet ein Gerät am Rand nicht ab, auch gedreht", () => {
    const g = emptyPlanProject().pages[0], d = { ...makeDevice({ x: 1000, y: 500 }, "aussengeraet", "AG 1"), width: 800, depth: 300, rotation: 0 }; g.elements.push(d);
    expect(contentBounds(g, false)).toEqual({ minX: 600, maxX: 1400, minY: 350, maxY: 650 });
    d.rotation = 90; const b = contentBounds(g, false)!; expect(b.minX).toBeCloseTo(850); expect(b.maxY).toBeCloseTo(900);
  });
});
