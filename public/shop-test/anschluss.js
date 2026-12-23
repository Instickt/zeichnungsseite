/* Liest aus Name und Größe eines Artikels, was in 3D angeschlossen gezeigt wird. Ohne eindeutige Angabe gibt es keine Ansicht. */
const BRUCH = { '½': .5, '¾': .75, '¼': .25, '⅜': .375, '⅝': .625, '⅞': .875 };
// Außendurchmesser der Rohrgewinde nach ISO 228-1 in mm
const GEWINDE = { .375: 16.66, .5: 20.96, .75: 26.44, 1: 33.25, 1.25: 41.91, 1.5: 47.8, 2: 59.61 };
const zoll = t => { let n = 0, da = false; for (const w of t.trim().split(/\s+/)) { const b = w.match(/^(\d+)\/(\d+)$/); if (b) { n += b[1] / b[2]; da = true; } else if (BRUCH[w]) { n += BRUCH[w]; da = true; } else if (/^\d$/.test(w)) { n += +w; da = true; } else return 0; } return da ? n : 0; };
const schrift = n => { const g = Math.floor(n), r = Object.entries(BRUCH).find(([, v]) => v === n - g); return (g || '') + (g && r ? ' ' : '') + (r ? r[0] : '') + ' Zoll'; };

/** Rohrdurchmesser in mm und Gewinde aus dem Text einer Größe. */
function groessen(text, sys) {
  const t = text.replace(/\*/g, '').replace(/[“”"″]/g, '"').replace(/''/g, '"'); let g = 0; const rohr = [];
  if (sys === 'zoll') { for (const m of t.matchAll(/((?:\d+\s+)?\d+\/\d+|\d+)"/g)) { const z = zoll(m[1]); if (z) rohr.push({ d: z * 25.4, t: m[1] + ' Zoll' }); } return { rohr, g }; }
  const rest = t.replace(/(?:DN\s*\d+\s*)?\(?\s*((?:\d\s+)?\d\/\d|(?:\d\s*)?[½¾¼⅜]|\d)\s*"\s*\)?/, (_, z) => { g = zoll(z.replace(/(\d)([½¾¼⅜])/, '$1 $2')); return ' '; });
  if (sys === 'mv' || sys === 'steck') { for (const m of rest.matchAll(/(\d{2})\s*x\s*(\d)(?!\d)/g)) rohr.push({ d: +m[1], t: m[1] + ' mm' }); for (const m of rest.replace(/\d{2}\s*x\s*\d(?!\d)/g, '').matchAll(/(\d{2})\s*mm/g)) rohr.push({ d: +m[1], t: m[1] + ' mm' }); }
  else for (const m of rest.replace(/mm/g, '').matchAll(/\d+(?:[.,]\d)?/g)) rohr.push({ d: +m[0].replace(',', '.'), t: m[0].replace('.', ',') + ' mm' });
  return { rohr, g };
}
const TEXT = {
  v: ['So wird gepresst', 'Rohr bis zum Anschlag einstecken, dann mit der Presszange verpressen.'], loet: ['So wird gelötet', 'Rohr einstecken und erwärmen. Das Lot zieht sich in den Spalt.'], mv: ['So wird gepresst', 'Rohr einstecken, bis du es im Sichtfenster siehst. Dann die Hülse verpressen.'],
  steck: ['So wird gesteckt', 'Rohr einstecken, bis du es im Sichtfenster siehst. Mehr Werkzeug braucht es an dieser Stelle nicht.'], klemm: ['So wird geklemmt', 'Mutter und Ring aufs Rohr schieben, einstecken und die Mutter festziehen.']
};
/** Weiches Kälterohr: zeigt den gebördelten Anschluss in der Rohrgröße. */
export function kaelterohr(p) { const m = p.name.toLowerCase().match(/^kältekupferrohr.*?(\d{1,2})\s*x\s*(\d)\s*mm/); return m ? { aussen: +m[1], wand: +m[2] } : null; }
/** Ansicht für einen Artikel und die gewählte Größe oder null. */
export function anschluss(p, wahl = []) {
  const n = p.name.toLowerCase(), roh = p.optionen.length ? p.optionen[0][1][wahl[0] ?? 0] || '' : p.name;
  // Rohre
  let m = n.match(/mehrschichtverbundrohr.*?(\d{2})\s*x\s*(\d)(?:,\d)?/);
  if (m) { const rot = /rot/.test(n), blau = /blau/.test(n); return { art: 'leitung', masse: { d: m[1] / 1000, wand: m[2] / 1000, mantel: /isoliert|isolierung/.test(n) ? .006 : 0, stoff: 'mv', farbe: rot ? 'rot' : blau ? 'blau' : '', ziel: rot ? 'heizung' : 'wasser', text: `${m[1]} × ${m[2]} mm` }, titel: 'Hier läuft das Rohr im Haus', satz: rot ? 'Vom Verteiler durch die Wand bis zum Heizkörper. Vorn siehst du die Schichten.' : 'Vom Verteiler durch die Wand bis zum Waschbecken. Vorn siehst du die Schichten.' }; }
  m = !/kälte|klima|fitting|press|steck|klemm|zange|gerät|glocke|biege|expander|feder/.test(n) && n.match(/kupferrohr.*?(\d{1,2})\s*x\s*(\d)/);
  if (m) { const u = /ummantelt/.test(n); return { art: 'leitung', masse: { d: m[1] / 1000, wand: m[2] / 1000, mantel: u ? .002 : 0, stoff: 'cu', farbe: u ? 'weiss' : '', ziel: 'wasser', text: `${m[1]} × ${m[2]} mm` }, titel: 'Hier läuft das Rohr im Haus', satz: 'Vom Verteiler durch die Wand bis zum Waschbecken.' }; }
  // Fittinge
  const zz = /lötfitting/.test(n) && /zoll/.test(n), sys = /v kontur/.test(n) ? 'v' : /lötfitting/.test(n) ? 'loet' : /^press-/.test(n) ? 'mv' : /^steck-/.test(n) ? 'steck' : /^klemmverschraubung kupplung/.test(n) ? 'klemm' : '';
  if (!sys || /doppelt|v-form|kreuzungsfrei|kugelhahn|siphon|überbogen|flansch|o-ring|deckenwinkel|spülkasten|wanddurch|eurokonus|180|auf kupferrohr/.test(n)) return null;
  const { rohr, g } = groessen(roh, zz ? 'zoll' : sys), ig = /innengewinde|\(ig\)|\/ig\)|mit ig/.test(n), ag = /außengewinde|aussengewinde|\(ag\)|\/ag\)|mit ag/.test(n), gew = ig ? 'ig' : ag ? 'ag' : '';
  if (!rohr.length || rohr[0].d < 4 || (gew && !GEWINDE[g])) return null; const [a, b = a, c = b] = rohr, M = { sys, d: a.d / 1000 }, t = { a: a.t }; if (gew) { M.gew = gew; M.gd = GEWINDE[g] / 1000; t.g = schrift(g); }
  let form = '';
  if (/wandwinkel/.test(n)) { form = 'wandwinkel'; if (!gew) { if (!GEWINDE[g]) return null; M.gew = 'ig'; M.gd = GEWINDE[g] / 1000; t.g = schrift(g); } }
  else if (/t-st(ü|Ü)ck/i.test(n)) { form = 't'; if (gew) M.d2 = (rohr[1] || a).d / 1000; else { const l = rohr.length > 1 ? rohr : [a, a, a]; if (l.length === 3) { M.d3 = l[1].d / 1000; M.d2 = l[2].d / 1000; t.c = l[1].t; if (l[2].d !== a.d) t.b = l[2].t; } else return null; } }
  else if (/bogen|winkel/.test(n)) { form = 'bogen'; M.w = /45/.test(n) ? 45 : 90; if (/i x a|a x i/.test(n)) t.ende = 'glatt'; }
  else if (/kappe|stopfen/.test(n)) form = 'kappe';
  else if (/verschraubung/.test(n) && gew && sys !== 'klemm') form = 'verschr';
  else if (gew) { form = 'gewinde'; if (/^absatz/.test(n)) t.enda = 'glatt'; }
  else if (/reduz|absatznippel/.test(n) || (rohr.length > 1 && b.d !== a.d)) { if (rohr.length < 2) return null; form = 'reduz'; M.d2 = b.d / 1000; t.b = b.t; if (/a x i|i x a|i\/m/.test(n)) t.enda = 'glatt'; }
  else if (/muffe|kupplung/.test(n)) form = 'muffe';
  if (!form) return null; M.form = form; M.text = t; const [titel, satz] = TEXT[sys];
  return { art: 'fitting', masse: M, titel, satz: satz + (form === 'wandwinkel' ? ' Vorn kommt der Wasserhahn ins Gewinde.' : gew === 'ig' ? ' Auf der anderen Seite wird ein Außengewinde eingeschraubt.' : gew === 'ag' ? ' Auf der anderen Seite kommt eine Verschraubung aufs Gewinde.' : '') };
}
