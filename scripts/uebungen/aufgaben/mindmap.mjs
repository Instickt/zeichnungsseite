// Übung im Bereich Mindmap & Struktur
const tippe = async (k, t) => { await k.page.keyboard.type(t); await k.taste("Enter"); };
export const auftrag = {
  id: "mindmap", bereich: "Mindmap & Struktur", stufe: 1, seite: "struktur.html",
  titel: "Einen Auftrag planen",
  ziel: "Du sammelst alles zu einem Auftrag in einer Mindmap, gibst einer Aufgabe einen Termin und machst daraus mit einem Klick einen Zeitplan.",
  daten: [["Hauptthema", "Klimaanlage Büro"], ["Äste", "Planung, Material, Montage"], ["Aufgabe", "Geräte montieren, 11. bis 13. Januar 2027"]],
  schritte: [
    { t: "Beim ersten Öffnen fragt das Programm: „Womit möchtest du starten?“ Wähl [Leere Mindmap].",
      tu: async (k) => { const b = await k.bild({ marken: ['[data-template="leer"]'], um: ["#sm-new-dialog"] }); await k.klick('[data-template="leer"]'); return b; } },
    { t: "Tipp das Hauptthema doppelt an und schreib **Klimaanlage Büro**. Mit Enter übernehmen.",
      tu: async (k) => { await k.page.evaluate(() => window.__sm.select(window.__sm.doc.root.id)); await k.page.keyboard.type("Klimaanlage Büro"); const b = await k.bild({ marken: ["#sm-edit"], ausschnitt: [300, 200, 720, 450] }); await k.taste("Enter"); return b; } },
    { t: "Drück Tab und schreib **Planung**, dann Enter. Noch einmal Enter legt den nächsten Ast an: **Material**, danach **Montage**. Am Handy nimmst du dafür [Unterthema] und [Nachbar].",
      tu: async (k) => { await k.taste("Tab"); await tippe(k, "Planung"); await k.taste("Enter"); await tippe(k, "Material"); await k.taste("Enter"); await tippe(k, "Montage"); await k.warte(500); const t = await k.page.evaluate(() => window.__sm.doc.root.children.map((c) => c.text)); k.pruefe("drei Äste", t.join() === "Planung,Material,Montage", t.join()); return k.bild({ marken: ["#sm-add-child", "#sm-add-sibling"], ausschnitt: [240, 40, 880, 550] }); } },
    { t: "„Montage“ ist noch markiert. Drück Tab, schreib **Geräte montieren** und drück Enter. Tipp dann auf [Aufgabe]: Der Punkt bekommt ein Kästchen zum Abhaken.",
      tu: async (k) => { await k.taste("Tab"); await tippe(k, "Geräte montieren"); await k.klick("#sm-task"); await k.warte(500); return k.bild({ marken: ["#sm-task"], ausschnitt: [240, 40, 960, 600] }); } },
    { t: "Rechts in der Leiste trägst du Beginn **11.01.2027** und Ende **13.01.2027** ein. Bei Verantwortlich schreibst du deinen Namen.",
      tu: async (k) => { const p = k.page; await p.fill("#sm-p-start", "2027-01-11"); await p.fill("#sm-p-end", "2027-01-13"); await p.fill("#sm-p-owner", "Alex"); await k.taste("Tab"); await p.locator("#sm-p-start").evaluate((e) => e.scrollIntoView({ block: "center" })); return k.bild({ marken: ["#sm-p-start", "#sm-p-end", "#sm-p-owner"], ausschnitt: [720, 250, 720, 450] }); } },
    { t: "Tipp auf [Roadmap]. Aus der Aufgabe ist ein Balken im Kalender geworden. Mit [Mindmap] kommst du zurück, es bleiben dieselben Themen.",
      tu: async (k) => { await k.klick("#sm-host").catch(() => {}); await k.knopf("Roadmap"); await k.warte(1200); await k.knopf("Einpassen"); await k.warte(700); k.pruefe("Balken in der Roadmap", (await k.page.evaluate(() => document.querySelector("#sm-host").textContent)).includes("Geräte montieren")); return k.bild({ marken: [k.finde("Roadmap"), k.finde("Mindmap", ".bkb-bar, .ribbon, body")], ausschnitt: [240, 40, 880, 550] }); } },
    { t: "Mit [Export] machst du daraus ein PDF, ein Bild oder eine Liste.",
      tu: async (k) => { await k.knopf("Mindmap", ".bkb-bar"); await k.warte(1200); k.zielbild = await k.bild({ ausschnitt: [240, 180, 880, 560], form: 560 / 480 }); await k.klick("#sm-export"); await k.warte(400); return k.bild({ marken: ["#sm-export"], ausschnitt: [160, 0, 1280, 800] }); } },
  ],
  geschafft: ["Drei Äste, unter „Montage“ hängt „Geräte montieren“ mit Kästchen.", "In der Roadmap liegt ein Balken vom 11. bis 13. Januar."],
  weiter: "Zieh „Material“ mit der Maus auf „Planung“. Es hängt dann darunter. Mit Rückgängig kommt es zurück.",
};
export default [auftrag];
