// Example 1: check text contrast on translucent glass against the WORST backdrop that can scroll under it.
// WCAG relative luminance + alpha compositing. HIG minimums: 4.5:1 up to 17pt, 3:1 at 18pt+ or bold.
// Run: node knowledge/ui-designer-apple-liquid-glass/examples/01-contrast-over-glass.mjs
import assert from 'node:assert/strict';

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const over = (top, alpha, bottom) => top.map((c, i) => Math.round(c * alpha + bottom[i] * (1 - alpha)));
// Blur averages the backdrop; worst case for light text is a large flat bright area, for dark text a flat dark area.
export function worstCase(text, tint, alpha, backdrops) {
  return Math.min(...backdrops.map((b) => ratio(text, over(tint, alpha, b))));
}

const backdrops = ['#ffffff', '#000000', '#ef0107', '#00843d', '#f7b5cd', '#1d428a'].map(hex); // white, black, Arsenal red, Peru-ish green, Inter Miami pink, navy
// Light theme: black label on white glass 72%
const light = worstCase(hex('#000000'), hex('#ffffff'), 0.72, backdrops);
// Dark theme: white label on #1c1c1e glass 72%
const dark = worstCase(hex('#ffffff'), hex('#1c1c1e'), 0.72, backdrops);
// Clear glass (22%) over a bright photo, with and without the HIG's 35% dark dimming layer
const photo = hex('#f0f0f0');
const clearNoDim = ratio(hex('#ffffff'), over(hex('#1c1c1e'), 0.22, photo));
const dimmed = over([0, 0, 0], 0.35, photo);
const clearDim = ratio(hex('#ffffff'), over(hex('#1c1c1e'), 0.22, dimmed));
// Accent on surface (light) and secondary label
const accent = ratio(hex('#0a5fd1'), hex('#ffffff'));
const secondary = ratio(hex('#3c3c43'), hex('#ffffff'));

const rows = { light, dark, clearNoDim, clearDim, accent, secondary };
console.table(Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, v.toFixed(2) + ':1'])));
assert.ok(light >= 4.5 && dark >= 4.5, 'body text on regular glass must pass 4.5:1 over every backdrop');
assert.ok(clearNoDim < 3, 'white text on clear glass over a bright photo fails');
assert.ok(clearDim >= 3, 'the 35% dim layer makes large/bold text pass 3:1');
assert.ok(accent >= 4.5 && secondary >= 7, 'accent passes 4.5:1, secondary label reaches the 7:1 HIG target');
console.log('OK: regular glass passes everywhere; clear glass only works for large/bold text with the 35% dim layer');
