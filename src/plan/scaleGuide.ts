/**
 * „Zuerst den Maßstab festlegen“: Erklärung links neben der Zeichenfläche, solange ein
 * hochgeladener Plan/ein Foto noch keinen Maßstab hat. Mit kleiner Animation (eigenes SVG),
 * die zeigt, wie eine bekannte Strecke nachgezogen und ihre Länge eingetragen wird.
 */

/** Werkzeuge, die erst nach dem Maßstab benutzt werden dürfen. */
export const NEEDS_SCALE = new Set(["pipe", "smart", "duct", "cable", "fitting", "device", "note", "building", "sketch", "roof", "heat", "stand"]);

/** Kleine Endlos-Animation (6 s): Plan → Strecke nachziehen → „30 m“ eintragen → Rohr mit richtiger Länge. */
export const SCALE_ANIMATION_SVG = `
<svg viewBox="0 0 260 170" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Animation: bekannte Strecke nachziehen, Länge eintragen, danach stimmen alle Längen">
  <rect x="0" y="0" width="260" height="170" rx="10" fill="#f4f6f8"/>
  <g stroke="#2b3036" stroke-width="3" fill="none">
    <path d="M30 30 H230 V130 H30 Z"/>
    <path d="M120 30 V75" stroke-width="2"/>
  </g>
  <text x="130" y="152" font-size="11" text-anchor="middle" fill="#5b636c" font-family="sans-serif">Wand laut Plan: 30 m</text>
  <!-- Strecke nachziehen -->
  <line x1="30" y1="130" x2="30" y2="130" stroke="#e0402b" stroke-width="4" stroke-linecap="round">
    <animate attributeName="x2" dur="6s" repeatCount="indefinite" keyTimes="0;0.08;0.33;1" values="30;30;230;230"/>
  </line>
  <circle r="6" fill="#e0402b" fill-opacity="0.35" stroke="#e0402b" stroke-width="1.5" cy="130">
    <animate attributeName="cx" dur="6s" repeatCount="indefinite" keyTimes="0;0.08;0.33;1" values="30;30;230;230"/>
    <animate attributeName="opacity" dur="6s" repeatCount="indefinite" keyTimes="0;0.36;0.4;1" values="1;1;0;0"/>
  </circle>
  <!-- Länge eintragen -->
  <g opacity="0">
    <animate attributeName="opacity" dur="6s" repeatCount="indefinite" keyTimes="0;0.38;0.42;0.62;0.66;1" values="0;0;1;1;0;0"/>
    <rect x="80" y="92" width="100" height="26" rx="5" fill="#fff" stroke="#3a7bd5" stroke-width="2"/>
    <text x="90" y="110" font-size="13" fill="#1d2329" font-family="sans-serif">Länge: 30 m</text>
  </g>
  <!-- Ergebnis: Rohr mit richtiger Länge -->
  <g opacity="0">
    <animate attributeName="opacity" dur="6s" repeatCount="indefinite" keyTimes="0;0.66;0.7;0.97;1" values="0;0;1;1;0"/>
    <path d="M45 50 H105 V112 H215" stroke="#3a7bd5" stroke-width="5" fill="none" stroke-linejoin="round"/>
    <rect x="132" y="96" width="62" height="14" rx="3" fill="#3a7bd5"/>
    <text x="163" y="107" font-size="10" text-anchor="middle" fill="#fff" font-family="sans-serif">Rohr 34,8 m</text>
    <circle cx="214" cy="48" r="11" fill="#2e9e5b"/>
    <path d="M208 48 l4 4 l8 -9" stroke="#fff" stroke-width="2.5" fill="none" stroke-linecap="round"/>
  </g>
</svg>`;

export interface ScaleGuideEnv {
  /** Startet das Werkzeug „Maßstab festlegen“. */
  startCalibrate: () => void;
}

/** Baut die Erklärungs-Karte. */
export function buildScaleGuide(env: ScaleGuideEnv): HTMLElement {
  const box = document.createElement("section");
  box.id = "pl-scale-guide";
  box.className = "pl-scale-guide";
  box.setAttribute("aria-label", "Zuerst den Maßstab festlegen");
  box.hidden = true;
  box.innerHTML = `
    <h2>Zuerst den Maßstab festlegen</h2>
    <p class="pl-sg-short">Zieh im Plan eine Strecke nach, deren Länge du kennst. Danach trägst du die Länge ein.</p>
    <div class="pl-sg-anim">${SCALE_ANIMATION_SVG}</div>
    <p class="pl-sg-why"><strong>Warum?</strong> Ein hochgeladener Plan oder ein Foto kennt keine echten Längen.
      Erst mit dem Maßstab weiß das Programm, wie viele Meter ein Stück im Bild sind. Dann stimmen
      Rohr- und Kanallängen, Gerätegrößen, Stückliste und Angebot.</p>
    <ol class="pl-sg-steps">
      <li>Eine Strecke im Plan nachziehen, deren echte Länge du kennst, z. B. eine bemaßte Hallenwand.</li>
      <li>Im Fenster an der Strecke die echte Länge eintragen und übernehmen.</li>
      <li>Fertig: Danach sind alle Zeichenwerkzeuge frei.</li>
    </ol>
    <button type="button" class="primary" id="pl-sg-start">Strecke jetzt nachziehen</button>
    <p class="pl-sg-alt">Kein Maß bekannt? Rechts unter „Maßstab“ geht es auch über die Bildgröße oder den Planmaßstab des PDF.</p>
    <p class="pl-sg-lock">Leitungen, Kanäle, Formteile und Geräte lassen sich erst setzen, wenn der Maßstab festgelegt ist.</p>`;
  // Handy und Tablet: Beim Nachziehen verschwindet die Karte, sonst verdeckt sie den Plan
  const shrink = () => box.classList.add("is-on");
  document.addEventListener("pointerdown", (e) => { if (!box.hidden && (e.target as Element).closest?.("svg.drawing-svg")) shrink(); }, true);
  box.querySelector("#pl-sg-start")!.addEventListener("click", () => { shrink(); env.startCalibrate(); });
  return box;
}
