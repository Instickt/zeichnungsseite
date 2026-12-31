// Lädt ein Video über die YouTube Data API auf den Kanal des Shops, sofort oder mit Termin.
// Gestartet wird es über .github/workflows/youtube.yml, Anleitung in scripts/youtube/LIESMICH.md.
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const API = 'https://www.googleapis.com/youtube/v3';
const UPLOAD = 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status';
/** Nur eigene Videos: aus diesem Repository oder aus dem Speicher von Buffer. */
const QUELLEN = [
  'https://raw.githubusercontent.com/instickt/zeichnungsseite/',
  'https://buffer-media-uploads.s3.amazonaws.com/6b2972bd381a34be54e1a462/',
];
const MAX_BYTES = 500 * 1024 * 1024;
const warte = (ms) => new Promise((r) => setTimeout(r, ms));

/** Prüft die Angaben und baut daraus die Anfrage an YouTube. Wirft bei jedem Fehler, bevor etwas hochgeht. */
export function auftrag(ein, jetzt = Date.now()) {
  const video = new URL(ein.video ?? '').href;
  if (!QUELLEN.some((q) => video.startsWith(q))) throw new Error('Das Video liegt nicht in einer erlaubten Quelle.');
  const titel = (ein.titel ?? '').trim();
  const text = (ein.text ?? '').trim();
  if (!titel || [...titel].length > 100) throw new Error('Der Titel braucht 1 bis 100 Zeichen.');
  if (Buffer.byteLength(text) > 5000) throw new Error('Der Text ist länger als 5000 Bytes.');
  if (/[<>]/.test(titel + text)) throw new Error('Spitze Klammern sind in Titel und Text nicht erlaubt.');

  const status = { selfDeclaredMadeForKids: false, containsSyntheticMedia: true };
  const termin = (ein.termin ?? '').trim();
  if (termin) {
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(Z|[+-]\d\d:\d\d)$/.test(termin) || Number.isNaN(Date.parse(termin)))
      throw new Error('Der Termin braucht Datum, Uhrzeit und Zeitzone, zum Beispiel 2027-01-05T19:57:00+01:00.');
    // Den 30. Februar macht Date.parse sonst still zum 2. März.
    const tag = termin.slice(0, 10);
    if (new Date(`${tag}T00:00:00Z`).toISOString().slice(0, 10) !== tag) throw new Error('Diesen Tag gibt es nicht.');
    if (Date.parse(termin) < jetzt + 15 * 60_000) throw new Error('Der Termin muss mindestens 15 Minuten in der Zukunft liegen.');
    status.privacyStatus = 'private'; // YouTube stellt es zum Termin selbst auf öffentlich.
    status.publishAt = new Date(termin).toISOString();
  } else {
    const sicht = { privat: 'private', 'nicht gelistet': 'unlisted', öffentlich: 'public' }[ein.sichtbarkeit || 'privat'];
    if (!sicht) throw new Error('Sichtbarkeit unbekannt.');
    status.privacyStatus = sicht;
  }
  return { video, body: { snippet: { title: titel, description: text, categoryId: '24', defaultLanguage: 'de', defaultAudioLanguage: 'de' }, status } };
}

async function json(antwort, wobei) {
  const text = await antwort.text();
  let daten = {};
  try { daten = JSON.parse(text); } catch { /* keine JSON-Antwort */ }
  if (antwort.ok) return daten;
  const grund = daten.error?.errors?.[0]?.reason ?? daten.error?.status ?? daten.error ?? '';
  const mehr = daten.error?.message ?? daten.error_description ?? '';
  throw new Error(`${wobei}: ${antwort.status} ${typeof grund === 'string' ? grund : ''} ${mehr}`.trim());
}

async function anmelden(env, hole) {
  for (const name of ['YT_CLIENT_ID', 'YT_CLIENT_SECRET', 'YT_REFRESH_TOKEN', 'YT_CHANNEL_ID'])
    if (!env[name]) throw new Error(`${name} fehlt in den Einstellungen des Repositorys.`);
  const d = await json(await hole('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: env.YT_CLIENT_ID, client_secret: env.YT_CLIENT_SECRET, refresh_token: env.YT_REFRESH_TOKEN, grant_type: 'refresh_token' }),
  }), 'Anmeldung bei Google');
  return d.access_token;
}

/** Schickt die Datei. Bricht die Leitung ab, geht es an derselben Stelle weiter, nie mit einem zweiten Upload. */
async function senden(ziel, daten, kopf, hole, pause) {
  let ab = 0;
  for (let versuch = 0; versuch < 6; versuch++) {
    if (versuch) {
      await pause(2 ** versuch * 1000);
      const stand = await hole(ziel, { method: 'PUT', headers: { ...kopf, 'Content-Range': `bytes */${daten.length}` } }).catch(() => null);
      if (!stand || stand.status >= 500) continue;
      if (stand.status !== 308) return json(stand, 'Hochladen');
      const bereich = stand.headers.get('range');
      ab = bereich ? Number(bereich.split('-')[1]) + 1 : 0;
    }
    const r = await hole(ziel, {
      method: 'PUT',
      headers: { ...kopf, 'Content-Type': 'video/mp4', 'Content-Range': `bytes ${ab}-${daten.length - 1}/${daten.length}` },
      body: daten.subarray(ab),
    }).catch(() => null);
    if (r && r.status < 500 && r.status !== 308) return json(r, 'Hochladen');
  }
  throw new Error('Hochladen abgebrochen. Bitte zuerst in YouTube Studio nachsehen, ob das Video schon da ist.');
}

