// Putting the overlay into a VS Code settings.json (JSON with comments) without disturbing
// anything else in it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { applyOverlay, applyToFile, removeOverlay } from '../src/apply.mjs';
import { jsonc } from '../src/sources.mjs';

const TOKEN = 'editor.tokenColorCustomizations';
const SEMANTIC = 'editor.semanticTokenColorCustomizations';

const overlay = (rules) => ({
  [TOKEN]: { '[Vira*]': { textMateRules: rules } },
  [SEMANTIC]: { '[Vira*]': { enabled: false } },
});
const RULES = [
  { scope: ['comment', 'punctuation.definition.comment'], settings: { foreground: '#4A4A4A', fontStyle: 'italic' } },
  { scope: ['keyword'], settings: { foreground: '#C792EA', fontStyle: '' } },
];
const MANY = [{ scope: Array.from({ length: 60 }, (_, i) => `support.type.n${i}`), settings: { foreground: '#89DDFF' } }];

const SETTINGS = `{
    "editor.fontSize": 14,
    "workbench.colorTheme": "Vira Carbon",
    "workbench.colorCustomizations": {
        "editor.foreground": "#CCCCCC",
        "[Vira*]": {
            "button.background": "#E9A581"
        }
    },
    //"terminal.integrated.inheritEnv": false,
    "files.readonlyInclude": {
        // ───── Rust ─────
        "**/.rustup/**": true, // trailing note
        /* block
           comment */
        "**/node_modules/**": true
    },
    "viraTheme.accent": "Vira"
}
`;

const parse = (text) => {
  const errors = [];
  const value = jsonc.parse(text, errors, { allowTrailingComma: true });
  assert.deepEqual(errors, [], 'the text should parse as JSON with comments');
  return value;
};
const without = (value, ...keys) => Object.fromEntries(Object.entries(value).filter(([k]) => !keys.includes(k)));
const comments = (text) => {
  const found = [];
  jsonc.visit(text, { onComment: (offset, length) => found.push(text.slice(offset, offset + length)) });
  return found;
};

test('adds the overlay under [Vira*] in both settings', () => {
  const after = parse(applyOverlay(SETTINGS, overlay(RULES)));
  assert.deepEqual(after[TOKEN], { '[Vira*]': { textMateRules: RULES } });
  assert.deepEqual(after[SEMANTIC], { '[Vira*]': { enabled: false } });
});

test('every other setting keeps its value', () => {
  const after = parse(applyOverlay(SETTINGS, overlay(RULES)));
  assert.deepEqual(without(after, TOKEN, SEMANTIC), parse(SETTINGS));
});

test('the text that was there before is kept character for character, comments included', () => {
  const after = applyOverlay(SETTINGS, overlay(RULES));
  const head = SETTINGS.slice(0, SETTINGS.lastIndexOf('"viraTheme.accent": "Vira"') + '"viraTheme.accent": "Vira"'.length);
  assert.ok(after.startsWith(head), 'everything up to the last existing setting should be unchanged');
  assert.deepEqual(comments(after).slice(0, comments(SETTINGS).length), comments(SETTINGS));
});

test('applying twice gives the same text as applying once', () => {
  const once = applyOverlay(SETTINGS, overlay(RULES));
  assert.ok(once.includes(TOKEN));
  assert.equal(applyOverlay(once, overlay(RULES)), once);
});

test('a newer overlay replaces the previous one instead of sitting next to it', () => {
  const first = applyOverlay(SETTINGS, overlay(RULES));
  const second = applyOverlay(first, overlay(MANY));
  assert.deepEqual(parse(second)[TOKEN], { '[Vira*]': { textMateRules: MANY } });
  assert.equal(second.split('"[Vira*]"').length - 1, 3, 'one per setting, plus the one Vira wrote itself');
});

test('the user\'s own entries under the same settings are kept', () => {
  const mine = SETTINGS.replace(
    '"viraTheme.accent": "Vira"',
    `"viraTheme.accent": "Vira",
    "${TOKEN}": {
        "comments": "#FF0000", // mine
        "[Monokai]": { "textMateRules": [] }
    }`,
  );
  const after = parse(applyOverlay(mine, overlay(RULES)));
  assert.deepEqual(after[TOKEN], { comments: '#FF0000', '[Monokai]': { textMateRules: [] }, '[Vira*]': { textMateRules: RULES } });
  assert.ok(applyOverlay(mine, overlay(RULES)).includes('// mine'));
});

