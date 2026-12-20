/**
 * Übliche CAD-Mausbedienung für alle 3D-Ansichten (wie in gängigen CAD-Programmen):
 * Mausrad gedrückt halten und ziehen = Ansicht drehen – auch mit Strg oder Umschalt;
 * rechte Maustaste = verschieben; Mausrad drehen = zoomen.
 */
import * as THREE from "three";
import type { OrbitControls } from "three/addons/controls/OrbitControls.js";

export const TOUCH_HINT_HTML = "<b>Drehen:</b> 1 Finger · <b>Verschieben und Zoomen:</b> 2 Finger";
export const MOUSE_HINT_HTML = "<b>Drehen:</b> Mausrad gedrückt halten (auch <kbd>Strg</kbd>) oder Doppelklick ins Leere und halten · <b>Verschieben:</b> rechte Taste · <b>Zoomen:</b> Rad";

export function cadMouse(el: HTMLElement, controls: OrbitControls): void {
  controls.mouseButtons = { ...controls.mouseButtons, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN };
  // Strg/Umschalt würden in OrbitControls aus „Drehen“ ein „Verschieben“ machen – hier bleibt es Drehen
  el.addEventListener("pointerdown", (e) => {
    if (e.button !== 1 || !(e.ctrlKey || e.shiftKey || e.metaKey) || !e.isTrusted) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, cancelable: true, composed: true, pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: e.isPrimary, button: 1, buttons: e.buttons, clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY }));
  }, { capture: true });
  // kein Bildlauf-Symbol des Browsers beim Drücken des Mausrads
  el.addEventListener("mousedown", (e) => { if (e.button === 1) e.preventDefault(); });
}

/** sichtbarer Hinweis unten in der 3D-Ansicht */
export function mouseHint(host: HTMLElement, id: string): HTMLElement {
  const d = document.createElement("div");
  d.className = "cad-mousehint";
  d.id = id;
  d.innerHTML = document.documentElement.classList.contains("m") ? TOUCH_HINT_HTML : MOUSE_HINT_HTML;
  host.append(d);
  return d;
}
