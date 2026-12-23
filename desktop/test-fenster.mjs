/** Beim Start kommt zuerst das Ladebild: auf das Fenster mit der Startseite warten, bis es sichtbar ist */
export async function programWindow(app) {
  const own = (p) => p.url().startsWith("https://instickt.github.io/zeichnungsseite/");
  for (const end = Date.now() + 40000; Date.now() < end; await new Promise((x) => setTimeout(x, 50))) {
    const page = app.windows().find(own);
    if (page && app.windows().length === 1) return page;
  }
  throw new Error("Das Programmfenster ist nach dem Ladebild nicht erschienen.");
}
