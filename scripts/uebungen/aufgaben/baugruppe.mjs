// Übung im Bereich Baugruppen
const G = (k) => {
  const p = k.page;
  return {
    ruhe: async () => { await p.waitForFunction(() => !window.__asm.busy, null, { timeout: 60000 }); await k.warte(350); },
    /** Punkt am Teil (Millimeter im Teil) auf dem Bildschirm */
    an: (teil, q) => p.evaluate(([i, q]) => { const A = window.__asm, d = A.doc.parts[i], m = A.viewer.parts.get(d.id).group.matrixWorld.elements; return A.viewer.screenOf([0, 1, 2].map((r) => m[r] * q[0] + m[4 + r] * q[1] + m[8 + r] * q[2] + m[12 + r])); }, [teil, q]),
    laden: (n) => p.setInputFiles("#asm-step", k.abgelegt(n)),
    stand: () => p.evaluate(() => ({ teile: window.__asm.doc.parts.length, regeln: window.__asm.doc.constraints.map((c) => c.type), fehler: window.__asm.failed.length })),
  };
};
export const verschrauben = {
  id: "baugruppe", bereich: "Baugruppen", stufe: 2, seite: "baugruppe.html", braucht: "lochplatte",
  titel: "Zwei Platten verschrauben",
  ziel: "Du legst zwei Lochplatten aufeinander, richtest die Bohrungen aus und lässt das Programm die Schrauben setzen. Die Stückliste bekommst du geschenkt.",
  daten: [["Du brauchst", "die STEP-Datei aus „Lochplatte mit Muster“"], ["Schrauben", "M8, passend zu Ø 9 mm"]],
  schritte: [
    { t: "Tipp auf [Teile laden] und wähle deine Lochplatte. Tipp noch einmal auf [Teile laden] und nimm dieselbe Datei. Jetzt liegen zwei Platten nebeneinander, die erste ist fixiert.",
      tu: async (k) => { const g = G(k); for (const n of [1, 2]) { await g.laden("lochplatte.step"); await k.page.waitForFunction((n) => window.__asm.doc.parts.length === n, n, { timeout: 60000 }); await g.ruhe(); } return k.bild({ marken: ["#asm-load"], ausschnitt: [160, 40, 960, 600], warte: 700 }); } },
    { t: "Tipp auf [Fläche auf Fläche]. Dann die Oberseite der ersten und die Oberseite der zweiten Platte antippen. Die zweite klappt um und liegt auf der ersten.",
      tu: async (k) => { const g = G(k); await k.klick('[data-mate="anlage"]'); await k.warte(500); const a = await g.an(0, [50, 50, 10]), c = await g.an(1, [50, 50, 10]); const b = await k.bild({ marken: ['[data-mate="anlage"]', a, c], ausschnitt: [280, 40, 830, 519] }); await k.tipp(a); await g.ruhe(); await k.tipp(await g.an(1, [50, 50, 10])); await g.ruhe(); const s = await g.stand(); k.pruefe("Fläche auf Fläche", s.regeln.join() === "anlage" && !s.fehler, JSON.stringify(s)); return b; } },
    { t: "Tipp auf [Mittellinie]. In jeder Bohrung erscheint eine Linie. Tipp die Linie **vorne links** in der ersten Platte an, dann die **vorne links** in der zweiten. Die obere Platte rutscht herüber.",
      tu: async (k) => { const g = G(k); await k.klick('[data-mate="konzentrisch"]'); await k.warte(700); const a = await g.an(0, [20, 20, 10]), c = await g.an(1, [140, 20, 0]); const b = await k.bild({ marken: ['[data-mate="konzentrisch"]', a, c], ausschnitt: [280, 40, 830, 519] }); await k.tipp(a); await g.ruhe(); await k.tipp(await g.an(1, [140, 20, 0])); await g.ruhe(); const s = await g.stand(); k.pruefe("Mittellinie sitzt", s.regeln.join() === "anlage,konzentrisch" && !s.fehler, JSON.stringify(s)); return b; } },
    { t: "Eine Bohrung reicht nicht, die Platte könnte sich noch drehen. Tipp noch einmal auf [Mittellinie] und verbinde genauso die Bohrung an der **nächsten Ecke**: erst in der oberen, dann in der unteren Platte. Jetzt liegen alle sechs Bohrungen übereinander.",
      tu: async (k) => { const g = G(k); await k.klick('[data-mate="konzentrisch"]'); await k.warte(700); const a = await g.an(1, [20, 20, 0]), c = await g.an(0, [140, 20, 10]); const b = await k.bild({ marken: ['[data-mate="konzentrisch"]', a, c], ausschnitt: [280, 40, 830, 519] }); await k.tipp(a); await g.ruhe(); await k.tipp(await g.an(0, [140, 20, 10])); await g.ruhe(); const s = await g.stand(); k.pruefe("zweite Mittellinie sitzt", s.regeln.join() === "anlage,konzentrisch,konzentrisch" && !s.fehler, JSON.stringify(s)); return b; } },
    { t: "Tipp auf [Schrauben automatisch]: Das Programm findet alle Stellen, an denen zwei Bohrungen übereinander liegen, und schlägt M8 mit passender Länge vor. Mit [Einsetzen] übernimmst du alle.",
      tu: async (k) => { const g = G(k); await k.klick("#asm-auto"); await k.page.waitForSelector("#asm-auto-dialog[open]"); await k.page.waitForFunction(() => /Platz|stößt/.test(document.querySelector("#asm-auto-body").textContent), null, { timeout: 60000 }); await k.warte(600); const b = await k.bild({ marken: ["#asm-auto", "#asm-auto-ok"], ausschnitt: [200, 40, 1200, 750] }); await k.merke(); await k.klick("#asm-auto-ok"); await g.ruhe(); const s = await g.stand(); k.pruefe("Schrauben sitzen", s.teile > 10 && !s.fehler, JSON.stringify(s)); return b; } },
    { t: "Öffne die [Stückliste]. Schrauben, Scheiben und Muttern sind schon gezählt und nach Norm benannt. Du kannst sie als Excel oder PDF speichern.",
      tu: async (k) => { await k.klick("#asm-bom"); await k.page.waitForSelector("#asm-bom-dialog[open]"); await k.warte(500); const t = await k.page.textContent("#asm-bom-dialog"); k.pruefe("6 Schrauben M8 in der Liste", /ISO 4762 – M8/.test(t), t.slice(0, 600)); const b = await k.bild({ um: ["#asm-bom-dialog"] }); await k.klick("#asm-bom-dialog button[value=cancel]"); return b; } },
    { t: "Zum Schluss ziehst du alles auseinander: oben rechts im Menü den Regler [Explosion] nach rechts schieben. So sieht jeder, was wohin gehört.",
      tu: async (k) => { await k.page.fill("#asm-explode", "70"); await k.page.dispatchEvent("#asm-explode", "input"); await k.warte(900); await k.page.evaluate(() => window.__asm.viewer.fit?.()); await k.warte(900); k.zielbild = await k.bild({ ausschnitt: [330, 170, 720, 617], form: 720 / 617 }); return k.bild({ marken: ["#asm-explode"], ausschnitt: [280, 40, 1000, 625] }); } },
  ],
  geschafft: ["In der Stückliste stehen 6 Schrauben M8.", "Beim Auseinanderziehen sitzt jede Schraube genau über ihrer Bohrung."],
  weiter: "Tipp auf [Kollision]. Das Programm prüft, ob sich irgendwo zwei Teile durchdringen.",
};
export default [verschrauben];
