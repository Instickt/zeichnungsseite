/**
 * Bewegte Hinweisbilder nur laufen lassen, solange man sie sieht. Am Handy stehen sie meist in der zugeschobenen Leiste
 * und haben sonst bei jedem Bild Rechenzeit und Akku gekostet. Neue Bilder (Klasse „pl-help-anim“) sind automatisch dabei.
 */
if (typeof document !== "undefined" && "IntersectionObserver" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const seen = new WeakSet<Element>(), found = document.getElementsByClassName("pl-help-anim");
  const io = new IntersectionObserver((l) => { for (const e of l) { const s = e.target as SVGSVGElement; if (e.isIntersecting) s.unpauseAnimations?.(); else if (s.isConnected) s.pauseAnimations?.(); else { io.unobserve(s); seen.delete(s); } } });
  const look = () => { for (const s of found) if (!seen.has(s)) { seen.add(s); io.observe(s); } };
  setInterval(look, 700); look();
}
