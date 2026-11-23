// Contraste WCAG 2.x entre deux couleurs hexadécimales opaques.
// Le contrôle complet (toutes les paires déclarées, AAA du contraste élevé) arrive au lot L06 ; ceci sert aux tests du lot L05.

/** @param {string} hex @returns {[number, number, number]} */
function channels(hex) {
  const match = /^#([0-9a-f]{6})(?:[0-9a-f]{2})?$/i.exec(hex);
  if (!match) throw new Error(`Couleur invalide : ${hex}`);
  const n = parseInt(match[1] ?? '', 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** @param {string} hex luminance relative */
export function luminance(hex) {
  const [r, g, b] = channels(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

/** @param {string} a @param {string} b rapport de contraste, de 1 à 21 */
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi ?? 0) + 0.05) / ((lo ?? 0) + 0.05);
}
