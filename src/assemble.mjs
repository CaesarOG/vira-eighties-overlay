// Mirrors the parts of VS Code's ColorThemeData (workbench/services/themes/common/colorThemeData.ts)
// that decide which TextMate rules reach the tokenizer, and in what order.

const HEX = /^[0-9a-fA-F]$/;

/** VS Code's normalizeColor: uppercase, expand #RGB(A), drop an "FF" alpha. */
export function normalizeColor(color) {
  if (typeof color !== 'string') return undefined;
  const len = color.length;
  if (color[0] !== '#' || ![4, 5, 7, 9].includes(len)) return undefined;
  let out = '#';
  for (let i = 1; i < len; i++) {
    if (!HEX.test(color[i])) return undefined;
    const c = color[i].toUpperCase();
    out += len <= 5 ? c + c : c;
  }
  return out.length === 9 && out.endsWith('FF') ? out.slice(0, 7) : out;
}

const THEME_SCOPE = /\[(.+?)\]/g;

/** Does a settings key such as "[Vira*]" or "[A][B]" apply to the theme with this name? */
export function themeScopeMatches(key, themeId) {
  if (typeof key !== 'string' || key[0] !== '[') return false;
  for (const [, id] of key.matchAll(THEME_SCOPE)) {
    const first = id[0];
    const last = id.at(-1);
    if (id === themeId) return true;
    if (first === '*' && last === '*' && themeId.includes(id.slice(1, -1))) return true;
    if (last === '*' && themeId.startsWith(id.slice(0, -1))) return true;
    if (first === '*' && themeId.endsWith(id.slice(1))) return true;
  }
  return false;
}

/**
 * Flatten a theme-scopable setting (workbench.colorCustomizations, editor.tokenColorCustomizations):
 * global entries first, then entries scoped to `themeId`. Arrays concatenate, other values override.
 */
export function scopedCustomizations(setting, themeId) {
  const out = {};
  if (!setting || typeof setting !== 'object') return out;
  for (const [key, value] of Object.entries(setting)) {
    if (key[0] !== '[') out[key] = value;
  }
  for (const [key, value] of Object.entries(setting)) {
    if (!themeScopeMatches(key, themeId) || !value || typeof value !== 'object' || Array.isArray(value)) continue;
    for (const [sub, v] of Object.entries(value)) {
      out[sub] = Array.isArray(out[sub]) && Array.isArray(v) ? out[sub].concat(v) : v;
    }
  }
  return out;
}

// Added by VS Code to every dark theme that does not define them itself.
const DARK_DEFAULT_TOKEN_RULES = [
  { scope: 'token.info-token', settings: { foreground: '#6796E6' } },
  { scope: 'token.warn-token', settings: { foreground: '#CD9731' } },
  { scope: 'token.error-token', settings: { foreground: '#F44747' } },
  { scope: 'token.debug-token', settings: { foreground: '#B267E6' } },
];

function cleanRule(rule) {
  const settings = {};
  const fg = normalizeColor(rule.settings.foreground);
  const bg = normalizeColor(rule.settings.background);
  if (fg) settings.foreground = fg;
  if (bg) settings.background = bg;
  if (typeof rule.settings.fontStyle === 'string') settings.fontStyle = rule.settings.fontStyle;
  return { scope: rule.scope, settings };
}

/** The rule list VS Code gives the tokenizer: defaults, theme rules, then the user's rules. */
export function assembleRules({ defaultFg, defaultBg, themeRules, customRules = [] }) {
  const rules = [{ settings: { foreground: normalizeColor(defaultFg), background: normalizeColor(defaultBg) } }];
  let hasDefaultTokens = false;
  for (const rule of [...themeRules, ...customRules]) {
    if (!rule?.scope || !rule.settings) continue;
    if (rule.scope === 'token.info-token') hasDefaultTokens = true;
    rules.push(cleanRule(rule));
  }
  if (!hasDefaultTokens) rules.push(...DARK_DEFAULT_TOKEN_RULES);
  return rules;
}
