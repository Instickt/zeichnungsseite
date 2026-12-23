import { BEREICHE } from './bereiche.js';
import { HAUS, SCHILD, WEG, LINEAL, MUTTER } from './bilder.js';
import { index, suche, glatt } from './suche.js';
import { anschluss, kaelterohr } from './anschluss.js';
import * as wix from './wix.js';

const $ = (s, e = document) => e.querySelector(s), $$ = (s, e = document) => [...e.querySelectorAll(s)];
const h = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const euro = n => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €', komma = n => String(n).replace('.', ',');
const ic = (d, s = 22) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = { such: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l5 5"/>', konto: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c1-4 4-5.5 7.500-5.500s6.500 1.500 7.500 5.500"/>', korb: '<path d="M3 4h2.5l2 11h10.5l2-8H6.5"/><circle cx="9" cy="19.5" r="1.4"/><circle cx="17" cy="19.5" r="1.4"/>', menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', pfeil: '<path d="M5 12h14M13 6l6 6-6 6"/>', minus: '<path d="M5 12h14"/>', plus: '<path d="M5 12h14M12 5v14"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>' };
const SHOP = 'https://www.shop-bkb.de', CAD = 'https://instickt.github.io/zeichnungsseite/';
const media = (id, b, hoch = b) => `https://static.wixstatic.com/media/${encodeURIComponent(id)}/v1/fit/w_${b},h_${hoch},q_85/bild.webp`;
const handy = matchMedia('(max-width:760px)');

let EINBAU = {}, P = [], KAT = {}, idx = [], nachId = new Map(), nachSlug = new Map(), korb = null;

/* Bausteine */
const ohneBild = `<span class="ohne">${ic('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 16l5-5 4 4 3-3 6 6"/>', 34)}Bild folgt</span>`;
const foto = (p, b, alt = '') => p.bild ? `<img src="${media(p.bild, b)}" alt="${h(alt)}" loading="lazy" decoding="async">` : ohneBild;
// Händler sehen Nettopreise mit ihrem Rabatt, alle anderen den Shoppreis inkl. MwSt.
const meinPreis = n => rolle ? n / 1.19 * (1 - rolle.rabatt) : n;
const preis = p => !p.min ? 'Preis fehlt' : (p.max > p.min ? '<i>ab</i> ' : '') + `<span class="zahl">${euro(meinPreis(p.min))}</span>${rolle ? ' <i>netto</i>' : ''}`;
const link = p => '#/artikel/' + encodeURIComponent(p.slug);
const kachel = (p, name, info) => `<a class="a" href="${link(p)}" data-id="${p.id}"><span class="f">${foto(p, 480)}</span><span class="t"><strong>${h(name || p.name)}</strong>${info ? `<small>${h(info)}</small>` : ''}<span class="p">${preis(p)}</span>${p.da ? '' : '<small>Zurzeit nicht lieferbar</small>'}</span></a>`;
const inBereich = (p, b) => p.kat.some(c => b.kat.some(k => k[0] === c));
const ART = i => nachId.get(ORTE[i][1]);
const ORTE = [ // Name, Artikel, kurzer Name, Info, Bereich
  ['Leitung', '0d54c657', 'Kältemittelleitung schwarz 1/4" + 3/8"', 'Rolle, 20 m. Für den Weg im Freien.', 'leitungen'],
  ['Anschluss', '33a3c9dc', 'Bördelmutter Messing', 'Überwurfmutter für den Anschluss am Gerät.', 'anschluss'],
  ['Konsole', 'f5e76314', 'Wandkonsole verzinkt', '1000 mm lang, Profil 38 × 40 mm.', 'befestigung'],
  ['Kondensat', '5e7ef12c', 'Kondensatleitung schwarz Ø 16 mm', 'Innen glatt, 25 m.', 'kondensat'],
  ['Pumpe', 'c846570b', 'Kondensatpumpe Sauermann Delta Pack', 'SI-10 mit Winkel und Kanal.', 'kondensat'],
  ['Dach', '71f40505', 'Dachdurchführung', 'Für Ziegeldächer.', 'dach']];

function haus(titel, unter, h1, start) {
  const m = handy.matches ? 1 : 0, t = h1 ? 'h1' : 'h2';
  return `<section class="haus" data-start="${start}"><div class="links"><${t}>${titel}</${t}><p>${unter}</p>${m ? '' : '<div class="tafel"></div>'}</div><div class="bild">${HAUS[m]}${ORTE.map((o, i) => `<button type="button" class="schild" data-ort="${i}" style="left:${SCHILD[m][i][0]}%;top:${SCHILD[m][i][1]}%">${o[0]}</button>`).join('')}</div>${m ? '<div class="tafel"></div>' : ''}</section>`;
}
function ort(e, i) {
  const o = ORTE[i], p = ART(i), b = BEREICHE.find(b => b.id === o[4]);
  $$('.glow', e).forEach(g => g.classList.toggle('an', +g.dataset.o === i));
  $$('.schild', e).forEach(s => s.setAttribute('aria-pressed', +s.dataset.ort === i));
  $('.tafel', e).innerHTML = (p ? `<div class="karte">${foto(p, 320)}<div><strong>${h(o[2])}</strong><small>${h(o[3])}</small><div class="fuss"><b>${preis(p)}</b><a class="k" href="${link(p)}">Ansehen</a></div></div></div>` : '') + `<a class="mehr" href="#/bereich/${b.id}">Alles aus dem Bereich ${h(b.name)}</a>`;
}

