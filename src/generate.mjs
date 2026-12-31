#!/usr/bin/env node
// Reads the installed Material Night Eighties and Vira themes and writes out/overlay.json:
// the settings fragment that puts Eighties syntax colors on every Vira theme.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { groupRules, pinSelectors } from './overlay.mjs';
import { COLOR_SCOPE, COLOR_SETTING, CONTEXTS_FILE, OVERLAY_FILE, ROOT, THEME_SCOPE } from './paths.mjs';
import { SEMANTIC_SETTING, TOKEN_SETTING } from './profiles.mjs';
import { loadEighties, loadVira } from './sources.mjs';

/** What `npm run refine` has learned: context rules, and selectors it gave up on as too broad. */
/**
 * Editor chrome that should look like Eighties on Vira themes. Eighties defines none of these, so
 * they are VS Code's built-in dark defaults; Vira's own are much dimmer. Edit to taste.
 */
export const CHROME_COLORS = {
  'editorLineNumber.activeForeground': '#C6C6C6',
  'editorLineNumber.foreground': '#858585',
  'sideBar.foreground': '#CCCCCC', // file and folder names
  'gitDecoration.ignoredResourceForeground': '#8C8C8C',
  // Not an Eighties value (its status bar is VS Code's white on blue): the line-number grey,
  // so status bar text is readable on Vira without competing with the file names.
  'statusBar.foreground': '#858585',
  // Labels of tabs that are not the open one. Eighties shows VS Code's white at 50% here, a
  // little brighter; this keeps them on the same grey as the other secondary text.
  'tab.inactiveForeground': '#858585',
  // The path row under the tabs, for the same reason.
  'breadcrumb.foreground': '#858585',
};

export function loadContexts() {
  if (!existsSync(CONTEXTS_FILE)) return { contexts: [], retired: [] };
  const { rules = [], retired = [] } = JSON.parse(readFileSync(CONTEXTS_FILE, 'utf8'));
  return { contexts: rules, retired };
}

export function generate({ contexts = loadContexts().contexts } = {}) {
  const eighties = loadEighties();
  const vira = loadVira();
  const { pins, ignoredContexts, stats } = pinSelectors({ eightiesRules: eighties.rules, viraThemes: vira.themes, contexts });
  const rules = groupRules(pins);
  const overlay = {
    generatedFor: { eighties: eighties.version, vira: vira.version, viraThemes: vira.themes.length },
    selectors: pins.size,
    stats,
    settings: {
      [TOKEN_SETTING]: { [THEME_SCOPE]: { textMateRules: rules } },
      // Eighties has no semantic highlighting, so Vira's has to be off to look the same. VS Code
      // ignores "enabled": false inside a theme block, so the unscoped switch is what turns it off.
      [SEMANTIC_SETTING]: { enabled: false, [THEME_SCOPE]: { enabled: false } },
      [COLOR_SETTING]: { [COLOR_SCOPE]: CHROME_COLORS },
    },
  };
  mkdirSync(dirname(OVERLAY_FILE), { recursive: true });
  writeFileSync(OVERLAY_FILE, `${JSON.stringify(overlay, null, 2)}\n`);
  return { overlay, ignoredContexts };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { overlay, ignoredContexts } = generate();
  const s = overlay.stats;
  console.log(`Eighties ${overlay.generatedFor.eighties} onto Vira ${overlay.generatedFor.vira} (${overlay.generatedFor.viraThemes} themes)`);
  console.log(`${overlay.selectors} selectors in ${overlay.settings[TOKEN_SETTING][THEME_SCOPE].textMateRules.length} rules:`);
  console.log(`  ${s.carried} carried over from Eighties`);
  console.log(`  ${s.neutralised} Vira selectors neutralised with the Eighties color`);
  console.log(`  ${s.inherited} Vira selectors Eighties leaves uncolored, set to the base text color`);
  console.log(`  ${s.lifted} Eighties context rules repeated at deeper scopes`);
  console.log(`  ${s.context} context rules (string/comment defaults and ${relative(ROOT, CONTEXTS_FILE)})`);
  if (ignoredContexts.length) console.log(`  ignored ${ignoredContexts.length} context rules that collide with a pinned selector: ${ignoredContexts.join(', ')}`);
  console.log(`Wrote ${relative(ROOT, OVERLAY_FILE)}`);
}
