// A thin wrapper around vscode-textmate + vscode-oniguruma, the same libraries VS Code
// tokenizes with, using the grammars that are installed on this machine.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join } from 'node:path';
import { APP_EXT_DIR, EXT_DIR } from './sources.mjs';

const require = createRequire(import.meta.url);
const vsctm = require('vscode-textmate');
const oniguruma = require('vscode-oniguruma');

// Layout of the 32-bit token metadata in vscode-textmate 9.
const FONT_STYLE_OFFSET = 11;
const FONT_STYLE_BITS = 0b1111;
const FOREGROUND_OFFSET = 15;
const FOREGROUND_BITS = 0b111111111;
const FONT_STYLES = ['italic', 'bold', 'underline', 'strikethrough'];
const fontStyleName = (bits) => FONT_STYLES.filter((_, i) => bits & (1 << i)).join(' ');

const MAX_LINE_LENGTH = 20000; // VS Code's editor.maxTokenizationLineLength default

let onigLib;
let liveScanners = 0; // compiled regex scanners not yet freed; they live in WASM memory, outside the GC
async function loadOnigLib() {
  if (!onigLib) {
    const wasm = readFileSync(join(dirname(require.resolve('vscode-oniguruma')), 'onig.wasm'));
    await oniguruma.loadWASM(wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength));
    onigLib = {
      createOnigScanner: (patterns) => {
        const scanner = new oniguruma.OnigScanner(patterns);
        const free = scanner.dispose.bind(scanner);
        let freed = false;
        liveScanners++;
        scanner.dispose = () => {
          if (freed) return;
          freed = true;
          liveScanners--;
          free();
        };
        return scanner;
      },
      createOnigString: (text) => new oniguruma.OnigString(text),
    };
  }
  return onigLib;
}

/** Read every extension's package.json for the grammars and languages it contributes. */
function discoverGrammars() {
  const pathByScope = new Map();
  const injections = new Map();
  const scopeByLanguage = new Map();
  const languageByExtension = new Map();
  const languageByFilename = new Map();

  // Later registrations replace earlier ones, as in VS Code: installed extensions are read
  // after the built-in ones, and an extension's last grammar for a language is the one used.
  for (const root of [APP_EXT_DIR, EXT_DIR]) {
    if (!existsSync(root)) continue;
    for (const dir of readdirSync(root).sort()) {
      let contributes;
      try {
        contributes = JSON.parse(readFileSync(join(root, dir, 'package.json'), 'utf8')).contributes;
      } catch {
        continue;
      }
      for (const lang of contributes?.languages ?? []) {
        for (const ext of lang.extensions ?? []) languageByExtension.set(ext.toLowerCase(), lang.id);
        for (const name of lang.filenames ?? []) languageByFilename.set(name, lang.id);
      }
      for (const g of contributes?.grammars ?? []) {
        if (!g.scopeName || !g.path) continue;
        pathByScope.set(g.scopeName, join(root, dir, g.path));
        if (g.language) scopeByLanguage.set(g.language, g.scopeName);
        for (const target of g.injectTo ?? []) {
          if (!injections.has(target)) injections.set(target, []);
          injections.get(target).push(g.scopeName);
        }
      }
    }
  }

  function scopeForFile(file) {
    const name = basename(file);
    let language = languageByFilename.get(name);
    // Try the longest extension first, so "x.d.ts" prefers ".d.ts" over ".ts".
    for (let dot = name.indexOf('.'); !language && dot !== -1; dot = name.indexOf('.', dot + 1)) {
      language = languageByExtension.get(name.slice(dot).toLowerCase());
    }
    return language ? (scopeByLanguage.get(language) ?? null) : null;
  }

  return { pathByScope, injections, scopeForFile };
}

export async function createEngine() {
  const lib = await loadOnigLib();
  const { pathByScope, injections, scopeForFile } = discoverGrammars();

  /** One tokenizer instance bound to one rule list (one "theme"). */
  function createStyler(rules) {
    const registry = new vsctm.Registry({
      onigLib: Promise.resolve(lib),
      theme: { settings: rules },
      loadGrammar: async (scopeName) => {
        const file = pathByScope.get(scopeName);
        return file ? vsctm.parseRawGrammar(readFileSync(file, 'utf8'), file) : null;
      },
      getInjections: (scopeName) => injections.get(scopeName),
    });
    const colorMap = registry.getColorMap();
    const grammars = new Map();

    async function grammarFor(file) {
      const scopeName = scopeForFile(file);
      if (!scopeName) return null;
      if (!grammars.has(scopeName)) grammars.set(scopeName, await registry.loadGrammar(scopeName));
      return grammars.get(scopeName);
    }

    /** Style one line: runs of characters with their resolved foreground and font style. */
    function styleLine(grammar, line, state) {
      if (line.length > MAX_LINE_LENGTH) return { segments: [], state };
      const result = grammar.tokenizeLine2(line, state ?? vsctm.INITIAL);
      const segments = [];
      for (let i = 0; i < result.tokens.length; i += 2) {
        const start = result.tokens[i];
        const end = i + 2 < result.tokens.length ? result.tokens[i + 2] : line.length;
        const meta = result.tokens[i + 1];
        const fg = colorMap[(meta >>> FOREGROUND_OFFSET) & FOREGROUND_BITS];
        if (fg === undefined) throw new Error('Could not decode a token color; vscode-textmate metadata layout changed?');
        segments.push({ start, end, fg, fs: fontStyleName((meta >>> FONT_STYLE_OFFSET) & FONT_STYLE_BITS) });
      }
      return { segments, state: result.ruleStack };
    }

    /** The scope stack of every token on a line (theme-independent). */
    function scopesOf(grammar, line, state) {
      if (line.length > MAX_LINE_LENGTH) return [];
      return grammar
        .tokenizeLine(line, state ?? vsctm.INITIAL)
        .tokens.map((t) => ({ start: t.startIndex, end: t.endIndex, scopes: t.scopes }));
    }

    /** Frees the compiled grammars. Each styler holds megabytes of WASM memory until this is called. */
    const dispose = () => registry.dispose();

    return { grammarFor, styleLine, scopesOf, dispose };
  }

  return { createStyler, scopeForFile, liveScanners: () => liveScanners };
}
