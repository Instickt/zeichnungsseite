# Videos selbst auf YouTube hochladen

Ersetzt Buffer für YouTube. Claude startet den Ablauf „YouTube, Video hochladen“, das Video geht sofort zu YouTube, und YouTube
veröffentlicht es zum Termin selbst. Kosten: keine. Google erlaubt 100 Uploads am Tag über die Schnittstelle.

## Einmal einrichten (macht der Betreiber, etwa eine Viertelstunde)

1. In der [Google Cloud Console](https://console.cloud.google.com/projectcreate) ein neues Projekt anlegen. Eine Zahlungsart ist nicht nötig.
2. Die [YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com) aktivieren.
3. Unter [Google Auth Platform](https://console.cloud.google.com/auth/overview) den Zustimmungsbildschirm anlegen, Zielgruppe „Extern“. Danach unter
   „Zielgruppe“ auf **„App veröffentlichen“** gehen. Bleibt sie auf „Test“, läuft die Anmeldung nach 7 Tagen ab.
4. Unter „Clients“ einen OAuth-Client vom Typ „Webanwendung“ anlegen, Weiterleitungsadresse `https://developers.google.com/oauthplayground`.
5. Im [OAuth Playground](https://developers.google.com/oauthplayground) oben rechts beim Zahnrad „Use your own OAuth credentials“ anhaken und
   Client-ID und Clientschlüssel eintragen. Links diese beiden Bereiche eingeben, mit Leerzeichen getrennt, und bestätigen:
   `https://www.googleapis.com/auth/youtube.upload https://www.googleapis.com/auth/youtube.readonly`
   Beim Anmelden den **Kanal des Shops** wählen. Google warnt, dass die App nicht geprüft ist. Das ist die eigene App, also „Erweitert“ und weiter.
   Danach „Exchange authorization code for tokens“ drücken.
6. In den [Secrets des Repositorys](https://github.com/instickt/zeichnungsseite/settings/secrets/actions) anlegen: `YT_CLIENT_ID`, `YT_CLIENT_SECRET`,
   `YT_REFRESH_TOKEN`. Unter „Variables“: `YT_CHANNEL_ID` (steht in YouTube unter Einstellungen, Erweiterte Einstellungen).

Die drei Secrets nie in einen Chat oder ins Repository schreiben, das Repository ist öffentlich.

## Hochladen (macht Claude)

    gh api -X POST repos/instickt/zeichnungsseite/actions/workflows/youtube.yml/dispatches --input auftrag.json

`auftrag.json`:

    { "ref": "main", "inputs": { "video": "https://raw.githubusercontent.com/instickt/zeichnungsseite/<commit>/…/video.mp4",
      "titel": "…", "text": "Werbung. …", "termin": "2027-01-05T19:57:00+01:00", "probe": "true" } }

- Zuerst mit `"probe": "true"`. Das prüft Anmeldung, Kanal, Titel und Video und lädt nichts hoch. Dann mit `"probe": "false"`.
- Erlaubt sind Videos aus diesem Repository und aus dem Speicher von Buffer.
- Ist ein Titel unter den letzten 50 Videos schon da, bricht der Lauf ab. So kommt nichts doppelt.
- Der KI-Hinweis ist immer an, „für Kinder“ immer aus. Der Text beginnt bei Werbung weiter mit „Werbung.“.
- Den Beitrag vorher in Buffer für YouTube auf Entwurf stellen, sonst geht er später noch einmal raus.
- Der erste echte Upload läuft als „privat“ ohne Termin. Google hat die Sperre für ungeprüfte Projekte am 2.11.2026 aufgehoben
  ([Änderungsliste](https://developers.google.com/youtube/data/revision_history)). Ob es auch hier klappt, zeigt danach der erste öffentliche Upload.