/* Rohrmaße: Zoll und Millimeter wie im Entwurf */
const MASSE = [['1/4', '3/8', 6.35, 9.52], ['1/4', '1/2', 6.35, 12.7], ['1/4', '5/8', 6.35, 15.88], ['3/8', '5/8', 9.52, 15.88]];
const mm = n => komma(n.toFixed(2).replace(/0$/, ''));
const paar = (p, a, b) => { const s = glatt(p.name).replace(/["\s]+/g, ' '); return new RegExp(`(^|[^\\d/])${a} ?(\\+|x|-|und)? ?${b}(?![\\d/])`).test(s) && ['71675df7', '03cc6ac3', '858ec376', '4bdf511c', 'e4f1dae3', '06609f60', 'f11e4eda'].some(c => p.kat.includes(c)); };
const auflaenge = p => p.optionen.length === 2 && p.optionen[0][0] === 'Länge' && p.optionen[1][0] === 'Überwurfmutter';
function masse() {
  const r = (cx, d) => `<circle cx="${cx}" cy="70" r="${d * 2.6 + 15}" fill="#fff" stroke="#C9D8E0" stroke-width="2"/><circle cx="${cx}" cy="70" r="${d * 2.6 - 3}" fill="#3A1D10" stroke="#C4632F" stroke-width="6"/>`;
  return `<div class="masse">${MASSE.map(([a, b, x, y], i) => `<a href="#/rohr/${i}"><svg viewBox="0 0 230 140" aria-hidden="true">${r(62, x)}${r(164, y)}</svg><b>${a}" + ${b}"</b><span>${mm(x)} und ${mm(y)} mm</span></a>`).join('')}</div>`;
}

/* 3D: wird erst geladen, wenn der Bereich in Sicht kommt */
let drei = null, szene = {}; const D3 = () => drei ??= import('./raum.js');
const GRIFF = `<span class="griff" aria-hidden="true">${ic('<path d="M4 12c0-2.500 3.600-4.500 8-4.500s8 2 8 4.500-3.600 4.500-8 4.500"/><path d="M14.500 13.500l-3 3 3 3"/>', 24)}Zum Drehen wischen</span>`;
const TEILE3 = [['leitung', 0], ['anschluss', 1], ['konsole', 2], ['kondensat', 3], ['pumpe', 4]], VERSATZ = { leitung: [56, -6], anschluss: [-8, 30], konsole: [44, 26], kondensat: [-6, 26], pumpe: [-6, 34] };
const drehbild = () => `<section class="sek"><div class="w"><h2>Einmal rundherum</h2><p class="unter">Dreh die Anlage und tippe auf ein Teil.</p><div class="drei" data-drei="raum">${GRIFF}</div><div class="chips nurhandy">${TEILE3.map(([, i]) => `<button type="button" class="c" data-teil="${i}">${ORTE[i][0]}</button>`).join('')}</div><div class="tafel3" id="tafel3"></div></div></section>`;
const boerdelbild = (mehr = true) => `<section class="sek dunkel"><div class="w zwei"><div><h2>So wird der Anschluss dicht.</h2><p>Das Rohrende ist aufgeweitet, das heißt gebördelt. Die Mutter zieht es fest auf den Kegel am Gerät.</p><button type="button" class="k" data-tu="schraub" aria-pressed="false">Zusammenschrauben</button>${mehr ? '<p style="padding-top:18px"><a href="#/bereich/anschluss" style="color:#fff">Muttern und Verschraubungen ansehen</a></p>' : ''}</div><div class="drei" data-drei="boerdel">${GRIFF}</div></div></section>`;
function tafel3(i) {
  const o = ORTE[i], p = ART(i), e = $('#tafel3'); if (!e || !p) return;
  e.innerHTML = `<div class="karte">${foto(p, 320)}<div><strong>${h(o[2])}</strong><small>${h(o[3])}</small><div class="fuss"><b>${preis(p)}</b><a class="k" href="${link(p)}">Ansehen</a></div></div></div>`;
  $$('button.schild3,[data-teil]').forEach(s => { const an = s.textContent === o[0]; s.classList.toggle('an', an); s.setAttribute('aria-pressed', an); });
}
/* Zubehör am Einsatzort: Maße kommen aus dem Datenblatt, nur solche Artikel bekommen die Ansicht */
const EINBAUTEXT = { konsole: ['So sitzt die Konsole an der Wand', 'Tiefe × Höhe × Breite'], sockel: ['So steht dein Gerät auf dem Dach', 'Länge × Breite × Höhe'], rahmen: ['So trägt der Fuß einen ganzen Rahmen', 'Länge × Breite'], kanal: ['So läuft der Kanal an der Wand', 'Breite × Tiefe'], rinne: ['So führt die Rinne über das Dach', 'Breite × Höhe'], pumpe: ['So sitzt die Pumpe am Innengerät', 'Länge × Tiefe × Höhe'], gehaeuse: ['So steht dein Gerät im Gehäuse', 'Breite × Tiefe × Höhe'], dach: ['So kommen die Leitungen durchs Dach', 'Öffnung und Höhe'], wanne: ['So fängt die Wanne das Wasser auf', 'Breite × Tiefe'] };
const FOLGE = { konsole: 'lhb', sockel: 'lbh', rahmen: 'lb', kanal: 'bt', rinne: 'bh', pumpe: 'lbh', gehaeuse: 'bth', dach: 'bth', wanne: 'bt' };
const einbauVon = p => { for (const v of p.v) { const e = EINBAU[v[1].trim().slice(0, 12)]; if (e) return { art: e[0], masse: e[1], serie: e[2] }; } return null; };
const massText = ({ art, masse: m }) => [...FOLGE[art]].map(k => k === 't' && m.tt ? m.tt.replace(' mm', '') : Math.round(m[k] * 1000)).join(' × ') + ' mm';
let reihe = [];
function einbauteil(p) {
  const e = einbauVon(p); if (!e) return ''; const m = new Map([[massText(e), { p, e }]]);
  for (const q of P) { const x = q !== p && q.da && einbauVon(q); if (x && x.serie === e.serie && !m.has(massText(x))) m.set(massText(x), { p: q, e: x }); }
  reihe = [...m].map(([t, x]) => ({ t, ...x })).sort((a, b) => [...FOLGE[e.art]].reduce((d, k) => d || a.e.masse[k] - b.e.masse[k], 0)); const [titel, wie] = EINBAUTEXT[e.art];
  return `<section class="sek"><div class="w"><h2>${titel}</h2><p class="unter">${reihe.length > 1 ? 'Tippe eine Größe an, das Bild passt sich an.' : 'Dreh das Bild und schau es dir von der Seite an.'}</p><div class="drei" data-drei="einbau">${GRIFF}</div>${reihe.length > 1 ? `<div class="chips groessen${reihe.length > 8 ? ' reihe3' : ''}" role="group" aria-label="${wie}">${reihe.map((x, i) => `<button type="button" class="c${x.p === p ? ' an' : ''}" data-groesse="${i}" aria-pressed="${x.p === p}">${x.t}</button>`).join('')}</div>` : ''}<div class="tafel3" id="andere"></div><p class="hinweis3">${wie} nach Herstellerangabe. Haus und Klimagerät sind nur beispielhaft gezeichnet.</p></div></section>`;
}
function groesse3(i) {
  const x = reihe[i]; if (!x) return; szene.einbau?.masse(x.e.masse); $$('[data-groesse]').forEach((b, n) => { b.classList.toggle('an', n === i); b.setAttribute('aria-pressed', n === i); });
  $('#andere').innerHTML = x.p === A.p ? '' : `<div class="karte">${foto(x.p, 320)}<div><strong>${h(x.p.name)}</strong><div class="fuss"><b>${preis(x.p)}</b><a class="k" href="${link(x.p)}">Ansehen</a></div></div></div>`;
}
/* Fittinge und Rohre: das Bild folgt der gewählten Größe des Artikels */
function anschlussteil(p) {
  if (kaelterohr(p)) return boerdelbild(false); const wahl = (p.v.find(v => v[3]) || p.v[0])?.[4] || [], a = anschluss(p, wahl) || p.optionen[0]?.[1].map((_, i) => anschluss(p, [i])).find(Boolean); if (!a) return '';
  const o = p.optionen[0], g = a.art === 'fitting' && o && o[1].length > 1;
  return `<section class="sek"><div class="w"><h2>${a.titel}</h2><p class="unter">${a.satz}</p><div class="drei" data-drei="anschluss">${GRIFF}</div>${g ? `<div class="chips groessen${o[1].length > 14 ? ' reihe3' : ''}" role="group" aria-label="${h(o[0])}">${o[1].map((x, j) => `<button type="button" class="c" data-opt="0" data-wert="${j}">${h(x)}</button>`).join('')}</div>` : ''}<p class="hinweis3">Rohrmaße nach Artikelangabe, Form und Umgebung vereinfacht gezeichnet. Trinkwasser und Heizung schließt bitte ein Fachbetrieb an.</p></div></section>`;
}
let auge3; function dreiStart() {
  auge3?.disconnect(); szene = {}; const l = $$('[data-drei]'); if (!l.length) return;
  auge3 = new IntersectionObserver(es => es.forEach(async e => {
    if (!e.isIntersecting) return; auge3.unobserve(e.target); const el = e.target, art = el.dataset.drei;
    try {
      const m = await D3(); if (!el.isConnected) return;
      if (art === 'raum') { szene.raum = m.raum(el, { punkte: TEILE3.map(([id, i]) => ({ id, name: ORTE[i][0], dx: handy.matches ? 0 : VERSATZ[id][0], dy: handy.matches ? 0 : VERSATZ[id][1] })), tippe: id => tafel3(TEILE3.find(x => x[0] === id)[1]) }); tafel3(0); }
      if (art === 'weg') szene.weg = m.raum(el, { strecken: [...strecken], punkte: [['innen', '#1477A0', 0, -26], ['wand', '#7443B8', 0, -26], ['draussen', '#A94F20', 48, 0]].map(([id, farbe, dx, dy], i) => ({ id, name: komma(strecken[i]) + ' m', farbe, dx, dy, knopf: false, klasse: 'zahl' })) });
      if (art === 'einbau') szene.einbau = m.einbau(el, einbauVon(A.p));
      if (art === 'anschluss') { const x = anschluss(A.p, A.wahl); if (!x) throw new Error('keine Maße'); szene.anschluss = m.einbau(el, x); szene.zeigt = JSON.stringify(x.masse); }
      if (art === 'boerdel') szene.boerdel = m.boerdel(el, (A.p && kaelterohr(A.p)) || {});
      el.classList.add('da');
    } catch (x) { // ohne 3D bleibt die gezeichnete Ansicht
      console.warn(x); el.innerHTML = art === 'weg' ? WEG : ''; el.classList.add('flach'); if (art === 'weg') malen(); if (art !== 'weg') el.closest('.sek').hidden = true;
    }
  }), { rootMargin: '300px' }); l.forEach(e => auge3.observe(e));
}

/* Seiten */
function start() {
  const zu = nachId.get('7acb9292'), big = nachId.get('9c91a611');
  const mat = [0, 3, 2].map((i, n) => ART(i) ? `<div><img src="${media(ART(i).bild, 96)}" alt="">${['Kältemittelleitung', 'Kondensatleitung', 'Wandkonsole'][n]}<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#2FA866"/><path d="M6.500 12.500l3.500 3.500l7.500-8" fill="none" stroke="#fff" stroke-width="2.600"/></svg></div>` : '').join('');
  return ['Shop-BKB', `${haus('Was fehlt deiner Klimaanlage?', 'Tippe im Bild auf das Teil.', 1, 0)}
<section class="sek"><div class="w"><h2>Welche Rohre brauchst du?</h2><p class="unter">Die zwei Maße stehen in der Anleitung deines Klimageräts.</p>${masse()}</div></section>
${drehbild()}
<section class="sek tint"><div class="w"><h2>Alles für die Montage</h2><div class="liste">${zu ? `<a class="a gross" href="${link(zu)}" data-id="${zu.id}"><img src="img/hero.webp" alt="Kupferrohr mit weißer Ummantelung"><span class="t"><span><span class="gr">Rohr auf deine Länge</span><small style="display:block;margin-top:6px">Kältemittelleitung 1/4" + 3/8", 0,5 bis 30 m</small></span><span class="p">${preis(zu)}</span></span></a>` : ''}
${[0, 3, 2].map(i => ART(i) && kachel(ART(i), ORTE[i][2], ORTE[i][3])).join('')}${big ? kachel(big, 'Big Foot Bodenkonsole, Set', '600 × 180 × 95 mm') : ''}${[4, 1, 5].map(i => ART(i) && kachel(ART(i), ORTE[i][2], ORTE[i][3])).join('')}<a class="a gelb gr" href="#/alle">Alle Artikel ansehen ${ic(I.pfeil, 34)}</a></div></div></section>
<section class="sek dunkel"><div class="w zwei"><div><h2>Du zeichnest. Wir packen den Warenkorb.</h2><p>Zeichne die Leitungen in deinen Grundriss. Die fertige Materialliste kommt bald direkt in den Shop.</p><a class="k" href="${CAD}">Jetzt zeichnen ${ic(I.pfeil, 20)}</a></div><div class="cad"><img src="img/cad.webp" alt="Leitungsplan in 3D aus bkbCAD X" loading="lazy"><div class="mat"><b>Deine Materialliste</b>${mat}</div></div></div></section>
<section class="sek"><div class="w"><h2>Alle Bereiche</h2>${bereiche()}<div class="betriebe"><a href="#/betriebe" style="background:#FFE3B8"><span class="gr">Handwerk und Gewerbe</span><span>Eigene Preise für deinen Betrieb. Du fragst den Zugang an, wir schalten dich frei.</span><b>So geht es ${ic(I.pfeil, 20)}</b></a><a href="#/betriebe" style="background:var(--tint)"><span class="gr">Dropshipping</span><span>Du verkaufst, wir liefern direkt zu deinem Kunden.</span><b>So geht es ${ic(I.pfeil, 20)}</b></a></div></div></section>`];
}
const bereiche = () => `<div class="bereiche">${BEREICHE.map(b => { const l = P.filter(p => inBereich(p, b)), bild = l.find(p => p.bild && b.kat[0][0] && p.kat.includes(b.kat[0][0])) || l.find(p => p.bild); return `<a href="#/bereich/${b.id}">${bild ? `<img class="bi" src="${media(bild.bild, 140)}" alt="" loading="lazy">` : ''}<span><b>${h(b.name)}</b><small>${h(b.text)}</small></span></a>`; }).join('')}</div>`;
const pfad = (...t) => `<nav class="pfad" aria-label="Pfad"><a href="#/">Start</a>${t.map(([n, u]) => `<span aria-hidden="true">/</span>${u ? `<a href="${u}">${h(n)}</a>` : `<span>${h(n)}</span>`}`).join('')}</nav>`;

let zeige = 24;
function liste(titel, arr, { weg = [], unter = '', chips = '', bl = '' } = {}) {
  const teil = arr.slice(0, zeige);
  return [titel, `<div class="tint"><div class="w kopfzeile">${pfad(...weg, [titel])}<h1>${h(titel)}</h1>${unter ? `<p class="unter">${unter}</p>` : ''}${chips}<p class="anzahl">${arr.length === 1 ? '1 Artikel' : arr.length + ' Artikel'}</p>${teil.length ? `<div class="liste">${teil.map(p => kachel(p)).join('')}</div>` : bl}${arr.length > zeige ? `<div class="mitte"><button type="button" class="k weiss" data-tu="mehr">Weitere ${Math.min(24, arr.length - zeige)} zeigen</button></div>` : ''}</div></div>`];
}
const gut = (a, b) => b.da - a.da || !!b.bild - !!a.bild;
function bereich(id, unterId) {
  if (id === 'weiteres') { const l = P.filter(p => !BEREICHE.some(b => inBereich(p, b))).sort(gut); return liste('Weiteres', l); }
  const b = BEREICHE.find(b => b.id === id); if (!b) return nichts();
  const alle = P.filter(p => inBereich(p, b)), rang = p => { const i = b.kat.findIndex(k => k[1] && p.kat.includes(k[0])); return i < 0 ? 99 : i; };
  const gr = new Map(); for (const [k, n] of b.kat) if (n) gr.set(n, [...(gr.get(n) || []), k]);
  const namen = [...gr].map(([n, ks]) => [n, alle.filter(p => ks.some(k => p.kat.includes(k)))]).filter(x => x[1].length);
  const g = namen.find(x => glatt(x[0]) === unterId);
  const ch = `<div class="chips roll"><a class="c${g ? '' : ' an'}" href="#/bereich/${id}">Alles</a>${namen.map(([n, l]) => `<a class="c${g?.[0] === n ? ' an' : ''}" href="#/bereich/${id}/${encodeURIComponent(glatt(n))}">${h(n)} <small>${l.length}</small></a>`).join('')}</div>`;
  const l = (g ? g[1] : alle).slice().sort((x, y) => gut(x, y) || rang(x) - rang(y));
  const r = liste(b.name, l, { unter: h(b.text), chips: ch }); return r;
}
function nichts() { return ['Nicht gefunden', `<div class="leer"><h1>Das gibt es hier nicht.</h1><p class="unter">Such nach dem Teil oder sieh dir alle Bereiche an.</p><a class="k" href="#/alle">Alle Bereiche</a></div>`]; }

/* Artikelseite */
let A = null; // offener Artikel: p, wahl (Index je Auswahl), menge, live
const variante = () => A.p.v.find(v => v[4].every((c, i) => c === A.wahl[i]));
const stand = v => v && (A.live ? A.live.v.get(v[0]) : { preis: v[2], da: !!v[3] });
const meter = s => { const m = /^([\d.,]+)\s*(m|meter)$/i.exec(s.trim()); return m ? parseFloat(m[1].replace(',', '.')) : 0; };
const wahlText = () => A.p.optionen.map(([n, c], i) => c[A.wahl[i]]).filter(Boolean).join(', ');
function startwahl(p) {
  const v = p.v.filter(v => v[3] && v[2] > 0);
  if (auflaenge(p)) { const i = p.optionen[0][1].indexOf('5 Meter'), ja = p.optionen[1][1].indexOf('Ja'), x = v.find(v => v[4][0] === i && v[4][1] === ja); if (x) return [...x[4]]; }
  return [...((v.sort((a, b) => a[2] - b[2])[0] || p.v[0])?.[4] || [])];
}
function artikel(slug) {
  const p = nachSlug.get(slug); if (!p) return nichts();
  if (A?.p !== p) A = { p, wahl: startwahl(p), menge: 1, bild: 0, live: null };
  return auflaenge(p) ? rohr(p) : normal(p);
}
const bereichVon = p => BEREICHE.find(b => inBereich(p, b));
function pfadVon(p, kurz) { const b = bereichVon(p); return pfad(...(b ? [[b.name, '#/bereich/' + b.id]] : []), [kurz]); }
const kaufknopf = p => p.extra ? `<a class="k gross" href="${SHOP}/product-page/${encodeURIComponent(p.slug)}">Im bisherigen Shop wählen</a>` : `<button type="button" class="k gross" data-tu="kaufen">${ic(I.korb, 26)}In den Warenkorb</button>`;
const steuer = () => `<p class="steuer">${rolle ? 'Dein Preis netto, zzgl. MwSt.' : 'inkl. MwSt.'}, zzgl. <a href="${SHOP}/versandinfo">Versand</a></p>`;
const rund = (tu, was, l, g = '') => `<button type="button" class="rund ${g}" data-tu="${tu}" aria-label="${l}">${ic(I[was], g ? 28 : 22)}</button>`;
const mengezeile = `<div class="mengezeile"><span>Wie viele?</span>${rund('mm', 'minus', 'Weniger')}<b class="zahl" id="menge"></b>${rund('mp', 'plus', 'Mehr')}</div>`;
const leiste = `<div class="unten"><div><b class="zahl" data-preis></b><small data-was></small></div><button type="button" class="k" data-tu="kaufen">${ic(I.korb)}Kaufen</button></div>`;

const SCHNELL = [1, 3, 5, 10, 15, 20, 25, 30];
function rohr(p) {
  const zoll = [...p.name.matchAll(/(\d\/\d)"/g)].map(m => m[1]), titel = `Kältemittelleitung ${zoll.map(z => z + '"').join(' + ')}`, L = p.optionen[0][1].map(meter);
  const f = ['#1897C4', '#8E5BD0', '#C4632F'];
  return [titel, `<section class="rohr"><img src="img/hero.webp" alt="Kupferrohr in weißer Isolierung aus der Nähe"><i></i><div class="w"><div class="titel">${pfadVon(p, zoll.map(z => z + '"').join(' + '))}<h1>${h(titel)}</h1><p>Zwei isolierte Kupferrohre, auf deine Länge zugeschnitten.</p></div>
<div class="kauf"><h3>Wie lang?</h3><div class="lang">${rund('lm', 'minus', 'Kürzer', 'g')}<b class="zahl" id="lang" aria-live="polite"></b>${rund('lp', 'plus', 'Länger', 'g')}</div><div class="lineal">${LINEAL}</div><div class="vier gruppe">${SCHNELL.filter(x => L.includes(x)).map(x => `<button type="button" class="c" data-laenge="${L.indexOf(x)}">${x} m</button>`).join('')}</div>
<h3>Welches Rohrende?</h3><div class="enden gruppe">${[['Ja', 'Mit Mutter, gebördelt', 1], ['Nein', 'Ohne Mutter', 0]].map(([c, t, n]) => `<button type="button" class="ende" data-ende="${p.optionen[1][1].indexOf(c)}">${MUTTER[n]}<span>${t}</span></button>`).join('')}</div>
${mengezeile}<div class="preis"><b class="zahl" data-preis></b><span class="zahl" data-info></span></div>${steuer()}${kaufknopf(p)}<p class="lager" id="lager"></p></div></div></section>
<section class="sek"><div class="w zwei" style="grid-template-columns:${handy.matches ? 'minmax(0,1fr)' : '1fr 1.15fr'}"><div><h2>Welche Länge passt?</h2><p class="unter">Miss die drei Strecken und stell sie hier ein. Die Startwerte sind nur ein Beispiel.</p>${['Drinnen bis zur Wand', 'Durch die Wand', 'Draußen bis zum Gerät'].map((t, i) => `<div class="strecke"><i style="background:${f[i]}"></i><span>${t}</span>${rund('sm' + i, 'minus', t + ' kürzer')}<b class="zahl" data-s="${i}"></b>${rund('sp' + i, 'plus', t + ' länger')}</div>`).join('')}<div class="summe"><div><b class="zahl" id="summe"></b><small>ohne Reserve gerechnet</small></div><button type="button" class="k" data-tu="nimm" id="nimm"></button></div></div><div class="drei" data-drei="weg">${GRIFF}</div></div></section>
<section class="sek tint" id="mehr"></section>${boerdelbild()}${haus('Was brauchst du noch?', 'Deine Leitung hast du. Tippe an, was noch fehlt.', 0, 3)}${leiste}`, 'leiste'];
}
function normal(p) {
  const opt = p.optionen.map(([n, c], i) => c.length === 1 && p.v.length === 1 ? '' : `<div class="gruppe"><h3>${h(n)}</h3><div class="chips" style="margin:0">${c.map((x, j) => `<button type="button" class="c" data-opt="${i}" data-wert="${j}">${h(x)}</button>`).join('')}</div></div>`).join('');
  const b = bereichVon(p), eng = c => c.filter(k => !['84c6b178', 'd092796a', 'a6a9d980'].includes(k)), meine = eng(p.kat);
  const groesse = {}; for (const q of P) for (const k of q.kat) groesse[k] = (groesse[k] || 0) + 1;
  const aehnlich = P.filter(q => q !== p && q.da && q.bild).map(q => [eng(q.kat).filter(k => meine.includes(k)).reduce((s, k) => s + 1 / groesse[k], 0), q]).filter(x => x[0]).sort((x, y) => y[0] - x[0] || x[1].min - y[1].min).slice(0, 4).map(x => x[1]);
  return [p.name, `<section class="tint"><div class="w">${pfadVon(p, p.name)}<div class="art"><div class="schau"><div class="f" id="gross"></div>${p.bilder.length > 1 ? `<div class="minis">${p.bilder.map((x, i) => `<button type="button" data-bild="${i}" aria-label="Bild ${i + 1}"><img src="${media(x, 160)}" alt=""></button>`).join('')}</div>` : ''}</div>
<div class="kauf"><h1>${h(p.name)}</h1><p class="nr" id="nr"></p>${opt}${mengezeile}<div class="preis"><b class="zahl" data-preis></b><span class="zahl" data-info></span></div>${steuer()}${kaufknopf(p)}<p class="lager" id="lager"></p></div></div></div></section>
${einbauteil(p)}${anschlussteil(p)}<section class="sek" id="mehr"></section>${aehnlich.length ? `<section class="sek tint"><div class="w"><h2>Ähnliche Artikel</h2><div class="liste">${aehnlich.map(q => kachel(q)).join('')}</div>${b ? `<div class="mitte"><a class="k weiss" href="#/bereich/${b.id}">Alles aus ${h(b.name)}</a></div>` : ''}</div></section>` : ''}${p.extra ? '' : leiste}`, p.extra ? '' : 'leiste'];
}
const strecken = [2, .5, 2];
function malen() { // alles auf der Artikelseite, was von der Auswahl abhängt
  if (!A || !$('.kauf')) return;
  const p = A.p, v = variante(), s = stand(v), da = !!(s?.da && s.preis > 0) && !A.live?.weg;
  const text = wahlText(), rohrseite = auflaenge(p);
  const len = p.optionen.map((o, i) => o[0].startsWith('Länge') ? meter(o[1][A.wahl[i]] || '') : 0).find(Boolean) || (inBereich(p, BEREICHE[0]) || p.kat.includes('7a5e5eb6') ? einLaenge(p.name) : 0);
  $$('[data-preis]').forEach(e => { e.textContent = s?.preis ? euro(meinPreis(s.preis) * A.menge) : 'Preis fehlt'; });
  const l = rohrseite ? `${komma(len)} m, ${A.p.optionen[1][1][A.wahl[1]] === 'Ja' ? 'mit' : 'ohne'} Mutter` : text;
  $('[data-info]').innerHTML = [A.menge > 1 ? `${A.menge} × ${s?.preis ? euro(meinPreis(s.preis)) : ''}` : rohrseite ? l : '', len && s?.preis ? `${euro(meinPreis(s.preis) / len)} pro Meter` : ''].filter(Boolean).join('<br>');
  const w = $('[data-was]'); if (w) w.textContent = (A.menge > 1 ? A.menge + ' Stück' : '') + (A.menge > 1 && l ? ', ' : '') + l;
  $('#menge').textContent = A.menge; $('[data-tu=mm]').disabled = A.menge <= 1;
  $$('button[data-tu=kaufen]').forEach(b => { b.disabled = !da; });
  const lg = $('#lager'); lg.className = 'lager' + (da ? '' : ' nein'); lg.innerHTML = `<i></i>${!v ? 'Diese Kombination gibt es nicht' : da ? 'Auf Lager' : !s?.preis ? 'Ohne Preis nicht bestellbar' : 'Zurzeit nicht lieferbar'}`;
  if (rohrseite) {
    const L = p.optionen[0][1].map(meter), n = A.wahl[0], r = $('.lineal');
    $('#lang').textContent = komma(L[n]) + ' m'; r.style.setProperty('--sx', L[n] / 30); r.style.setProperty('--px', 20 + L[n] * 17 + 'px'); r.style.setProperty('--nut', p.optionen[1][1][A.wahl[1]] === 'Ja' ? 1 : 0);
    $('[data-tu=lm]').disabled = n === 0; $('[data-tu=lp]').disabled = n === L.length - 1;
    $$('[data-laenge]').forEach(b => { const an = +b.dataset.laenge === n; b.classList.toggle('an', an); b.setAttribute('aria-pressed', an); });
    $$('[data-ende]').forEach(b => { const an = +b.dataset.ende === A.wahl[1]; b.classList.toggle('an', an); b.setAttribute('aria-pressed', an); });
    strecken.forEach((x, i) => { $$(`[data-s="${i}"],[data-w="${i}"]`).forEach(e => { e.textContent = komma(x) + ' m'; }); });
    const sum = strecken.reduce((a, b) => a + b, 0), z = passend(L, sum), k = $('#nimm');
    $('#summe').textContent = 'Zusammen ' + komma(sum) + ' m'; k.disabled = z < 0 || !sum; k.textContent = !sum ? 'Strecken einstellen' : z < 0 ? 'Länger als 30 m' : komma(L[z]) + ' m ' + (z === n ? 'ist gewählt' : 'übernehmen');
  } else {
    $$('[data-opt]').forEach(b => { const i = +b.dataset.opt, j = +b.dataset.wert, an = A.wahl[i] === j; b.classList.toggle('an', an); b.setAttribute('aria-pressed', an); b.classList.toggle('nein', !p.v.some(v => v[3] && v[4][i] === j && v[4].every((c, k) => k === i || p.optionen.length < 3 && k > i || c === A.wahl[k]))); });
    $('#nr').textContent = [p.marke && 'Marke: ' + p.marke, v?.[1] && 'Artikelnummer ' + v[1]].filter(Boolean).join(' · ');
    $('#gross').innerHTML = p.bild ? `<img src="${media(p.bilder[A.bild], 1000)}" alt="${h(p.name)}">` : ohneBild;
    $$('[data-bild]').forEach(b => b.classList.toggle('an', +b.dataset.bild === A.bild));
    if (szene.anschluss) { const x = anschluss(p, A.wahl), t = JSON.stringify(x?.masse); if (x && t !== szene.zeigt) { szene.zeigt = t; szene.anschluss.sofort(x.masse); } $('[data-drei=anschluss]').hidden = !x; }
  }
}
const einLaenge = n => { const m = [...n.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:m|meter)\b(?!m)/gi)]; return m.length === 1 && !/\d\s*-\s*\d+\s*(m|meter)\b/i.test(n) ? parseFloat(m[0][1].replace(',', '.')) : 0; };
// kürzeste Länge, die reicht; die Liste muss dafür nicht sortiert sein
const passend = (L, s) => L.reduce((b, x, i) => x >= s && (b < 0 || x < L[b]) ? i : b, -1);
function waehle(i, j) {
  A.wahl[i] = j;
  if (!variante()) { const v = A.p.v.filter(v => v[4][i] === j).sort((a, b) => b[3] - a[3])[0]; if (v) A.wahl = [...v[4]]; }
  malen();
}
function beschreibung(html) { // nur Text, Listen und Absätze übernehmen
  const d = new DOMParser().parseFromString(html, 'text/html'), daten = [], teile = [], t = e => e.textContent.replace(/\s+/g, ' ').trim();
  for (const e of d.querySelectorAll('p,li,h1,h2,h3,h4,h5,h6,tr')) {
    if (e.tagName === 'P' && e.closest('li,td')) continue;
    const x = t(e); if (!x || glatt(x) === glatt(A.p.name) || /^(produkt)?(beschreibung|details|informationen|daten)\s*:?$/i.test(x)) continue;
    const m = /^[•\-–✔✅\s]*([^:]{2,34}):\s*(.{1,46})$/.exec(x);
    if (m && !/https?$/.test(m[1]) && !/[.!?]\s/.test(m[2])) daten.push([m[1].trim(), m[2]]);
    else if (e.tagName === 'LI' || /^[•✔✅]/.test(x)) teile.push(['li', x.replace(/^[•✔✅\s]+/, '')]);
    else teile.push([/^H/.test(e.tagName) || (/:$/.test(x) && x.length < 50) ? 'h3' : 'p', x]);
  }
  if (!daten.length && !teile.length && t(d.body)) teile.push(['p', t(d.body)]);
  const nutz = teile.filter(([a], i) => a !== 'h3' || (teile[i + 1] && teile[i + 1][0] !== 'h3'));
  let o = '', li = false; for (const [a, x] of nutz) { if ((a === 'li') !== li) { o += li ? '</ul>' : '<ul>'; li = !li; } o += `<${a}>${h(x)}</${a}>`; } if (li) o += '</ul>';
  return (daten.length ? `<div class="daten">${daten.map(([a, b]) => `<div><b>${h(b)}</b><span>${h(a)}</span></div>`).join('')}</div>` : '') + (o ? `<div class="text">${o}</div>` : '');
}
async function nachladen(a) {
  let x = a.live; if (!x) try { x = await wix.artikel(a.p.id); } catch (e) { console.warn(e); }
  if (A !== a) return; const m = $('#mehr'); if (!m) return;
  if (x) { a.live = x; malen(); }
  const b = x ? beschreibung(x.text) : '<p class="unter">Die Beschreibung lädt gerade nicht. Bitte lade die Seite neu.</p>';
  m.innerHTML = b ? `<div class="w"><h2>${auflaenge(a.p) ? 'Technische Daten' : 'Das solltest du wissen'}</h2>${b}</div>` : ''; if (!b) m.remove();
}

/* Warenkorb */
const pos = () => korb?.lineItems || [], anzahl = () => pos().reduce((s, l) => s + l.quantityInfo.confirmedQuantity, 0);
function zaehler() { const n = anzahl(), b = $('.kk.korb b'); if (b) { b.textContent = n; b.hidden = !n; $('.kk.korb').setAttribute('aria-label', `Warenkorb, ${n} Artikel`); } }
let korbDa = false;
function korbseite() {
  if (!korbDa) return ['Warenkorb', '<p class="laden">Dein Warenkorb lädt …</p>'];
  if (!pos().length) return ['Warenkorb', `<div class="leer"><h1>Dein Warenkorb ist leer.</h1><p class="unter">Tippe im Haus auf das Teil, das dir fehlt.</p><a class="k" href="#/">Teile ansehen</a></div>`];
  const zeilen = pos().map(l => {
    const r = l.source?.catalogReference?.catalogItemId, p = nachId.get(r?.slice(0, 8)), n = l.quantityInfo.confirmedQuantity, name = l.name.translated || l.name.original, bild = l.attributes?.image?.id;
    const info = (l.attributes?.descriptionLines || []).map(d => `${d.name.translated || d.name.original}: ${d.plainText?.translated || d.plainText?.original || ''}`).join(', ');
    const warn = l.status && !['IN_STOCK', 'AVAILABLE'].includes(l.status) ? 'Nicht in dieser Menge lieferbar. Bitte ändere die Menge oder entferne den Artikel.' : l.quantityInfo.requestedQuantity > n ? `Nur noch ${n} lieferbar.` : '';
    return `<div class="pos"><span class="f">${bild ? `<img src="${media(bild, 240)}" alt="">` : ohneBild}</span><div>${p ? `<a href="${link(p)}">${h(name)}</a>` : `<b>${h(name)}</b>`}${info ? `<small>${h(info)}</small>` : ''}</div><span class="s zahl">${euro(+l.pricing.totalPrice.amount)}</span><div class="m"><button type="button" class="rund" data-zeile="${h(l.id)}" data-n="${n - 1}" aria-label="Weniger"${n <= 1 ? ' disabled' : ''}>${ic(I.minus)}</button><b class="zahl">${n}</b><button type="button" class="rund" data-zeile="${h(l.id)}" data-n="${n + 1}" aria-label="Mehr">${ic(I.plus)}</button><button type="button" class="raus" data-zeile="${h(l.id)}" data-n="0">Entfernen</button></div>${warn ? `<p class="warn">${warn}</p>` : ''}</div>`;
  }).join('');
  return ['Warenkorb', `<div class="tint"><div class="w kopfzeile">${pfad(['Warenkorb'])}<h1>Dein Warenkorb</h1></div><div class="w kz"><div>${zeilen}${lieferung()}</div><div class="sum"><div><span>Summe</span><b class="zahl">${euro(+korb.subtotal.amount)}</b></div><p>${rolle ? 'Netto, zzgl. MwSt.' : 'inkl. MwSt.'} Den <a href="${SHOP}/versandinfo">Versand</a> siehst du an der Kasse, bevor du bezahlst.</p><button type="button" class="k gross" data-tu="kasse">Zur Kasse ${ic(I.pfeil)}</button><a class="mehr" href="#/">Weiter einkaufen</a></div></div></div>`];
}
let mt; function melde(t, { schlecht, knopf } = {}) { const m = $('#meldung'); clearTimeout(mt); m.innerHTML = `<div class="${schlecht ? 'schlecht' : ''}"><span>${h(t)}</span>${knopf ? '<a class="k" href="#/korb">Zum Warenkorb</a>' : ''}</div>`; m.style.bottom = $('.unten') && innerWidth <= 960 ? '100px' : ''; mt = setTimeout(() => { m.innerHTML = ''; }, 5000); }
let dran = Promise.resolve();
// Korbaufrufe nacheinander, damit schnelles Tippen keine Menge verliert
const nacheinander = f => dran = dran.then(f).catch(e => { console.warn(e); melde('Das hat nicht geklappt. Bitte versuch es noch einmal.', { schlecht: true }); });
async function kaufen() {
  const v = variante(), n = A.menge, p = A.p; if (!v) return;
  const ks = $$('button[data-tu=kaufen]'); ks.forEach(b => { b.disabled = true; });
  await nacheinander(async () => { korb = await wix.hinein(p.id, v[0], n); korbDa = true; zaehler(); if (location.hash === '#/korb') weg(false); else melde('Liegt im Warenkorb.', { knopf: true }); });
  malen();
}

/* Händlerzugang: die Rolle vergibt nur der Betreiber. Der echte Rabatt entsteht bei Wix; hier wird er nur angezeigt. */
let rolle = null; // { art: 'gewerbe' | 'dropshipping', rabatt: Anteil }
const ROLLE = { gewerbe: 'Gewerbekunde', dropshipping: 'Dropshipping' };
const ZIEL = { an: 'kunde', name: '', strasse: '', plz: '', ort: '', datei: null };
const feld = (k, l, w, ex = '') => `<label class="feld ${w}"><span>${l}</span><input data-ziel="${k}" value="${h(ZIEL[k])}" ${ex}></label>`;
const lieferung = () => rolle?.art !== 'dropshipping' ? '' : `<div class="lief"><h2>Wohin soll es gehen?</h2><div class="enden gruppe">${[['kunde', 'Direkt zu meinem Kunden'], ['ich', 'Zu mir']].map(([k, t]) => `<button type="button" class="ende${ZIEL.an === k ? ' an' : ''}" data-an="${k}" aria-pressed="${ZIEL.an === k}"><span>${t}</span></button>`).join('')}</div>
${ZIEL.an === 'kunde' ? `<div class="felder">${feld('name', 'Name deines Kunden', 'voll')}${feld('strasse', 'Straße und Hausnummer', 'voll')}${feld('plz', 'PLZ', '', 'inputmode="numeric" maxlength="5"')}${feld('ort', 'Ort', '')}</div>
<label class="hoch${ZIEL.datei ? ' da' : ''}"><input type="file" accept="application/pdf" data-datei>${ic(ZIEL.datei ? '<path d="M5 12.500l4.500 4.500L19 7"/>' : '<path d="M12 16V4M7 9l5-5 5 5M4 16v4h16v-4"/>', 30)}<span><b>${ZIEL.datei ? h(ZIEL.datei) : 'Deine Rechnung hochladen'}</b><small>${ZIEL.datei ? 'Antippen, um sie zu ersetzen' : 'Als PDF, für deinen Kunden'}</small></span></label>` : ''}</div>`;
function betriebe() {
  const karte = (f, t, u, p, l, k) => `<div class="zug" style="background:${f}"><h2>${t}</h2><p>${u}</p><ul>${p.map(x => `<li>${ic('<path d="M5 12.500l4.500 4.500L19 7"/>', 24)}<span>${x}</span></li>`).join('')}</ul><a class="k gross" href="${l}">${k}</a></div>`;
  return ['Für Betriebe', `<div class="w kopfzeile">${pfad(['Für Betriebe'])}<h1>Für Betriebe</h1><p class="unter">Frag deinen Zugang an. Wir prüfen ihn und schalten dich frei.</p><div class="zuege">
${karte('#FFE3B8', 'Handwerk und Gewerbe', 'Du baust ein und kaufst für deinen Betrieb.', ['Eigene Preise nach der Anmeldung', 'Alle Preise netto', 'Bestellungen im Konto'], SHOP + '/großhandel', 'Zugang anfragen')}
${karte('var(--tint)', 'Dropshipping', 'Du verkaufst, wir liefern direkt zu deinem Kunden.', ['Lieferadresse bei jeder Bestellung frei wählen', 'Deine Rechnung als PDF hochladen', 'Kein eigenes Lager nötig'], SHOP + '/dropshipping', 'Zugang anfragen')}</div>
<h2 style="margin-top:56px">So läuft es</h2><ol class="ablauf"><li><b>Anfragen</b>Du schickst uns deine Firmendaten.</li><li><b>Freischalten</b>Wir prüfen sie und ordnen dein Konto zu.</li><li><b>Bestellen</b>Du meldest dich an und siehst deine Preise.</li></ol><div style="height:70px"></div></div>`];
}

/* Kundenkonto */
let K = null; const HIER = () => location.origin + location.pathname;
const versandt = { FULFILLED: 'Verschickt', PARTIALLY_FULFILLED: 'Teilweise verschickt', NOT_FULFILLED: 'In Bearbeitung' };
function kontoseite() {
  if (!wix.angemeldet()) return ['Konto', `<div class="leer"><h1>Dein Konto</h1><p class="unter">Melde dich an und sieh deine Bestellungen. Dein Zugang aus dem bisherigen Shop gilt auch hier.</p><button type="button" class="k" data-tu="anmelden">Anmelden oder registrieren</button></div>`];
  if (!K) return ['Konto', '<p class="laden">Dein Konto lädt …</p>'];
  if (K.fehler) return ['Konto', `<div class="leer"><h1>Dein Konto lädt gerade nicht.</h1><button type="button" class="k" data-tu="kontoneu">Noch einmal versuchen</button><button type="button" class="k weiss" data-tu="abmelden">Abmelden</button></div>`];
  const z = K.orders.map(o => `<div class="best"><div><b>Bestellung ${h(o.number)}</b><small>${new Date(o.createdDate).toLocaleDateString('de-DE', { day: 'numeric', month: 'long', year: 'numeric' })}</small></div><span class="st">${o.status === 'CANCELED' ? 'Storniert' : versandt[o.fulfillmentStatus] || ''}</span><b class="zahl">${euro(+o.priceSummary?.total?.amount || 0)}</b><ul>${(o.lineItems || []).map(l => `<li>${l.quantity} × ${h(l.productName?.translated || l.productName?.original)}</li>`).join('')}</ul></div>`).join('');
  return ['Konto', `<div class="tint"><div class="w kopfzeile" style="padding-bottom:70px">${pfad(['Konto'])}<h1>Hallo${K.name ? ' ' + h(K.name) : ''}</h1><p class="unter">${h(K.mail)}</p><h2 style="margin:30px 0 14px">Deine Bestellungen</h2>${z || '<p class="unter">Hier stehen deine Bestellungen, sobald du die erste aufgegeben hast.</p>'}${lieferantenfeld()}<div style="padding-top:22px"><button type="button" class="k weiss" data-tu="abmelden">Abmelden</button></div></div></div>`];
}
/* Lieferanten: Leitungsplaner mit eigenem Namen für ihre Kunden */
let L = { neu: false, text: '' };
function lieferantenfeld() {
  if (!wix.lieferantAn()) return '';
  return `<h2 style="margin:34px 0 8px">Leitungsplaner für deine Kunden</h2><p class="unter">Für Lieferanten: Deine Kunden planen mit deinen Artikeln und deinem Logo.</p>${L.neu ? `<div class="liefer"><label>Name deiner Firma<input id="l-name" autocomplete="organization" maxlength="80"></label><button type="button" class="k" data-tu="l-anfragen">Zugang anfragen</button><label>Oder dein Zugangsschlüssel von uns<input id="l-key" autocomplete="off" maxlength="32"></label><button type="button" class="k weiss" data-tu="l-verbinden">Verbinden</button></div>` : '<button type="button" class="k" data-tu="l-anmelden" style="margin-top:14px">Öffnen</button>'}<p class="unter" role="status">${h(L.text)}</p>`;
}
async function lieferant(weg2) {
  const name = $('#l-name')?.value.trim() || '', key = $('#l-key')?.value.trim() || '';
  if (weg2 === 'anfragen' && !name) return $('#l-name').focus(); if (weg2 === 'verbinden' && !key) return $('#l-key').focus();
  let f; try { f = await wix.lieferant(weg2, { name, key }); } catch (e) { console.warn(e); f = 'Fehler'; }
  if (!f) return;
  L = { neu: L.neu || f === 'kein Konto', text: { 'kein Konto': '', 'Schlüssel': 'Dieser Schlüssel stimmt nicht.', 'schon verbunden': 'Dieses Konto ist schon mit einem anderen Shop-Zugang verbunden.', warten: 'Zu viele Versuche. Bitte in 15 Minuten noch einmal.', anmelden: 'Bitte melde dich im Shop neu an.' }[f] ?? 'Das hat nicht geklappt. Bitte versuch es noch einmal.' };
  weg(false); if (name && $('#l-name')) $('#l-name').value = name;
}
async function ladeKonto() { try { K = await wix.konto(); } catch (e) { console.warn(e); K = { fehler: true }; } if (location.hash === '#/konto') weg(false); }
async function zurueckVomAnmelden(fragment) {
  history.replaceState(null, '', HIER() + '#/konto');
  try {
    const posten = await wix.rueckkehr(fragment);
    if (posten.length && !(await wix.korb())?.lineItems?.length) for (const [p, v, n] of posten) await wix.hinein(p, v, n).catch(e => console.warn(e));
  } catch (e) { console.warn(e); return false; }
  return true;
}

/* AGB und Widerruf: Wortlaut wie an der Kasse des bisherigen Shops, siehe recht.json */
const INFO = { agb: 'AGB', widerruf: 'Widerruf' }; let recht = null;
async function info(a) {
  await null; // erst nach dem Seitenaufbau eintragen, auch wenn der Text schon geladen ist
  try { recht ??= await (await fetch('recht.json')).json(); } catch { recht = null; }
  if (location.hash !== '#/info/' + a) return;
  const zeilen = recht ? recht[a].split('\n').map(x => x.replace(/\u200b/g, '').trim()).filter(Boolean) : [];
  $('#inhalt').innerHTML = `<div class="w kopfzeile" style="padding-bottom:70px">${pfad([INFO[a]])}<h1>${INFO[a]}</h1><div class="text">${zeilen.map(z => /^\d+\. [A-ZÄÖÜ (]+/.test(z) && z.length < 60 || ['Widerrufsrecht der Verbraucher', 'Widerrufsbelehrung', 'Widerrufsformular:', 'Folgen des Widerrufs', 'Gewährleistungsregelung'].includes(z) ? `<h3>${h(z)}</h3>` : `<p>${h(z)}</p>`).join('') || `<p>Der Text lädt gerade nicht. Du findest ihn auch auf <a href="${SHOP}">shop-bkb.de</a>.</p>`}</div></div>`;
}

/* Rahmen und Wege */
function kopf() {
  const n = [...['leitungen', 'anschluss', 'kondensat', 'befestigung', 'dach', 'isolierung', 'werkzeug'].map(i => { const b = BEREICHE.find(b => b.id === i); return [b.name, '#/bereich/' + i]; }), ['Alle Bereiche', '#/alle'], ['bkbCAD X', CAD]];
  $('#kopf').innerHTML = `<div class="w"><div class="oben"><button type="button" class="menue" data-tu="menue" aria-label="Menü" aria-expanded="false">${ic(I.menu, 28)}</button><a href="#/" aria-label="Startseite"><img src="img/logo.png" alt="Shop-BKB.de"></a><div class="suchfeld"><form role="search">${ic(I.such)}<input type="search" aria-label="Suche" placeholder="${handy.matches ? 'Teil oder Maß suchen' : 'Teil oder Maß suchen, zum Beispiel 1/4&quot; + 3/8&quot;'}" autocomplete="off" enterkeyhint="search"></form><div class="treffer" hidden></div></div><a class="kk" href="#/konto">${ic(I.konto, 26)}<span>Konto</span></a><a class="kk korb" href="#/korb">${ic(I.korb, 26)}<span>Warenkorb</span><b hidden></b></a></div><nav class="leiste" aria-label="Bereiche">${n.map(([t, u]) => `<a href="${u}">${t}</a>`).join('')}</nav></div>`;
  $('#fuss').innerHTML = `<div class="w"><img src="img/logo.png" alt=""><div><a href="${SHOP}/versandinfo">Versand</a><a href="#/info/widerruf">Widerruf</a><a href="#/info/agb">AGB</a><a href="${SHOP}/impressum">Datenschutz</a><a href="${SHOP}/impressum">Impressum</a><a href="${SHOP}/about-3">Über uns</a><a href="${SHOP}">Bisheriger Shop</a></div></div>`;
}
function vorschlag() {
  const t = $('.treffer'), q = $('.suchfeld input').value.trim(); if (q.length < 2) { t.hidden = true; return; }
  const r = suche(idx, q); t.hidden = false;
  t.innerHTML = r.length ? r.slice(0, 5).map(p => `<a href="${link(p)}">${p.bild ? `<img src="${media(p.bild, 96)}" alt="">` : '<i class="ohne"></i>'}<span>${h(p.name)}</span><b>${preis(p)}</b></a>`).join('') + (r.length > 5 ? `<a class="alle" href="#/suche/${encodeURIComponent(q)}">Alle ${r.length} Treffer</a>` : '') : '<p>Nichts gefunden. Probier ein Maß oder ein anderes Wort.</p>';
}
const orte = new Map(); let hier = '';
function weg(neu = true) {
  const teile = (location.hash.slice(2) || '').split('/').map(x => { try { return decodeURIComponent(x); } catch { return x; } }), [s, a, b] = teile;
  if (neu) zeige = Math.max(24, orte.get(location.hash)?.zeige || 0);
  if (s !== 'artikel') A = null;
  let r;
  if (!s) r = start();
  else if (s === 'bereich') r = bereich(a, b);
  else if (s === 'alle') r = ['Alle Bereiche', `<div class="w kopfzeile" style="padding-bottom:70px">${pfad(['Alle Bereiche'])}<h1>Alle Bereiche</h1><p class="unter">${P.length} Artikel in ${BEREICHE.length + 1} Bereichen.</p>${bereiche()}<div class="mitte"><a class="k weiss" href="#/bereich/weiteres">Weiteres</a></div></div>`];
  else if (s === 'rohr' && MASSE[a]) { const m = MASSE[a]; r = liste(`Leitungen ${m[0]}" + ${m[1]}"`, P.filter(p => paar(p, m[0], m[1])).sort((x, y) => auflaenge(y) - auflaenge(x) || gut(x, y)), { weg: [['Leitungen', '#/bereich/leitungen']], chips: `<div class="chips roll">${MASSE.map((x, i) => `<a class="c${i === +a ? ' an' : ''}" href="#/rohr/${i}">${x[0]}" + ${x[1]}"</a>`).join('')}</div>` }); }
  else if (s === 'suche') { const q = teile.slice(1).join('/'); r = liste(`Suche: ${q}`, suche(idx, q), { bl: `<p class="unter">Nichts gefunden. Probier ein Maß wie 3/8" oder ein anderes Wort.</p><div style="padding-top:8px">${bereiche()}</div>` }); }
  else if (s === 'artikel') r = artikel(a);
  else if (s === 'korb') r = korbseite();
  else if (s === 'konto') { r = kontoseite(); if (wix.angemeldet() && !K) ladeKonto(); }
  else if (s === 'betriebe') r = betriebe();
  else if (s === 'info' && INFO[a]) { r = [INFO[a], `<p class="laden">${INFO[a]} lädt …</p>`]; info(a); }
  else r = nichts();
  document.title = r[0] + ' | Shop-BKB Testversion'; document.body.className = r[2] || '';
  const m = $('#inhalt'); m.innerHTML = r[1];
  $$('.haus').forEach(e => ort(e, +e.dataset.start));
  $$('nav.leiste a').forEach(l => { if (s && (location.hash + '/').startsWith(l.getAttribute('href') + '/')) l.setAttribute('aria-current', 'page'); else l.removeAttribute('aria-current'); });
  dreiStart();
  if (A) { malen(); nachladen(A); beobachte(); }
  if (neu) { hier = location.hash; const y = zurueck ? orte.get(hier)?.y || 0 : 0; zurueck = false; scrollTo(0, y); }
  frisch();
}
let auge; function beobachte() { auge?.disconnect(); const k = $('.kauf .k.gross'), u = $('.unten'); if (!k || !u) return; auge = new IntersectionObserver(([e]) => u.classList.toggle('da', !e.isIntersecting)); auge.observe(k); }
// Die Listen kommen aus dem gespeicherten Stand; sichtbare Preise werden bei Wix nachgefragt.
const gefragt = new Set();
async function frisch() {
  const ids = [...new Set($$('.a[data-id]').map(e => e.dataset.id).concat($('.haus') ? ORTE.map((_, i) => ART(i)?.id) : []))].filter(i => i && !gefragt.has(i)); if (!ids.length) return;
  ids.forEach(i => gefragt.add(i));
  try {
    for (let n = 0; n < ids.length; n += 100) for (const x of await wix.preise(ids.slice(n, n + 100))) {
      const p = nachId.get(x.id.slice(0, 8)); if (!p || (p.min === x.min && p.max === x.max && p.da === x.da)) continue;
      Object.assign(p, { min: x.min, max: x.max, da: x.da });
      $$(`.a[data-id="${p.id}"] .p`).forEach(e => { e.innerHTML = preis(p); });
      $$('.haus').forEach(e => ort(e, $$('.schild', e).findIndex(s => s.getAttribute('aria-pressed') === 'true')));
    }
  } catch (e) { ids.forEach(i => gefragt.delete(i)); console.warn(e); }
}

let zurueck = false; addEventListener('popstate', () => { zurueck = !geklickt; geklickt = false; });
let geklickt = false; history.scrollRestoration = 'manual';
const merke = () => orte.set(hier, { y: scrollY, zeige });
addEventListener('scroll', () => { if (location.hash === hier) merke(); }, { passive: true });
addEventListener('hashchange', () => { schliess(); $('#meldung').innerHTML = ''; weg(); });
const schliess = () => { const t = $('.treffer'); if (t) t.hidden = true; $('nav.leiste')?.classList.remove('auf'); $('.menue')?.setAttribute('aria-expanded', 'false'); };
document.addEventListener('click', e => {
  if (e.target.closest('a[href^="#/"]')) { geklickt = true; if (e.target.closest('a').getAttribute('href') === location.hash) { geklickt = false; schliess(); scrollTo(0, 0); } if (e.target.closest('#meldung')) $('#meldung').innerHTML = ''; }
  if (e.target.closest('.sprung')) { e.preventDefault(); $('#inhalt').focus(); return; }
  if (!e.target.closest('.suchfeld')) { const t = $('.treffer'); if (t) t.hidden = true; }
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset, tu = d.tu;
  if (d.ort) return ort(b.closest('.haus'), +d.ort);
  if (d.an) { ZIEL.an = d.an; const y = scrollY; weg(false); return scrollTo(0, y); }
  if (d.teil) return tafel3(+d.teil); if (d.groesse) return groesse3(+d.groesse);
  if (d.laenge) return waehle(0, +d.laenge);
  if (d.ende) return waehle(1, +d.ende);
  if (d.opt) return waehle(+d.opt, +d.wert);
  if (d.bild) { A.bild = +d.bild; return malen(); }
  if (d.zeile) { $$('[data-zeile],[data-tu=kasse]').forEach(x => { x.disabled = true; }); return nacheinander(async () => { korb = +d.n ? await wix.menge(d.zeile, +d.n) : await wix.heraus([d.zeile]); zaehler(); }).then(() => location.hash === '#/korb' && weg(false)); }
  if (tu === 'mehr') { zeige += 24; const y = scrollY; weg(false); scrollTo(0, y); return merke(); }
  if (tu === 'menue') { const an = $('nav.leiste').classList.toggle('auf'); return b.setAttribute('aria-expanded', an); }
  if (tu === 'mm' || tu === 'mp') { A.menge = Math.min(999, Math.max(1, A.menge + (tu === 'mp' ? 1 : -1))); return malen(); }
  if (tu === 'lm' || tu === 'lp') return waehle(0, Math.min(A.p.optionen[0][1].length - 1, Math.max(0, A.wahl[0] + (tu === 'lp' ? 1 : -1))));
  if (/^s[mp]\d$/.test(tu)) { const i = +tu[2]; strecken[i] = Math.min(20, Math.max(0, strecken[i] + (tu[1] === 'p' ? .5 : -.5))); szene.weg?.strecken([...strecken], strecken.map(x => komma(x) + ' m')); return malen(); }
  if (tu === 'schraub') { const zu = b.getAttribute('aria-pressed') !== 'true'; szene.boerdel?.auf(zu ? 0 : 1); b.setAttribute('aria-pressed', zu); b.textContent = zu ? 'Auseinanderziehen' : 'Zusammenschrauben'; return; }
  if (tu === 'nimm') { const i = passend(A.p.optionen[0][1].map(meter), strecken.reduce((a, c) => a + c, 0)); if (i >= 0) { waehle(0, i); melde(`${komma(meter(A.p.optionen[0][1][i]))} m gewählt.`); } return; }
  if (tu === 'kaufen') return kaufen();
  if (tu === 'anmelden') { b.disabled = true; return nacheinander(async () => { try { location.href = await wix.anmeldeseite(HIER(), pos().map(l => [l.source?.catalogReference?.catalogItemId, l.source?.catalogReference?.options?.variantId, l.quantityInfo.requestedQuantity])); } finally { b.disabled = false; } }); }
  if (tu === 'abmelden') { b.disabled = true; return nacheinander(async () => { try { location.href = await wix.abmeldeseite(HIER()); } finally { b.disabled = false; } }); }
  if (/^l-/.test(tu)) { b.disabled = true; return lieferant(tu.slice(2)).finally(() => { b.disabled = false; }); }
  if (tu === 'kontoneu') { K = null; return weg(false); }
  if (tu === 'kasse') { b.disabled = true; return nacheinander(async () => { try { location.href = await wix.kasse(korb.id, location.href.split('#')[0]); } finally { b.disabled = false; } }); }
});
document.addEventListener('change', e => { if (e.target.matches('[data-datei]') && e.target.files[0]) { ZIEL.datei = e.target.files[0].name; const y = scrollY; weg(false); scrollTo(0, y); } });
document.addEventListener('input', e => { if (e.target.dataset.ziel) ZIEL[e.target.dataset.ziel] = e.target.value; if (e.target.closest('.suchfeld')) vorschlag(); });
document.addEventListener('focusin', e => { if (e.target.matches('.suchfeld input')) vorschlag(); });
document.addEventListener('submit', e => { e.preventDefault(); const i = $('.suchfeld input'), q = i.value.trim(); if (!q) return; i.blur(); schliess(); geklickt = true; location.hash = '#/suche/' + encodeURIComponent(q); });
document.addEventListener('keydown', e => {
  const t = $('.treffer'); if (!t || t.hidden) return; const l = $$('a', t); let n = l.findIndex(a => a.classList.contains('an'));
  if (e.key === 'Escape') t.hidden = true;
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); l[n]?.classList.remove('an'); n = (n + (e.key === 'ArrowDown' ? 1 : -1) + l.length) % l.length; l[n]?.classList.add('an'); }
  else if (e.key === 'Enter' && n >= 0) { e.preventDefault(); l[n].click(); }
});
handy.addEventListener('change', () => { kopf(); zaehler(); weg(false); });
addEventListener('pageshow', e => { if (e.persisted) holKorb(); });
const holKorb = () => nacheinander(async () => { try { korb = await wix.korb(); } finally { korbDa = true; } zaehler(); if (location.hash === '#/korb') weg(false); });

// nur auf dem eigenen Rechner: Ansicht für Bilder mit Beispielrabatt
if (location.hostname === '127.0.0.1') { const m = /rolle=(gewerbe|dropshipping)/.exec(location.search); if (m) rolle = { art: m[1], rabatt: .25 }; }
kopf();
const anm = /[#&](code|error)=/.test(location.hash) && location.hash.includes('state=') ? await zurueckVomAnmelden(location.hash.slice(1)) : null;
try {
  const d = await (await fetch('daten.json')).json(); KAT = d.kat;
  EINBAU = d.E || {}; P = d.P.map(([id, name, slug, bilder, kat, marke, min, max, da, optionen, extra, v]) => ({ id, name, slug, bilder: bilder.map(b => b[0]), bild: bilder[0]?.[0], kat, marke, min, max, da: !!da, optionen, extra, v, worte: kat.map(k => KAT[k] || '').join(' ') + ' ' + marke + ' ' + v.map(x => x[1]).join(' ') }));
  P.forEach(p => { nachId.set(p.id.slice(0, 8), p); nachSlug.set(p.slug, p); });
  P = P.filter(p => p.min > 0); idx = index(P);
  weg(); holKorb(); if (anm === false) melde('Die Anmeldung hat nicht geklappt. Bitte versuch es noch einmal.', { schlecht: true });
} catch (e) { console.error(e); $('#inhalt').innerHTML = `<p class="laden">Der Shop lädt gerade nicht. Bitte lade die Seite neu oder nutze <a href="${SHOP}">www.shop-bkb.de</a>.</p>`; }
