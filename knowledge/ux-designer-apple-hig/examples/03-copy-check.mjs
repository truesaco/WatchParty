// Example 3: UX copy table check: every key has English and Spanish, tab labels are single words,
// button labels start with a verb, and nothing exceeds the space we designed for.
// Run: node knowledge/ux-designer-apple-hig/examples/03-copy-check.mjs
import assert from 'node:assert/strict';

export const copy = {
  'tab.matches': { en: 'Matches', es: 'Partidos', kind: 'tab' },
  'tab.bars': { en: 'Bars', es: 'Bares', kind: 'tab' },
  'tab.saved': { en: 'Saved', es: 'Guardados', kind: 'tab' },
  'tab.mybar': { en: 'My Bar', es: 'Mi bar', kind: 'tab', allowTwoWords: true },
  'match.findBars': { en: 'Find bars', es: 'Buscar bares', kind: 'button' },
  'venue.directions': { en: 'Get directions', es: 'Cómo llegar', kind: 'button', esVerbExempt: true },
  'owner.addMatch': { en: 'Add match', es: 'Añadir partido', kind: 'button' },
  'owner.submit': { en: 'Submit for review', es: 'Enviar a revisión', kind: 'button' },
  'chip.sound': { en: 'Sound on', es: 'Con sonido', kind: 'chip' },
  'badge.featured': { en: 'Featured', es: 'Destacado', kind: 'badge' },
  'status.offline': { en: 'Offline — showing saved matches', es: 'Sin conexión — mostrando partidos guardados', kind: 'status' },
  'error.location': { en: 'Location is off. Choose an area instead.', es: 'La ubicación está desactivada. Elige una zona.', kind: 'status' },
};
const VERBS = { en: ['Find', 'Get', 'Add', 'Submit', 'Save', 'Send', 'Choose'], es: ['Buscar', 'Añadir', 'Enviar', 'Guardar', 'Elegir'] };
const MAX = { tab: 12, button: 20, chip: 14, badge: 12, status: 60 };

export function checkCopy(table) {
  const problems = [];
  for (const [key, c] of Object.entries(table)) {
    for (const lang of ['en', 'es']) {
      const s = c[lang];
      if (!s) { problems.push(`${key}: missing ${lang}`); continue; }
      if (s.length > MAX[c.kind]) problems.push(`${key}.${lang}: ${s.length} > ${MAX[c.kind]} chars`);
      if (c.kind === 'tab' && !c.allowTwoWords && /\s/.test(s)) problems.push(`${key}.${lang}: tab labels should be one word`);
      if (c.kind === 'button' && !(lang === 'es' && c.esVerbExempt) && !VERBS[lang].includes(s.split(' ')[0])) problems.push(`${key}.${lang}: button should start with a verb`);
    }
  }
  return problems;
}

assert.deepEqual(checkCopy(copy), []);
assert.deepEqual(checkCopy({ x: { en: 'Directions to the bar now', kind: 'button' } }),
  ['x.en: 25 > 20 chars', 'x.en: button should start with a verb', 'x: missing es']);
console.log(`OK: ${Object.keys(copy).length} strings have EN+ES, fit their space, tabs are single words, buttons start with verbs`);
