/** Protokoll als Zeilen: eine Quelle für das Blatt am Bildschirm und das PDF. */
import { CHECKS, co2Tons, leakDuty, totalCharge, type Answer, type KlimaProtocol, type Run } from "./protocol";
import { dateDe, de } from "./dom";

export const OPEN = "offen";
export interface Part { title: string; rows: [string, string][] }
const n = (v: number | null, unit: string): string => (v === null ? OPEN : `${de(v)} ${unit}`);
const t = (v: string): string => v.trim() || OPEN;
export const ANSWER: Record<Answer, string> = { "": OPEN, ja: "ja", nein: "NEIN", entfaellt: "entfällt" };
const runRows = (name: string, r: Run): [string, string][] => (r.airIn === null && r.airOut === null && r.bar === null ? [] : [
  [`${name}: Luft hinein / heraus`, `${n(r.airIn, "°C")} / ${n(r.airOut, "°C")}${r.airIn !== null && r.airOut !== null ? ` (Unterschied ${de(Math.abs(r.airIn - r.airOut), 1)} K)` : ""}`], [`${name}: Druck am Manometer`, n(r.bar, "bar")]]);
export function leakText(p: KlimaProtocol): string {
  const l = leakDuty(p);
  return !l ? "offen, weil Füllmenge oder GWP fehlt" : l.duty ? `Pflicht, mindestens alle ${l.months} Monate (ohne Leckage-Erkennungssystem)` : `nicht vorgeschrieben (unter ${p.sealed ? 10 : 5} t CO2-Äquivalent)`;
}
export function parts(p: KlimaProtocol): Part[] {
  const vu = p.vacuum.unit === "micron" ? "Micron" : "mbar", tons = co2Tons(p), sum = totalCharge(p), runs = [...runRows("Kühlen", p.cool), ...runRows("Heizen", p.heat)];
  return [
    { title: "Anlage", rows: [["Anlage", t(p.title)], ["Kunde", t(p.customer.name)], ["Adresse", t(p.customer.address)], ["Datum", dateDe(p.date)]] },
    { title: "Geräte", rows: p.units.length ? p.units.map((u): [string, string] => [`${u.role === "aussen" ? "Außengerät" : "Innengerät"}${u.place ? ` ${u.place}` : ""}`, `${u.model.trim() ? "" : "Typ "}${t(u.model)}, Seriennummer ${t(u.serial)}`]) : [["Geräte", OPEN]] },
    { title: "Kältemittel und Leitung", rows: [["Kältemittel", `${t(p.refrigerant)}${p.gwp !== null ? `, GWP ${de(p.gwp)}` : ""}`], ["Ab Werk / nachgefüllt", `${n(p.charge, "kg")} / ${p.added === null ? "nichts eingetragen" : n(p.added, "kg")}`], ["Gesamte Füllmenge", sum === null ? OPEN : `${de(sum, 3)} kg${tons !== null ? ` = ${de(tons, 2)} t CO2-Äquivalent` : ""}`], ["Dichtheitskontrollen", leakText(p)], ["Leitungslänge (einfach)", n(p.length, "m")], ["Leitungsgröße", t(p.size)], ["Höhenunterschied", n(p.rise, "m")]] },
    { title: "Druckprobe", rows: [["Prüfgas", t(p.pressure.gas)], ["Prüfdruck / nach der Wartezeit", `${n(p.pressure.bar, "bar")} / ${n(p.pressure.endBar, "bar")}`], ["Dauer", n(p.pressure.minutes, "Minuten")], ["Leitung dicht", ANSWER[p.pressure.tight]]] },
    { title: "Vakuum", rows: [["Erreicht / nach der Haltezeit", `${n(p.vacuum.value, vu)} / ${n(p.vacuum.endValue, vu)}`], ["Haltezeit", n(p.vacuum.minutes, "Minuten")], ["Vakuum hält", ANSWER[p.vacuum.holds]]] },
    { title: "Probelauf", rows: [["Außentemperatur", n(p.outside, "°C")], ["Stromaufnahme", n(p.amps, "A")], ...(runs.length ? runs : [["Messwerte", OPEN] as [string, string]])] },
    { title: "Geprüft", rows: CHECKS.map((c): [string, string] => [c.text, ANSWER[p.checks[c.id] ?? ""]]) },
    ...(p.note.trim() ? [{ title: "Bemerkung", rows: [["", p.note.trim()] as [string, string]] }] : []),
  ];
}
