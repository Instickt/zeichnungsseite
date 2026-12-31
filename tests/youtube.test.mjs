import { describe, expect, it } from 'vitest';
import { auftrag, hochladen } from '../scripts/youtube/hochladen.mjs';

const video = 'https://raw.githubusercontent.com/instickt/zeichnungsseite/abc/v.mp4';
const jetzt = Date.parse('2027-01-01T12:00:00Z');
const ein = { video, titel: 'Folge 11', text: 'Werbung. Test', termin: '2027-01-05T19:57:00+01:00' };
const env = { YT_CLIENT_ID: 'a', YT_CLIENT_SECRET: 'b', YT_REFRESH_TOKEN: 'c', YT_CHANNEL_ID: 'UC1' };
const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(88)]);

/** Nachgemachtes YouTube. `puts` sind die Antworten auf das Senden der Datei, der Reihe nach. */
function youtube({ titel = [], kanal = 'UC1', puts = [], status } = {}) {
  const log = [];
  let body;
  const ok = (d, init) => new Response(JSON.stringify(d), init);
  const hole = async (url, o = {}) => {
    log.push({ url, ...o });
    if (url.includes('oauth2')) return ok({ access_token: 't' });
    if (url.includes('/channels')) return ok({ items: [{ id: kanal, snippet: { title: 'Shop' }, contentDetails: { relatedPlaylists: { uploads: 'UU1' } } }] });
    if (url.includes('/playlistItems')) return ok({ items: titel.map((t) => ({ snippet: { title: t, resourceId: { videoId: 'alt' } } })) });
    if (url === video) return new Response(mp4);
    if (url.includes('uploadType')) { body = JSON.parse(o.body); return new Response(null, { headers: { location: 'https://ziel' } }); }
    if (url === 'https://ziel') { const p = puts.shift(); if (p === 'weg') throw new Error('Netz'); return p ?? ok({ id: 'neu' }); }
    if (url.includes('/videos?')) return ok({ items: [{ status: status ?? body.status }] });
    throw new Error(url);
  };
  return { log, hole, pause: async () => {}, jetzt, starts: () => log.filter((l) => l.url.includes('uploadType')).length };
}

describe('YouTube-Uploader', () => {
  it('macht aus dem Termin ein privates Video mit publishAt', () => {
    expect(auftrag(ein, jetzt).body.status).toEqual({ privacyStatus: 'private', publishAt: '2027-01-05T18:57:00.000Z', selfDeclaredMadeForKids: false, containsSyntheticMedia: true });
  });
  it.each([
    [{ video: 'https://example.com/v.mp4' }], [{ video: `${video.split('abc')[0]}../../fremd/v.mp4` }], [{ titel: '' }], [{ titel: 'x'.repeat(101) }],
    [{ text: 'a <b>' }], [{ termin: '2027-01-05T19:57' }], [{ termin: '2027-02-30T19:57:00+01:00' }], [{ termin: '2027-01-01T12:05:00Z' }], [{ termin: '', sichtbarkeit: 'x' }],
  ])('lehnt %j ab', (falsch) => { expect(() => auftrag({ ...ein, ...falsch }, jetzt)).toThrow(); });
  it('ist ohne Angabe privat', () => { expect(auftrag({ ...ein, termin: '' }, jetzt).body.status.privacyStatus).toBe('private'); });

  it('lädt hoch und liest nach', async () => {
    const y = youtube();
    expect(await hochladen(ein, env, y)).toMatchObject({ link: 'https://youtu.be/neu', warnungen: [] });
  });
  it('lädt bei der Probe, beim falschen Kanal und bei gleichem Titel nichts hoch', async () => {
    const probe = youtube();
    expect(await hochladen({ ...ein, probe: true }, env, probe)).toMatchObject({ probe: true, bytes: 100 });
    const fremd = youtube({ kanal: 'UC2' });
    await expect(hochladen(ein, env, fremd)).rejects.toThrow('Falscher Kanal');
    const doppelt = youtube({ titel: ['Folge 11'] });
    await expect(hochladen(ein, env, doppelt)).rejects.toThrow('schon da');
    expect([probe, fremd, doppelt].map((y) => y.starts())).toEqual([0, 0, 0]);
  });
  it('macht nach einem Abbruch an derselben Stelle weiter', async () => {
    const y = youtube({ puts: ['weg', new Response(null, { status: 308, headers: { range: 'bytes=0-39' } })] });
    await hochladen(ein, env, y);
    const letzter = y.log.filter((l) => l.url === 'https://ziel').at(-1);
    expect(letzter.headers['Content-Range']).toBe('bytes 40-99/100');
    expect(letzter.body.length).toBe(60);
    expect(letzter.headers['Content-Type']).toBe('video/mp4');
    expect(y.starts()).toBe(1);
  });
  it('warnt, wenn YouTube den Termin nicht übernimmt', async () => {
    const r = await hochladen(ein, env, youtube({ status: { privacyStatus: 'private' } }));
    expect(r.warnungen).toHaveLength(1);
  });
});
