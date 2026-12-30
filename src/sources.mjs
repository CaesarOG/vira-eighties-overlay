// Where the inputs live on this machine, and how to read them.
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
export const jsonc = require('jsonc-parser');
const plist = require('fast-plist');

export const EXT_DIR = join(homedir(), '.vscode', 'extensions');
export const APP_EXT_DIR = '/Applications/Visual Studio Code.app/Contents/Resources/app/extensions';
export const USER_SETTINGS = join(homedir(), 'Library', 'Application Support', 'Code', 'User', 'settings.json');

export const EIGHTIES_LABEL = 'Material Night Eighties';

/** Newest installed version of an extension, by its "publisher.name" id. */
function extensionDir(id) {
  const prefix = `${id.toLowerCase()}-`;
  const version = (dir) => dir.slice(prefix.length).split(/[.-]/).map((n) => parseInt(n, 10) || 0);
  const dirs = readdirSync(EXT_DIR)
    .filter((d) => d.toLowerCase().startsWith(prefix))
    .sort((a, b) => {
      const x = version(a);
      const y = version(b);
      for (let i = 0; i < Math.max(x.length, y.length); i++) {
        const diff = (x[i] ?? 0) - (y[i] ?? 0);
        if (diff) return diff;
      }
      return 0;
    });
  if (dirs.length === 0) throw new Error(`Extension "${id}" is not installed (looked in ${EXT_DIR}).`);
  return join(EXT_DIR, dirs.at(-1));
}

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

export function loadEighties() {
  const dir = extensionDir('ms-vscode.theme-materialkit');
  const pkg = readJson(join(dir, 'package.json'));
  const entry = pkg.contributes.themes.find((t) => t.label === EIGHTIES_LABEL);
  if (!entry) throw new Error(`"${EIGHTIES_LABEL}" not found in ${dir}/package.json`);
  const file = join(dir, entry.path);
  const all = plist.parse(readFileSync(file, 'utf8')).settings;
  const global = all.find((r) => !r.scope)?.settings ?? {};
  return {
    label: entry.label,
    version: pkg.version,
    file,
    rules: all.filter((r) => r.scope && r.settings),
    // VS Code maps a tmTheme's global foreground/background onto these two workbench colors.
    colors: { 'editor.foreground': global.foreground, 'editor.background': global.background },
  };
}

export function loadVira() {
  const dir = extensionDir('vira.vsc-vira-theme');
  const pkg = readJson(join(dir, 'package.json'));
  const themes = pkg.contributes.themes.map((t) => {
    const json = jsonc.parse(readFileSync(join(dir, t.path), 'utf8'));
    return { label: t.id ?? t.label, rules: json.tokenColors ?? [], colors: json.colors ?? {} };
  });
  return { version: pkg.version, dir, themes };
}

export function loadUserSettings(file = USER_SETTINGS) {
  return jsonc.parse(readFileSync(file, 'utf8'), [], { allowTrailingComma: true }) ?? {};
}
