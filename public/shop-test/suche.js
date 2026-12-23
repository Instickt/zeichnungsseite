// Suche über Name, Bereich, Marke und Artikelnummer. Läuft ganz im Browser.
const EW = { kabelkanal: 'kanal', kupferleitung: 'kältemittelleitung', klimaleitung: 'kältemittelleitung', splitleitung: 'kältemittelleitung', kondenswasser: 'kondensat', wandhalter: 'wandkonsole', halterung: 'konsole', bördelmaschine: 'bördelgerät', zoll: '' };
export const glatt = s => s.toLowerCase().replace(/[″”“„]|''/g, '"').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/ø/g, ' ').replace(/(\d)\s*[x×]\s*(?=\d)/g, '$1x').replace(/(\d),(\d)/g, '$1.$2').replace(/[^a-z0-9./"-]+/g, ' ').trim();
const worte = s => glatt(Object.entries(EW).reduce((a, [von, zu]) => a.replace(new RegExp('\\b' + von + '\\b', 'g'), zu), s.toLowerCase())).split(/[\s"]+/).filter(w => w && w !== '-');
function nah(a, b) { // höchstens ein Tippfehler
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  let j = 0; while (j < Math.min(a.length, b.length) - i && a.at(-1 - j) === b.at(-1 - j)) j++;
  if (Math.max(a.length, b.length) - i - j <= 1) return true;
  return a.length === b.length && a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
}
export function index(arr) { return arr.map(p => { const n = ' ' + glatt(p.name).replace(/"/g, ' ').replace(/\s+/g, ' ') + ' '; return { p, n, a: ' ' + glatt(p.worte).replace(/"/g, ' ') + ' ', w: [...new Set(n.trim().split(' '))] }; }); }
export function suche(idx, frage) {
  const ws = worte(frage); if (!ws.length) return [];
  const lauf = fehler => {
    const o = [];
    for (const e of idx) {
      let s = 0;
      for (const w of ws) {
        const zahl = /^\d/.test(w);
        // Maße nur als ganzes Wort: 3/8 darf nicht 13/8 treffen
        const t = e.n.includes(' ' + w + ' ') ? 6 : zahl ? (e.a.includes(' ' + w) ? 1 : 0) : e.n.includes(' ' + w) ? 4 : e.n.includes(w) ? 3 : e.a.includes(w) ? 1 : fehler && w.length > 4 && e.w.some(x => nah(w, x) || (x.length > w.length && nah(w, x.slice(0, w.length)))) ? 2 : 0;
        if (!t) { s = 0; break; } s += t;
      }
      if (s) o.push([s + (e.p.bild ? .5 : 0) + (e.p.da ? .3 : 0) - e.n.length / 1000, e.p]);
    }
    return o.sort((a, b) => b[0] - a[0]).map(x => x[1]);
  };
  const r = lauf(false); return r.length ? r : lauf(true);
}
