// Builds the overlay: user TextMate rules that, appended to a Vira theme, make it resolve
// tokens the way Material Night Eighties does.
//
// User rules can override a theme's rule but cannot remove one, so every selector either theme
// defines is "pinned" to what Eighties shows for it:
//   - an Eighties rule is carried over as is;
//   - a Vira rule is neutralised with the color Eighties gives that scope;
//   - an Eighties parent-scoped rule is repeated ("lifted") at any deeper scope Vira styles,
//     because a deeper rule would otherwise outrank it;
//   - a scope Vira colors but Eighties leaves uncolored is set to the Eighties base text color,
//     plus context rules for the containers it would have inherited from.
// A property is only written when Vira would otherwise impose one, so normal inheritance
// (for example bold text inside a Markdown **strong** span) keeps working wherever it can.
import { normalizeColor } from './assemble.mjs';
import { buildTrie, matchRules, parseRules, resolve, selectorOf } from './trie.mjs';

/** Containers every language has; tokens inside them inherit the container's color in Eighties. */
const STATIC_CONTAINERS = ['string', 'comment'];

const sameParents = (a, b) => (!a || !b ? !a && !b : a.length === b.length && a.every((s, i) => s === b[i]));
const ruleFor = (list, parents) => list.find((r) => sameParents(r.parents, parents));

/**
 * @param {{ eightiesRules: object[], viraThemes: { label: string, rules: object[] }[], contexts?: { selector: string, foreground?: string, fontStyle?: string }[] }} input
 * @returns {{ pins: Map<string, { foreground?: string, fontStyle?: string }>, ignoredContexts: string[], stats: Record<string, number> }}
 */
export function pinSelectors({ eightiesRules, viraThemes, contexts = [] }) {
  const eighties = parseRules(eightiesRules).filter((r) => r.scope !== '' && !(r.scope === 'none' && !r.parents));
  const eTrie = buildTrie(eighties);
  const eOwnKeys = new Set(eighties.filter((r) => r.fg !== null || r.fs !== null).map((r) => selectorOf(r.scope, r.parents)));
  const base = resolve(eTrie, ['source.x']).fg; // what plain code looks like in Eighties

  const viraParsed = viraThemes.map((t) => parseRules(t.rules).filter((r) => r.scope !== ''));
  const viraTries = viraParsed.map(buildTrie);

  // Every selector that needs a decision.
  const keys = new Map();
  const lifted = new Set();
  const add = (scope, parents) => keys.set(selectorOf(scope, parents), { scope, parents });
  for (const r of eighties) add(r.scope, r.parents);
  for (const parsed of viraParsed) {
    for (const r of parsed) {
      add(r.scope, r.parents);
      for (const er of matchRules(eTrie, r.scope)) {
        if (!er.parents) continue;
        const selector = selectorOf(r.scope, er.parents);
        if (!eOwnKeys.has(selector)) lifted.add(selector);
        add(r.scope, er.parents);
      }
    }
  }

  /** Does any Vira theme end up with a color / font style on this selector? */
  function viraImposes(scope, parents) {
    let fg = false;
    let fs = false;
    for (const trie of viraTries) {
      const list = matchRules(trie, scope);
      const rule = ruleFor(list, parents) ?? ruleFor(list, null); // a new rule would start from the plain one
      fg ||= rule.fg !== null;
      fs ||= rule.fs !== null;
    }
    return { fg, fs };
  }

  const pins = new Map();
  const inheriting = []; // plain selectors pinned to the base color only because Eighties has no color for them
  const stats = { carried: 0, neutralised: 0, lifted: 0, inherited: 0, context: 0 };

  for (const [selector, { scope, parents }] of keys) {
    const visible = matchRules(eTrie, scope);
    const own = ruleFor(visible, parents);
    // What Eighties shows for this selector: its own rule if it has one for exactly these parents,
    // otherwise whatever it resolves to for a token sitting inside those parents.
    const want = own ?? resolve(eTrie, ['source.x', ...[...parents].reverse(), scope]);
    const mustKeep = eOwnKeys.has(selector) || lifted.has(selector);
    const vira = viraImposes(scope, parents);

    const settings = {};
    if (want.fg !== null && (mustKeep || vira.fg)) {
      settings.foreground = normalizeColor(want.fg);
    } else if (want.fg === null && vira.fg && base !== null) {
      settings.foreground = normalizeColor(base);
      if (!parents) inheriting.push(scope);
    }
    if (want.fs !== null && (mustKeep || vira.fs)) settings.fontStyle = want.fs;
    else if (want.fs === null && vira.fs) settings.fontStyle = '';
    if (Object.keys(settings).length === 0) continue;

    pins.set(selector, settings);
    if (eOwnKeys.has(selector)) stats.carried++;
    else if (lifted.has(selector)) stats.lifted++;
    else if (want.fg === null && !parents) stats.inherited++;
    else stats.neutralised++;
  }

  // A token on an "inheriting" scope should take its container's color. Say so explicitly for
  // the containers that exist in every language.
  for (const scope of inheriting) {
    for (const container of STATIC_CONTAINERS) {
      const selector = `${container} ${scope}`;
      if (pins.has(selector)) continue;
      const inside = resolve(eTrie, ['source.x', container, scope]);
      const settings = {};
      if (inside.fg !== null && normalizeColor(inside.fg) !== pins.get(scope).foreground) settings.foreground = normalizeColor(inside.fg);
      if (inside.fs !== null) settings.fontStyle = inside.fs;
      if (Object.keys(settings).length === 0) continue;
      pins.set(selector, settings);
      stats.context++;
    }
  }

  // Context rules learned from the corpus (see refine.mjs).
  const ignoredContexts = [];
  for (const c of contexts) {
    if (pins.has(c.selector)) {
      ignoredContexts.push(c.selector);
      continue;
    }
    const settings = {};
    if (c.foreground) settings.foreground = normalizeColor(c.foreground);
    if (typeof c.fontStyle === 'string') settings.fontStyle = c.fontStyle;
    pins.set(c.selector, settings);
    stats.context++;
  }

  return { pins, ignoredContexts, stats };
}

/** Turn pins into TextMate rules, one rule per distinct style, in a stable order. */
export function groupRules(pins) {
  const groups = new Map();
  for (const [selector, settings] of pins) {
    const ordered = {};
    if (settings.foreground !== undefined) ordered.foreground = settings.foreground;
    if (settings.fontStyle !== undefined) ordered.fontStyle = settings.fontStyle;
    const key = JSON.stringify(ordered);
    if (!groups.has(key)) groups.set(key, { scope: [], settings: ordered });
    groups.get(key).scope.push(selector);
  }
  const rules = [...groups.values()];
  for (const r of rules) r.scope.sort();
  return rules.sort((a, b) => (a.scope[0] < b.scope[0] ? -1 : 1));
}
