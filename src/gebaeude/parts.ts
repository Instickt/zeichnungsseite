/** Fenster „Eigenes Bauteil“: aus 3D-CAD, Baugruppe oder Datei ins Haus holen */
import { ownPartBody } from "../ownPartUi";
import { defOf } from "./catalog";
import { closeWin, openWin, toast } from "./dom";
import { newId } from "./model";
import { S } from "./store";
import type { OwnMesh } from "../ownPart";
let start: ((def: string) => void) | null = null; export const setupParts = (f: (def: string) => void): void => { start = f; };
export function openParts(file?: File): void {
  const got = (m: OwnMesh) => { const same = S.h.parts.find((p) => p.tri === m.tri), id = same?.id ?? newId("b"); if (!same) S.edit((h) => h.parts.push({ id, ...m })); closeWin("gb-part-win"); start?.(`part:${id}`); toast(`„${defOf(S.h, `part:${id}`).name}“ ist da. Jetzt an den Platz klicken.`); };
  openWin("gb-part-win", "Eigenes Bauteil einsetzen", [ownPartBody(got, (t) => toast(t, true), file)], { cls: "gb-win-small" });
}
