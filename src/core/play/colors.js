// Farben der Deck-Wellenform zum Auswählen. Drei Bänder: lo (Bass), mi (Mitten), hi (Höhen), je [r, g, b]. Kein DOM.
// „Farbenblind“: Blau, Gelb und Weiß aus der Okabe-Ito-Palette. Unterscheidbar bei Rot-Grün-Schwäche (Protan/Deutan),
// außerdem ist jedes Band deutlich heller als das darunter, damit es auch ohne Farbsehen klappt.
export const WAVE_COLORS = {
  classic: { name: 'Klassisch', lo: [61, 125, 255], mi: [255, 154, 31], hi: [240, 240, 236] },
  rgb: { name: 'RGB', lo: [235, 55, 70], mi: [70, 215, 110], hi: [90, 160, 255] },
  cvd: { name: 'Farbenblind', lo: [0, 114, 178], mi: [240, 228, 66], hi: [255, 255, 255] },
  mono: { name: 'Einfarbig', lo: [40, 120, 200], mi: [110, 180, 240], hi: [215, 238, 255] },
};
/** Palette zum Namen, unbekannt → Klassisch. */
export const waveColors = (id) => WAVE_COLORS[id] || WAVE_COLORS.classic;
/** Relative Helligkeit nach WCAG (0–1), für den Test, dass Bänder auch ohne Farbe auseinanderzuhalten sind. */
export function luminance([r, g, b]) {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
