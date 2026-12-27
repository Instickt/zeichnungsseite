// Electron lädt von selbst ein Wörterbuch für die Sprache von Windows, und zwar von einem Google-Server. Das geschieht auch dann, wenn die
// Prüfung in den Fenstern aus ist. Ohne Zustimmung soll das nie passieren (Datenschutz, 27.12.2026).
const LANGUAGES = ["de", "en-US"];
/** Muss für jeden Speicher (session) laufen, bevor sein erstes Fenster entsteht */
function spelling(ses, on) {
  ses.setSpellCheckerLanguages(on ? LANGUAGES : []);
  ses.setSpellCheckerEnabled(on);
}
module.exports = { spelling };
