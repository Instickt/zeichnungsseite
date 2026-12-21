/**
 * Eigene, schlichte Liniensymbole für bkbCAD X (24 × 24, nur Striche).
 * Bewusst selbst gezeichnet – keine Symbole, Logos oder Grafiken anderer CAD-Anbieter.
 */
export const ICONS: Record<string, string> = {
  new: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M12 11v6M9 14h6"/>',
  open: '<path d="M3 7h6l2 2h10v10H3z"/><path d="M3 11h18"/>',
  share: '<circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="5.5" r="2.6"/><circle cx="18" cy="18.5" r="2.6"/><path d="M8.3 10.8 15.7 6.8M8.3 13.2l7.4 4"/>',
  save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4"/><rect x="8" y="13" width="8" height="5"/>',
  undo: '<path d="M9 7 5 11l4 4"/><path d="M5 11h9a5 5 0 0 1 0 10h-3"/>',
  redo: '<path d="m15 7 4 4-4 4"/><path d="M19 11h-9a5 5 0 0 0 0 10h3"/>',
  delete: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/><path d="M10 11v6M14 11v6"/>',
  select: '<path d="M6 3v15l4-4 3 7 2.5-1-3-7h6z"/>',
  sketch: '<path d="M4 20c3-1 4-6 7-6s3 4 6 3"/><path d="m14 4 4 4-8 8H6v-4z"/>',
  contour: '<path d="M4 18 6 6l9-2 5 7-4 8z"/><circle cx="4" cy="18" r="1.4"/><circle cx="6" cy="6" r="1.4"/><circle cx="15" cy="4" r="1.4"/><circle cx="20" cy="11" r="1.4"/><circle cx="16" cy="19" r="1.4"/>',
  rect: '<rect x="4" y="6" width="16" height="12"/><circle cx="4" cy="6" r="1.4"/><circle cx="20" cy="18" r="1.4"/>',
  hole: '<circle cx="12" cy="12" r="6"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/>',
  langloch: '<path d="M8 8h8a4 4 0 0 1 0 8H8a4 4 0 0 1 0-8z"/><path d="M8 12h8" stroke-dasharray="2 2"/>',
  slot: '<rect x="3" y="5" width="18" height="14"/><path d="M9 10h6a2 2 0 0 1 0 4H9a2 2 0 0 1 0-4z"/>',
  step: '<path d="M3 17h18v3H3z"/><path d="M3 17V9h10v8"/><path d="M13 13h8"/>',
  notch: '<path d="M3 6h7v6h4V6h7v12H3z"/>',
  recognize: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/><path d="M8 14c2-4 4 2 8-3"/>',
  plate: '<path d="M4 9l8-4 8 4-8 4z"/><path d="M4 9v3l8 4 8-4V9"/>',
  shaft: '<rect x="3" y="9" width="5" height="6"/><rect x="8" y="7" width="8" height="10"/><rect x="16" y="10" width="5" height="4"/><path d="M2 12h20" stroke-dasharray="3 2"/>',
  sheet: '<rect x="3" y="4" width="18" height="16"/><path d="M12 15h9M12 15v5M16 15v5"/><path d="M6 8h6v4H6z"/>',
  "zoom-in": '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5M8 10.5h5M10.5 8v5"/>',
  "zoom-out": '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5M8 10.5h5"/>',
  fit: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><rect x="8" y="8" width="8" height="8"/>',
  grid: '<path d="M4 4h16v16H4zM4 10h16M4 15h16M10 4v16M15 4v16"/>',
  snap: '<path d="M6 4v8a6 6 0 0 0 12 0V4h-4v8a2 2 0 0 1-4 0V4z"/><path d="M6 8h4M14 8h4"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  panel: '<rect x="3" y="4" width="18" height="16"/><path d="M15 4v16"/>',
  tree: '<path d="M4 5h6M8 5v14M8 10h5M8 15h5M8 19h5"/><rect x="13" y="8" width="7" height="4"/><rect x="13" y="13" width="7" height="4"/>',
  search: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.5V14"/><circle cx="12" cy="17" r=".6"/>',
  folder: '<path d="M3 6h6l2 2h10v11H3z"/>',
  check: '<path d="m5 12 4 4 10-10"/>',
  warn: '<path d="M12 4 2 20h20z"/><path d="M12 10v5M12 17.5v.5"/>',
  part: '<path d="M4 8l8-4 8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8"/>',
  pipe: '<path d="M3 9h10a3 3 0 0 1 3 3v9"/><path d="M3 15h7a0 0 0 0 1 0 0v6"/><path d="M3 7v4M3 13v4"/>',
  duct: '<path d="M3 7h18v10H3z"/><path d="M7 7v10M17 7v10"/><path d="M10 12h4"/>',
  cable: '<rect x="3" y="8" width="18" height="8" rx="1"/><path d="M5 12c2-2 3 2 5 0s3 2 5 0 3 2 4 0"/>',
  fitting: '<path d="M4 8h7a5 5 0 0 1 5 5v7"/><path d="M4 14h3a3 3 0 0 1 3 3v3"/><path d="M4 6v10M14 20h8"/>',
  connect: '<rect x="2.5" y="4" width="6" height="5" rx="1"/><rect x="15.5" y="15" width="6" height="5" rx="1"/><path d="M8.5 6.5H12v11h3.5"/><circle cx="12" cy="12" r="1.4"/>',
  device: '<rect x="3" y="6" width="18" height="12" rx="1.5"/><path d="M6 14h12M6 10h4"/><circle cx="16" cy="10" r="1.6"/>',
  note: '<path d="M4 4h16v11H11l-4 4v-4H4z"/><path d="M8 8h8M8 11h5"/>',
  measure: '<path d="M3 16 16 3l5 5L8 21z"/><path d="m7 12 2 2M10 9l2 2M13 6l2 2"/>',
  image: '<rect x="3" y="5" width="18" height="14" rx="1"/><circle cx="8.5" cy="10" r="1.6"/><path d="m4 18 5-5 4 4 3-3 4 4"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="5" cy="6" r="1"/><circle cx="5" cy="12" r="1"/><circle cx="5" cy="18" r="1"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="1"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="m9 15 2 2 4-4"/>',
  assistant: '<circle cx="12" cy="12" r="9"/><path d="M8 10h.01M16 10h.01"/><path d="M8 15c2 2 6 2 8 0"/>',
  "import-file": '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M12 10v7M9 14l3 3 3-3"/>',
  export: '<path d="M12 3v12M7 8l5-5 5 5"/><path d="M5 14v6h14v-6"/>',
  scale: '<path d="M3 17h18M3 13v8M21 13v8"/><path d="M7 15v2M11 14v3M15 15v2"/><path d="M8 7h8M8 7l2-2M8 7l2 2M16 7l-2-2M16 7l-2 2"/>',
  angle: '<path d="M4 20h16M4 20 16 6"/><path d="M10 20a6 6 0 0 0-2-4.5"/>',
  calc: '<rect x="5" y="3" width="14" height="18" rx="1.5"/><path d="M8 7h8v3H8z"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01"/>',
  report: '<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><path d="M9 17v-3M12 17v-6M15 17v-4"/>',
  snow: '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/><path d="m9.5 4.5 2.5 2 2.5-2M9.5 19.5l2.5-2 2.5 2"/>',
  reset: '<path d="M4 12a8 8 0 1 0 2.3-5.6"/><path d="M4 4v4h4"/>',
  disc: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3"/><circle cx="12" cy="5.5" r="1.2"/><circle cx="12" cy="18.5" r="1.2"/><circle cx="5.5" cy="12" r="1.2"/><circle cx="18.5" cy="12" r="1.2"/>',
  centerline: '<path d="M2 12h6M10 12h2M14 12h6M22 12h0"/><circle cx="12" cy="12" r="6" stroke-dasharray="2 2"/>',
  symmetry: '<path d="M12 2v4M12 8v2M12 12v4M12 18v4"/><path d="M8 4h8M8 6.5h8M8 17.5h8M8 20h8"/>',
  group: '<rect x="3" y="3" width="18" height="18" rx="1" stroke-dasharray="3 2"/><rect x="6" y="6" width="6" height="6"/><circle cx="15.5" cy="15.5" r="3"/>',
  ungroup: '<rect x="3" y="3" width="8" height="8"/><circle cx="16.5" cy="16.5" r="4"/><path d="m13 4 7 7M20 4l-7 7"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="1"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/><path d="M12 15v2"/>',
  unlock: '<rect x="5" y="11" width="14" height="10" rx="1"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/><path d="M12 15v2"/>',
  "select-all": '<rect x="3" y="3" width="18" height="18" stroke-dasharray="3 2"/><path d="m8 12 3 3 5-6"/>',
  "select-contour": '<path d="M4 5h16v14H4z"/><circle cx="9" cy="12" r="2"/><circle cx="15" cy="12" r="2"/><path d="M2 3h3M2 3v3M22 21h-3M22 21v-3"/>',
  "select-none": '<rect x="3" y="3" width="18" height="18" stroke-dasharray="3 2"/><path d="m8 8 8 8M16 8l-8 8"/>',
  section: '<path d="M3 12h3M9 12h6M18 12h3"/><path d="M4 12V6M20 12V6"/><path d="m2 8 2-3 2 3M18 8l2-3 2 3"/><rect x="5" y="15" width="14" height="5"/><path d="m7 20 4-5M11 20l4-5M15 20l4-5"/>',
  "sketch-face": '<path d="M3 9l9-4 9 4-9 4z"/><path d="M3 9v6l9 4 9-4V9"/><circle cx="12" cy="9" r="1.8"/><path d="M12 9V3"/>',
  cube: '<path d="M12 3 4 7.5v9L12 21l8-4.5v-9z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>',
  building: '<path d="M3 20V10l9-6 9 6v10z"/><path d="M10 20v-6h4v6"/><path d="M6 12h2.5v2.5H6z"/>',
  pocket: '<path d="M3 9l9-4 9 4-9 4z"/><path d="M3 9v5l9 4 9-4V9"/><path d="M9 9.2l3-1.3 3 1.3-3 1.3z"/><path d="M9 9.2v2l3 1.3 3-1.3v-2"/>',
  groove: '<rect x="2" y="8" width="20" height="8" rx="1"/><path d="M10 8v8M14 8v8"/><path d="M10 10h4M10 14h4"/>',
  pattern: '<circle cx="6" cy="6" r="2.2"/><circle cx="18" cy="6" r="2.2"/><circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="18" r="2.2"/><path d="M9 6h6M6 9v6" stroke-dasharray="2 2"/>',
  polygon: '<path d="M8 4h8l4 8-4 8H8l-4-8z"/>',
  fillet: '<path d="M4 20V10a6 6 0 0 1 6-6h10"/><path d="M4 4h4M4 4v4" stroke-dasharray="1.5 1.5"/>',
  chamfer: '<path d="M4 20V10l6-6h10"/><path d="M4 4h6M4 4v6" stroke-dasharray="1.5 1.5"/>',
  plane3d: '<path d="M3 16l6-8h12l-6 8z"/><path d="M12 12v-9M10 5l2-2 2 2"/>',
  thread: '<path d="M8 3v18M16 3v18"/><path d="M8 5l8 2M8 9l8 2M8 13l8 2M8 17l8 2"/>',
  shell: '<path d="M3 8l9-4 9 4v9l-9 4-9-4z"/><path d="M6 9l6-2.6L18 9v6.5l-6 2.7-6-2.7z"/>',
  "disp-edges": '<path d="M12 3 4 7.5v9L12 21l8-4.5v-9z" fill="currentColor" fill-opacity=".25"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/>',
  "disp-shaded": '<path d="M12 3 4 7.5v9L12 21l8-4.5v-9z" fill="currentColor" fill-opacity=".45" stroke="none"/><path d="M12 12v9M4 7.5 12 12" stroke-opacity=".25"/>',
  "disp-wire": '<path d="M12 3 4 7.5v9L12 21l8-4.5v-9z"/><path d="M4 7.5 12 12l8-4.5M12 12v9M12 3v9M4 16.5l8-4.5 8 4.5" stroke-dasharray="1.5 1.5"/>',
  "disp-transparent": '<path d="M12 3 4 7.5v9L12 21l8-4.5v-9z" fill="currentColor" fill-opacity=".12"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/><circle cx="12" cy="12" r="2.5"/>',
  "disp-hidden": '<path d="M12 3 4 7.5v9L12 21l8-4.5v-9z"/><path d="M4 7.5 12 12l8-4.5M12 12v9"/><path d="M12 3v9M4 16.5 12 12M20 16.5 12 12" stroke-dasharray="1.5 2"/>',
  "view-front": '<rect x="5" y="5" width="14" height="14"/><path d="M5 5l3-3h14v14l-3 3" stroke-opacity=".4"/><path d="M9 12h6"/>',
  "view-top": '<path d="M5 9l7-5 7 5-7 5z" fill="currentColor" fill-opacity=".3"/><path d="M5 9v7l7 5 7-5V9" stroke-opacity=".4"/>',
  "view-right": '<path d="M12 4l7 4v10l-7-4z" fill="currentColor" fill-opacity=".3"/><path d="M12 4 5 8v10l7-4" stroke-opacity=".4"/>',
  "box-select": '<rect x="3" y="5" width="15" height="12" stroke-dasharray="3 2"/><path d="M8 10l4-2 4 2v4l-4 2-4-2z"/><path d="M14 15v6l1.6-1.6 1.4 3 1.2-.6-1.4-3H19z"/>',
  palette: '<path d="M12 3a9 9 0 0 0 0 18c1.4 0 2-1 1.6-2-.5-1.2.2-2.3 1.6-2.3H18a3 3 0 0 0 3-3c0-5.8-4-10.7-9-10.7z"/><circle cx="7.5" cy="11" r="1.4"/><circle cx="10" cy="7" r="1.4"/><circle cx="15" cy="7.5" r="1.4"/>',
  assembly: '<path d="M3 8l6-3 6 3v6l-6 3-6-3z"/><path d="M3 8l6 3 6-3M9 11v6"/><path d="M15 11l6-2v6l-6 3"/>',
  "mate-face": '<path d="M3 15l6-3h12l-6 3z"/><path d="M3 10l6-3h12l-6 3z" stroke-dasharray="2 2"/><path d="M12 4v4M10.5 6.5 12 8l1.5-1.5"/>',
  "mate-flush": '<path d="M2 12h20"/><rect x="3" y="12" width="8" height="7"/><rect x="13" y="12" width="8" height="5"/>',
  "mate-concentric": '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="M12 2v20M2 12h20" stroke-dasharray="1.5 2"/>',
  "mate-center": '<ellipse cx="12" cy="8" rx="7" ry="2.5"/><ellipse cx="12" cy="16" rx="7" ry="2.5"/><path d="M12 8v8"/><circle cx="12" cy="8" r="1" fill="currentColor"/><circle cx="12" cy="16" r="1" fill="currentColor"/>',
  "mate-edge": '<path d="M3 17h18"/><path d="M5 13h14" stroke-dasharray="2 2"/><path d="M12 6v5M10.5 9.5 12 11l1.5-1.5"/>',
  "mate-angle": '<path d="M4 19h16"/><path d="M4 19 15 6"/><path d="M11 19a7 7 0 0 0-2.2-5.1"/>',
  "mate-parallel": '<path d="M4 8h16M4 16h16"/><path d="M8 5l-3 3 3 3M16 13l3 3-3 3"/>',
  screw: '<path d="M8 3h8v4H8z"/><path d="M10 7v13l2 1 2-1V7"/><path d="M10 10l4 1M10 13l4 1M10 16l4 1"/>',
  "auto-screw": '<path d="M7 3h7v3H7z"/><path d="M9 6v11l1.5 1 1.5-1V6"/><path d="M17 3l.8 1.8L20 5.5l-2.2.7L17 8l-.8-1.8-2.2-.7 2.2-.7zM19 12l.5 1 1 .5-1 .5-.5 1-.5-1-1-.5 1-.5z"/>',
  collide: '<rect x="3" y="7" width="10" height="10" rx="1"/><rect x="11" y="4" width="10" height="10" rx="1"/><path d="M11 7h2v7h-2z" fill="currentColor"/>',
  explode: '<rect x="9" y="9" width="6" height="6" rx="1"/><path d="M4 4l3 3M20 4l-3 3M4 20l3-3M20 20l-3-3"/><path d="M4 4h3M4 4v3M20 4h-3M20 4v3M4 20h3M4 20v-3M20 20h-3M20 20v-3"/>',
  move: '<path d="M12 3v18M3 12h18"/><path d="M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3"/>',
  axis: '<path d="M6 18V5M6 18h13M6 18l-3.5 3.5"/><path d="M3.5 7.5L6 5l2.5 2.5M16.5 15.5L19 18l-2.5 2.5"/>',
  recall: '<circle cx="12" cy="12" r="3"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/><path d="M19 5l-4.5 4.5M17 5h2v2"/>',
  rotate: '<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v4h-4"/>',
  pin: '<path d="M9 3h6l-1 6 3 3H7l3-3z"/><path d="M12 12v9"/>',
  bom: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/><path d="M6 8h.5M6 12h.5M6 16h.5"/>',
  library: '<rect x="4" y="4" width="4" height="16" rx="1"/><rect x="10" y="4" width="4" height="16" rx="1"/><path d="M16 5.5l3.5-1 3 15-3.5 1z"/>',
  mindmap: '<rect x="8" y="10" width="8" height="4" rx="2"/><path d="M16 12c2 0 2-5 4-5M16 12c2 0 2 5 4 5M8 12c-2 0-2-5-4-5M8 12c-2 0-2 5-4 5"/>',
  wbs: '<rect x="8" y="3" width="8" height="4" rx="1"/><path d="M12 7v3M5 10h14M5 10v3M12 10v3M19 10v3"/><rect x="2.5" y="13" width="5" height="3.5" rx="1"/><rect x="9.5" y="13" width="5" height="3.5" rx="1"/><rect x="16.5" y="13" width="5" height="3.5" rx="1"/><path d="M4 16.5v3h2"/>',
  roadmap: '<path d="M3 5v15h18"/><rect x="6" y="7" width="7" height="3" rx="1"/><rect x="10" y="12" width="8" height="3" rx="1"/><path d="m18 17 1.5 1.5L18 20l-1.5-1.5z"/>',
  fishbone: '<path d="M2 12h15"/><path d="M17 8h3a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-3z"/><path d="m13 12-3-6M13 12l-3 6M7 12 4 6M7 12l-3 6"/>',
  child: '<rect x="3" y="4" width="8" height="5" rx="2"/><path d="M7 9v6a2 2 0 0 0 2 2h4"/><rect x="13" y="14.5" width="8" height="5" rx="2"/>',
  sibling: '<rect x="4" y="4" width="10" height="5" rx="2"/><rect x="4" y="15" width="10" height="5" rx="2"/><path d="M18 14v6M15 17h6"/>',
  "paste-list": '<path d="M8 4h8v3H8z"/><path d="M8 5.5H5v15h14v-15h-3"/><path d="M9 11h7M11 14h5M11 17h5"/>',
  focus: '<circle cx="12" cy="12" r="3"/><path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/>',
  expand: '<path d="M4 6h16M4 12h16M4 18h16" stroke-dasharray="2 2"/><path d="m9 9 3-3 3 3M9 15l3 3 3-3"/>',
  task: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6"/><circle cx="17" cy="9" r="2.4"/><path d="M15.5 14.2c3 .2 5.5 2.4 5.5 5.8"/>',
  logo: '<path d="M4 18 12 4l8 14z"/><path d="M8 18l4-7 4 7"/>',
};

export function icon(name: string, size = 22): SVGSVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "icon");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.6");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.innerHTML = ICONS[name] ?? "";
  return svg;
}

/** Setzt vor jeden Knopf mit `data-icon` das passende Symbol (Beschriftung bleibt). */
export function applyIcons(root: ParentNode = document): void {
  for (const el of root.querySelectorAll<HTMLElement>("[data-icon]")) {
    if (el.querySelector(":scope > svg.icon")) continue;
    el.prepend(icon(el.dataset.icon!, Number(el.dataset.iconSize ?? 22)));
  }
}