export async function hochladen(ein, env, { hole = fetch, pause = warte, jetzt = Date.now() } = {}) {
  const { video, body } = auftrag(ein, jetzt);
  const kopf = { Authorization: `Bearer ${await anmelden(env, hole)}` };

  const kanal = (await json(await hole(`${API}/channels?part=snippet,contentDetails&mine=true`, { headers: kopf }), 'Kanal lesen')).items?.[0];
  if (kanal?.id !== env.YT_CHANNEL_ID) throw new Error(`Falscher Kanal: angemeldet ist ${kanal?.snippet?.title ?? 'keiner'}.`);
  const liste = kanal.contentDetails.relatedPlaylists.uploads;
  const da = await hole(`${API}/playlistItems?part=snippet&maxResults=50&playlistId=${liste}`, { headers: kopf });
  // Ein Kanal ohne Videos hat noch keine Liste, dann kommt 404.
  const letzte = da.status === 404 ? [] : (await json(da, 'Letzte Videos lesen')).items ?? [];
  const doppelt = letzte.find((v) => v.snippet.title === body.snippet.title);
  if (doppelt) throw new Error(`Ein Video mit diesem Titel ist schon da: https://youtu.be/${doppelt.snippet.resourceId.videoId}`);

  const datei = await hole(video);
  if (!datei.ok) throw new Error(`Video nicht gefunden: ${datei.status}`);
  if (Number(datei.headers.get('content-length')) > MAX_BYTES) throw new Error('Das Video ist zu groß.');
  const daten = Buffer.from(await datei.arrayBuffer());
  if (daten.subarray(4, 8).toString('latin1') !== 'ftyp') throw new Error('Die Datei ist kein MP4-Video.');
  if (ein.probe) return { probe: true, kanal: kanal.snippet.title, bytes: daten.length };

  const start = await hole(UPLOAD, {
    method: 'POST',
    headers: { ...kopf, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Length': String(daten.length), 'X-Upload-Content-Type': 'video/mp4' },
    body: JSON.stringify(body),
  });
  const ziel = start.headers.get('location');
  if (!start.ok || !ziel) { await json(start, 'Hochladen beginnen'); throw new Error('YouTube hat keine Adresse zum Hochladen genannt.'); }
  const neu = await senden(ziel, daten, kopf, hole, pause);

  // Nachlesen, ob YouTube Sichtbarkeit und Termin wirklich so übernommen hat. Oben ist das Video da schon.
  const link = `https://youtu.be/${neu.id}`;
  const warnungen = [];
  try {
    const s = (await json(await hole(`${API}/videos?part=status&id=${neu.id}`, { headers: kopf }), 'Nachlesen')).items?.[0]?.status;
    if (s?.privacyStatus !== body.status.privacyStatus) warnungen.push(`Sichtbarkeit ist „${s?.privacyStatus}“ statt „${body.status.privacyStatus}“.`);
    if (body.status.publishAt && Date.parse(s?.publishAt) !== Date.parse(body.status.publishAt)) warnungen.push('Der Termin wurde nicht übernommen.');
  } catch (e) { warnungen.push(`Nachlesen ging nicht: ${e.message}`); }
  return { kanal: kanal.snippet.title, link, termin: body.status.publishAt, sichtbarkeit: body.status.privacyStatus, warnungen };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const e = process.env;
  try {
    const r = await hochladen({ video: e.VIDEO, titel: e.TITEL, text: e.TEXT, termin: e.TERMIN, sichtbarkeit: e.SICHTBARKEIT, probe: e.PROBE !== 'false' }, e);
    const zeilen = r.probe
      ? [`Probe in Ordnung. Kanal: ${r.kanal}, Video: ${(r.bytes / 1e6).toFixed(1)} MB. Es wurde nichts hochgeladen.`]
      : [`Hochgeladen auf ${r.kanal}: ${r.link}`, r.termin ? `Öffentlich ab ${r.termin}` : `Sichtbarkeit: ${r.sichtbarkeit}`, ...r.warnungen.map((w) => `ACHTUNG: ${w}`)];
    console.log(zeilen.join('\n'));
    if (e.GITHUB_STEP_SUMMARY) appendFileSync(e.GITHUB_STEP_SUMMARY, zeilen.join('\n\n') + '\n');
    if (r.warnungen?.length) process.exitCode = 1;
  } catch (f) {
    console.error(`Nicht hochgeladen oder nicht bestätigt. ${f.message}`);
    process.exitCode = 1;
  }
}
