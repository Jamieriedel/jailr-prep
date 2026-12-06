// Farben der Oberfläche für Canvas und SVG, die keine CSS-Variablen lesen können.
// Muss zu den Tokens in src/app.html (:root) passen – ein Unit-Test prüft das.
export const T = {
  night: '#0B0C0E', surface: '#111316', raised: '#17191D', hover: '#1E2025', line: '#23262C', line2: '#30333A',
  bone: '#E9E8E4', smoke: '#A3A5AD', dim: '#7A7D86',
};
/** Farbe mit Deckkraft, z. B. a(T.bone, .5) → rgba(233,232,228,.5) */
export const a = (hex, op) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${op})`;