test('a [Vira*] block the tool did not write is neither overwritten nor removed', () => {
  const mine = SETTINGS.replace('"viraTheme.accent": "Vira"', `"viraTheme.accent": "Vira",\n    "${TOKEN}": {\n        "[Vira*]": { "comments": "#FF0000" }\n    }`);
  assert.throws(() => applyOverlay(mine, overlay(RULES)), /not written by this tool/);
  assert.equal(removeOverlay(mine), mine);
});

test('removing the overlay gives back the original text', () => {
  assert.equal(removeOverlay(applyOverlay(SETTINGS, overlay(RULES))), SETTINGS);
});

test('removing leaves the user\'s own entries under the same setting alone', () => {
  const mine = SETTINGS.replace('"viraTheme.accent": "Vira"', `"viraTheme.accent": "Vira",\n    "${TOKEN}": {\n        "comments": "#FF0000"\n    }`);
  const after = parse(removeOverlay(applyOverlay(mine, overlay(RULES))));
  assert.deepEqual(after[TOKEN], { comments: '#FF0000' });
  assert.equal(SEMANTIC in after, false);
});

test('removing from settings that never had the overlay changes nothing', () => {
  assert.equal(removeOverlay(SETTINGS), SETTINGS);
});

test('the block says it is generated, and no line of it is wider than 140 columns', () => {
  const after = applyOverlay(SETTINGS, overlay([...RULES, ...MANY]));
  const added = after.slice(after.indexOf(`"${TOKEN}"`));
  assert.match(added, /\/\/ .*vira-eighties-overlay/);
  const widest = Math.max(...added.split('\n').map((line) => line.length));
  assert.ok(widest <= 140, `widest line is ${widest} columns`);
  assert.ok(added.split('\n').length < 60, `60 short selectors should share lines; the block took ${added.split('\n').length} lines`);
});

test('tab indentation and Windows line endings are kept', () => {
  const tabbed = SETTINGS.replaceAll('    ', '\t').replaceAll('\n', '\r\n');
  const after = applyOverlay(tabbed, overlay(RULES));
  assert.deepEqual(parse(after)[TOKEN], { '[Vira*]': { textMateRules: RULES } });
  assert.equal(after.replaceAll('\r\n', '').includes('\n'), false, 'no bare line feeds');
  assert.doesNotMatch(after, /^ +"/m, 'no space-indented keys');
});

test('settings that do not parse are refused', () => {
  assert.throws(() => applyOverlay('{ "a": 1, ', overlay(RULES)), /parse/i);
});

test('an empty settings file gets the overlay as its only content', () => {
  const after = parse(applyOverlay('', overlay(RULES)));
  assert.deepEqual(Object.keys(after), [TOKEN, SEMANTIC]);
});

const tempSettings = (text = SETTINGS) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'vira-eighties-')));
  const file = join(dir, 'settings.json');
  writeFileSync(file, text);
  return { dir, file };
};
const NOW = new Date(2026, 11, 29, 15, 4, 5);

test('the file is backed up, byte for byte, before it is written', () => {
  const { dir, file } = tempSettings();
  const result = applyToFile({ file, overlaySettings: overlay(RULES), now: NOW });
  assert.equal(result.changed, true);
  assert.equal(result.backup, join(dir, 'settings.json.bak-20261229-150405'));
  assert.equal(readFileSync(result.backup, 'utf8'), SETTINGS);
  assert.deepEqual(parse(readFileSync(file, 'utf8'))[SEMANTIC], { '[Vira*]': { enabled: false } });
});

test('a dry run writes nothing and makes no backup', () => {
  const { dir, file } = tempSettings();
  const result = applyToFile({ file, overlaySettings: overlay(RULES), dryRun: true, now: NOW });
  assert.equal(result.changed, true);
  assert.equal(result.backup, null);
  assert.equal(readFileSync(file, 'utf8'), SETTINGS);
  assert.deepEqual(readdirSync(dir), ['settings.json']);
});

test('when the overlay is already in place, nothing is written and no backup is made', () => {
  const { dir, file } = tempSettings(applyOverlay(SETTINGS, overlay(RULES)));
  const result = applyToFile({ file, overlaySettings: overlay(RULES), now: NOW });
  assert.equal(result.changed, false);
  assert.deepEqual(readdirSync(dir), ['settings.json']);
});

test('a settings file that is a symlink stays a symlink, and its target is updated', () => {
  const { dir, file: target } = tempSettings();
  const link = join(dir, 'link.json');
  symlinkSync(target, link);
  applyToFile({ file: link, overlaySettings: overlay(RULES), now: NOW });
  assert.equal(readFileSync(link, 'utf8'), readFileSync(target, 'utf8'));
  assert.ok(TOKEN in parse(readFileSync(target, 'utf8')));
});

