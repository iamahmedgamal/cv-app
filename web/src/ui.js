// Every word the website shows, read from the one contract.
//
// The editor, the template picker, the tracker, the letter and the rating all print from here, and this file holds no
// copy of its own: the strings live in contracts/i18n/ui.ar.json and ui.en.json under `ui.web.*`, the same catalogs the
// Android app reads its own from. Adding a key means adding it to both languages in one commit, and
// contracts/check-strings.mjs holds the register (no dialect Arabic, no Latin glued to Arabic) for these keys exactly as
// it does for the app's.
//
// The four exported tables are the shapes the screens want; they are rebuilt from the flat catalog so the contract stays
// a flat key/value file.
import arCatalog from '../../contracts/i18n/ui.ar.json';
import enCatalog from '../../contracts/i18n/ui.en.json';

function build(catalog, group) {
  const prefix = `ui.web.${group}.`;
  const out = {};
  for (const [key, value] of Object.entries(catalog)) {
    if (!key.startsWith(prefix)) continue;
    const path = key.slice(prefix.length).split('.');
    let node = out;
    for (let i = 0; i < path.length - 1; i++) {
      node[path[i]] = node[path[i]] || {};
      node = node[path[i]];
    }
    node[path[path.length - 1]] = value;
  }
  return out;
}

const table = (group) => ({ ar: build(arCatalog, group), en: build(enCatalog, group) });

export const UI = table('ui');
export const WORDS = table('words');
export const TEMPLATE_LABELS = table('template');
export const RATE_TEXT = table('rate');

// The key count, so a missing group shows up as a number instead of a blank screen.
export const KEY_COUNT = Object.keys(arCatalog).filter(k => k.startsWith('ui.web.')).length;
