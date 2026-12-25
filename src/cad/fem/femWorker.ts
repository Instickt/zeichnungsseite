/// <reference lib="webworker" />
/** Hintergrund-Thread der FEM-Analyse: lädt Rechenkern und Netzgenerator, rechnet, meldet den Fortschritt. Abbrechen = Thread beenden. */
import loeser from "./kern/loeser.mjs";
import netz from "./kern/netz.mjs";
import loeserUrl from "./kern/loeser.wasm?url";
import netzUrl from "./kern/netz.wasm?url";
import { FemFehler, Rechner } from "./rechner";
import type { Frei, KernAuftrag, KernErgebnis } from "./typen";

export type FemMeldung =
  | { type: "fortschritt"; anteil: number; was: string }
  | { type: "zwischen"; ergebnis: KernErgebnis }
  | { type: "fertig"; ergebnis: KernErgebnis }
  | { type: "fehler"; code: string; text: string; frei?: Frei[] };

const post = (m: FemMeldung): void => {
  const puffer: Transferable[] = [];
  if (m.type === "fertig" || m.type === "zwischen") { const sammle = (v: unknown): void => { if (ArrayBuffer.isView(v)) puffer.push(v.buffer as ArrayBuffer); else if (Array.isArray(v)) v.forEach(sammle); else if (v && typeof v === "object") Object.values(v).forEach(sammle); }; sammle(m.ergebnis); }
  (self as DedicatedWorkerGlobalScope).postMessage(m, [...new Set(puffer)]);
};

self.onmessage = async (ev: MessageEvent<KernAuftrag>) => {
  try {
    post({ type: "fortschritt", anteil: 0, was: "Rechenkern wird geladen" });
    const still = { print: () => {}, printErr: () => {} };
    const [l, n] = await Promise.all([loeser({ locateFile: () => loeserUrl, ...still }), netz({ locateFile: () => netzUrl, ...still })]);
    let zuletzt = 0;
    const r = new Rechner({ loeser: l, netz: n }, (anteil, was) => { const t = performance.now(); if (t - zuletzt < 60) return; zuletzt = t; post({ type: "fortschritt", anteil, was }); }, (ergebnis) => post({ type: "zwischen", ergebnis }));
    post({ type: "fertig", ergebnis: r.rechne(ev.data) });
  } catch (e) {
    if (e instanceof FemFehler) post({ type: "fehler", code: e.code, text: e.message, frei: e.frei });
    else post({ type: "fehler", code: /memory|allocation|OOM/i.test(String(e)) ? "speicher" : "unbekannt", text: e instanceof Error ? e.message : String(e) });
  }
};
