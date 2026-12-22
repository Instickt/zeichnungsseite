/** Kurzbeschreibung der Körper-Schritte (Drehkörper, Bahnkörper, Übergang, Rippe …) für Baum und Zeichnung. */
import { bodyName, sketchPlaneLabel, TURN_AXIS_LABEL, type Feature3D, type Model3D, type TurnAxis } from "./model3d";

type Txt = (e: string) => string;
const useText = (f: { operation: "add" | "cut"; newBody?: boolean }) => (f.operation === "cut" ? "ausgeschnitten" : f.newBody ? "eigener Körper" : "aufgesetzt");
export function axisText(a: TurnAxis, v: Txt): string {
  return `${TURN_AXIS_LABEL[a.at]}${a.at !== "line" && a.offset.trim() && a.offset.trim() !== "0" ? `, Abstand ${v(a.offset)}` : ""}`;
}
const angleText = (e: string, v: Txt) => `${v(e.trim() || "360")}°`;

/** null = Schrittart mit eigener Beschreibung (Bohrung, Fase, Skizze …) */
export function bodyFeatureText(f: Feature3D, m: Model3D, v: Txt): string | null {
  const nm = (id: string | undefined) => `„${(id && m.features.find((x) => x.id === id)?.name) || "fehlt"}“`;
  switch (f.type) {
    case "revolve": return `${nm(f.profile)} ${angleText(f.angle, v)} gedreht um ${axisText(f.axis, v)}, ${useText(f)}`;
    case "sweep": {
      const p = f.shape === "round" ? `Rundstab Ø${v(f.d)}` : f.shape === "tube" ? `Rohr Ø${v(f.d)} × ${v(f.wall)}` : f.shape === "rect" ? `Rechteck ${v(f.w)} × ${v(f.h)}` : nm(f.profile);
      return `${p} entlang ${nm(f.path)}, ${useText(f)}`;
    }
    case "loft": return `${f.profiles.map(nm).join(" → ") || "Profile fehlen"}${f.ruled ? ", gerade Flächen" : ""}, ${useText(f)}`;
    case "rib": return `${f.kind === "web" ? "Steg" : "Rippe"} aus ${nm(f.line)}, Dicke ${v(f.thickness)}`;
    case "draft": return `${v(f.angle)}° · ${f.faces === "sides" ? "alle Seitenflächen" : `${f.picked?.length ?? 0} angetippte Flächen`} · ${f.neutral === "bottom" ? "Unterseite" : "Oberseite"} maßhaltig${f.outward ? " · nach außen" : ""}`;
    case "mirror": {
      const pl = f.plane === "ref" ? nm(f.planeRef) : f.plane === "face" ? (f.at ? sketchPlaneLabel(f.at) : "Fläche fehlt") : { x: "Mitte links/rechts", y: "Mitte vorn/hinten", z: "Mitte oben/unten" }[f.plane];
      return `${f.scope === "body" ? `ganzer Körper${f.newBody ? " (als eigener Körper)" : ""}` : f.sources.map(nm).join(", ") || "Auswahl fehlt"} · an ${pl}`;
    }
    case "combine": return `„${f.target ? bodyName(m, f.target) : "fehlt"}“ ${{ union: "+", subtract: "−", intersect: "∩" }[f.op]} ${f.tools.map((id) => `„${bodyName(m, id)}“`).join(", ") || "„fehlt“"}`;
    case "pattern": return f.kind === "path" ? `Pfadmuster von ${nm(f.source)}: ${v(f.count)} Stück entlang ${nm(f.path)}${f.dx.trim() ? `, Abstand ${v(f.dx)}` : ", gleichmäßig verteilt"}${f.align ? ", mitgedreht" : ""}` : null;
    case "sketch": return f.profileOnly ? `Vorlage · ${f.planeRef ? `auf ${nm(f.planeRef)}` : sketchPlaneLabel(f)}${!f.planeRef && f.level.trim() && f.level.trim() !== "0" ? ` (Abstand ${v(f.level)})` : ""} · ${f.shapes.length} El.` : null;
    case "base": return f.mode === "sketch" && f.turn ? `Grundskizze ${angleText(f.angle, v)} gedreht um ${axisText(f.turn, v)}` : null;
    default: return null;
  }
}
