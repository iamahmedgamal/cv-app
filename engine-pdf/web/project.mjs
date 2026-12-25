/** Render-only projection shared by the reference engine and browser. Matches Kotlin projectForRender.
 * Intentionally discard only U+064B..U+065F and U+0670 from values in the resolved render model.
 * The model, editor, JSON backup/Resume and non-PDF exports keep the original characters.
 */
const marks = /[\u064B-\u065F\u0670]/gu;
export function projectForRender(value) {
  if (typeof value === 'string') return value.replace(marks, '');
  if (Array.isArray(value)) return value.map(projectForRender);
  if (value !== null && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, projectForRender(item)]));
  return value;
}