test('a change made by someone else while applying is not overwritten', () => {
  const { file } = tempSettings();
  const theirs = SETTINGS.replace('"Vira Carbon"', '"Vira Anthracite"');
  let interfered = false;
  const result = applyToFile({
    file,
    overlaySettings: overlay(RULES),
    now: NOW,
    beforeWrite: () => {
      if (!interfered) writeFileSync(file, theirs); // VS Code saves the file between our read and our write
      interfered = true;
    },
  });
  const after = parse(readFileSync(file, 'utf8'));
  assert.equal(after['workbench.colorTheme'], 'Vira Anthracite');
  assert.ok(TOKEN in after);
  assert.equal(readFileSync(result.backup, 'utf8'), theirs, 'the backup is of the text that was actually replaced');
});

test('removing through the file API restores the original bytes and keeps a backup of the overlay version', () => {
  const { file } = tempSettings();
  applyToFile({ file, overlaySettings: overlay(RULES), now: NOW });
  const withOverlay = readFileSync(file, 'utf8');
  const result = applyToFile({ file, remove: true, now: new Date(2026, 11, 29, 16, 0, 0) });
  assert.equal(readFileSync(file, 'utf8'), SETTINGS);
  assert.equal(readFileSync(result.backup, 'utf8'), withOverlay);
});

// VS Code ignores a theme-scoped "enabled": false (it only merges truthy values from a theme
// block), so semantic highlighting has to be switched off with the unscoped key.
const withSwitch = (rules) => ({ ...overlay(rules), [SEMANTIC]: { enabled: false, '[Vira*]': { enabled: false } } });

test('semantic highlighting is switched off with the unscoped key, which is the one VS Code honours', () => {
  const after = parse(applyOverlay(SETTINGS, withSwitch(RULES)));
  assert.deepEqual(after[SEMANTIC], { '[Vira*]': { enabled: false }, enabled: false });
});

test('an overlay applied the old way is upgraded in place, and applying again changes nothing', () => {
  const upgraded = applyOverlay(applyOverlay(SETTINGS, overlay(RULES)), withSwitch(RULES));
  assert.equal(parse(upgraded)[SEMANTIC].enabled, false);
  assert.equal(applyOverlay(upgraded, withSwitch(RULES)), upgraded);
});

test('removing also takes the unscoped switch out and gives back the original text', () => {
  assert.equal(removeOverlay(applyOverlay(SETTINGS, withSwitch(RULES))), SETTINGS);
});

test('removing keeps the user\'s own semantic rules', () => {
  const mine = SETTINGS.replace('"viraTheme.accent": "Vira"', `"viraTheme.accent": "Vira",\n    "${SEMANTIC}": {\n        "rules": { "variable": "#FF0000" }\n    }`);
  const after = parse(removeOverlay(applyOverlay(mine, withSwitch(RULES))));
  assert.deepEqual(after[SEMANTIC], { rules: { variable: '#FF0000' } });
});

// Editor chrome: a few greys Eighties inherits from VS Code's defaults, set for Vira themes in a
// block of the tool's own ("[Vira *]"), apart from the "[Vira*]" block Vira writes for its accent.
const COLORS = 'workbench.colorCustomizations';
const GREYS = { 'editorLineNumber.foreground': '#858585', 'sideBar.foreground': '#CCCCCC' };
const withGreys = (rules) => ({ ...withSwitch(rules), [COLORS]: { '[Vira *]': GREYS } });

test('chrome colors go into their own block and leave Vira\'s accent block and other colors alone', () => {
  const after = parse(applyOverlay(SETTINGS, withGreys(RULES)));
  assert.deepEqual(after[COLORS], { 'editor.foreground': '#CCCCCC', '[Vira*]': { 'button.background': '#E9A581' }, '[Vira *]': GREYS });
});

test('with chrome colors, applying twice is the same as once and removing gives back the original text', () => {
  const once = applyOverlay(SETTINGS, withGreys(RULES));
  assert.equal(applyOverlay(once, withGreys(RULES)), once);
  assert.equal(removeOverlay(once), SETTINGS);
});

const handWritten = (colors) => SETTINGS.replace('"editor.foreground": "#CCCCCC",', `"editor.foreground": "#CCCCCC",\n        "[Vira *]": ${JSON.stringify(colors)},`);

