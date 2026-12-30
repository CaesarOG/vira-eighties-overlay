// The two sides of the comparison, as VS Code would build them from a theme and the user's settings.
import { assembleRules, scopedCustomizations } from './assemble.mjs';
import { EIGHTIES_LABEL } from './sources.mjs';

export const TOKEN_SETTING = 'editor.tokenColorCustomizations';
export const SEMANTIC_SETTING = 'editor.semanticTokenColorCustomizations';
const COLOR_SETTING = 'workbench.colorCustomizations';

const rulesFor = (setting, label) => scopedCustomizations(setting, label).textMateRules ?? [];
const unscopedRules = (setting) => (Array.isArray(setting?.textMateRules) ? setting.textMateRules : []);

function build(label, theme, settings, customRules) {
  const colors = scopedCustomizations(settings[COLOR_SETTING], label);
  return assembleRules({
    defaultFg: colors['editor.foreground'] ?? theme.colors['editor.foreground'],
    defaultBg: colors['editor.background'] ?? theme.colors['editor.background'],
    themeRules: theme.rules,
    customRules,
  });
}

/** Material Night Eighties exactly as the editor shows it today. */
export function referenceRules({ eighties, settings }) {
  return build(EIGHTIES_LABEL, eighties, settings, rulesFor(settings[TOKEN_SETTING], EIGHTIES_LABEL));
}

/**
 * A Vira theme plus an overlay.
 * @param {{ theme: object, settings: object, overlay: object | null | 'installed' }} options
 *   overlay: a settings fragment to test, null for Vira as shipped, or 'installed' to test
 *   whatever the user's settings.json currently applies to this theme.
 */
export function candidateRules({ theme, settings, overlay }) {
  const custom =
    overlay === 'installed'
      ? rulesFor(settings[TOKEN_SETTING], theme.label)
      : [...unscopedRules(settings[TOKEN_SETTING]), ...(overlay ? rulesFor(overlay[TOKEN_SETTING], theme.label) : [])];
  return build(theme.label, theme, settings, custom);
}