test('a hand-written chrome block with exactly the generated colors is taken over', () => {
  const after = applyOverlay(handWritten(GREYS), withGreys(RULES));
  assert.deepEqual(parse(after)[COLORS]['[Vira *]'], GREYS);
  assert.equal(removeOverlay(after).includes('[Vira *]'), false, 'once taken over, it is removed with the rest');
});

test('a hand-written chrome block with other colors is not overwritten', () => {
  assert.throws(() => applyOverlay(handWritten({ 'sideBar.foreground': '#123456' }), withGreys(RULES)), /not written by this tool/);
});

// Vira's own options (viraTheme.disableItalics) make it add a rule to the "[Vira*]" token block
// and rewrite the block as plain JSON, which drops the comments the tool signs its work with.
const VIRA_RULE = { scope: ['*', 'comment', 'keyword'], settings: { fontStyle: '' } };
const NEWER = [{ scope: ['keyword'], settings: { foreground: '#FF0000', fontStyle: '' } }];
const tokenRules = (text) => parse(text)[TOKEN]['[Vira*]'].textMateRules;
const rewrittenByVira = (text) =>
  jsonc.applyEdits(text, jsonc.modify(text, [TOKEN, '[Vira*]'], { textMateRules: [...tokenRules(text), VIRA_RULE] }, { formattingOptions: { insertSpaces: true, tabSize: 4 } }));

test('after Vira rewrites the block, applying the same overlay changes nothing', () => {
  const rewritten = rewrittenByVira(applyOverlay(SETTINGS, overlay(RULES)));
  assert.equal(rewritten.includes('Generated by'), true, 'the semantic marker block is still signed');
  assert.equal(applyOverlay(rewritten, overlay(RULES)), rewritten);
});

test('after Vira rewrites the block, a newer overlay replaces the tool\'s rules and keeps Vira\'s rule after them', () => {
  const rewritten = rewrittenByVira(applyOverlay(SETTINGS, overlay(RULES)));
  const after = applyOverlay(rewritten, overlay(NEWER), { previous: overlay(RULES) });
  assert.deepEqual(tokenRules(after), [...NEWER, VIRA_RULE]);
  assert.equal(applyOverlay(after, overlay(NEWER), { previous: overlay(NEWER) }), after, 'and applying again changes nothing');
});

test('a rewritten block is not touched by a newer overlay when the tool has no record of what it applied', () => {
  const rewritten = rewrittenByVira(applyOverlay(SETTINGS, overlay(RULES)));
  assert.throws(() => applyOverlay(rewritten, overlay(NEWER)), /not written by this tool/);
});

test('a block with none of the tool\'s rules is not touched, record or not', () => {
  const foreign = SETTINGS.replace('"editor.fontSize": 14,', `"editor.fontSize": 14,\n    "${TOKEN}": { "[Vira*]": { "textMateRules": [${JSON.stringify(VIRA_RULE)}] } },`);
  assert.throws(() => applyOverlay(foreign, overlay(NEWER), { previous: overlay(RULES) }), /not written by this tool/);
});

test('removing from a rewritten block takes out the tool\'s rules and leaves Vira\'s', () => {
  const rewritten = rewrittenByVira(applyOverlay(SETTINGS, overlay(RULES)));
  const after = removeOverlay(rewritten, { previous: overlay(RULES) });
  assert.deepEqual(tokenRules(after), [VIRA_RULE]);
  assert.equal(SEMANTIC in parse(after), false);
});

test('the file API keeps its own record of what it applied, so a later overlay survives Vira\'s rewrite', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'vira-apply-')));
  const file = join(dir, 'settings.json');
  const stateFile = join(dir, 'applied.json');
  writeFileSync(file, SETTINGS);
  applyToFile({ file, overlaySettings: overlay(RULES), now: NOW, stateFile });
  writeFileSync(file, rewrittenByVira(readFileSync(file, 'utf8')));

  const same = applyToFile({ file, overlaySettings: overlay(RULES), now: NOW, stateFile });
  assert.equal(same.changed, false);

  applyToFile({ file, overlaySettings: overlay(NEWER), now: new Date(2026, 11, 30, 9, 0, 0), stateFile });
  assert.deepEqual(tokenRules(readFileSync(file, 'utf8')), [...NEWER, VIRA_RULE]);

  applyToFile({ file, remove: true, now: new Date(2026, 11, 30, 10, 0, 0), stateFile });
  assert.deepEqual(tokenRules(readFileSync(file, 'utf8')), [VIRA_RULE]);
});
