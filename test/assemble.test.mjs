// How VS Code turns a theme plus user customizations into the rule list it hands to the tokenizer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeColor, themeScopeMatches, scopedCustomizations, assembleRules } from '../src/assemble.mjs';

test('normalizeColor uppercases, expands short hex and drops an opaque alpha', () => {
  assert.equal(normalizeColor('#c792eaff'), '#C792EA');
  assert.equal(normalizeColor('#abc'), '#AABBCC');
  assert.equal(normalizeColor('#c0c5ce70'), '#C0C5CE70');
  assert.equal(normalizeColor('#CDD3DE'), '#CDD3DE');
});

test('normalizeColor rejects values that are not hex colors', () => {
  assert.equal(normalizeColor('red'), undefined);
  assert.equal(normalizeColor('#12345'), undefined);
  assert.equal(normalizeColor(undefined), undefined);
});

test('a theme-scope key matches by exact name, by list, and by wildcard', () => {
  assert.equal(themeScopeMatches('[Vira*]', 'Vira Carbon'), true);
  assert.equal(themeScopeMatches('[Vira*]', 'Material Night Eighties'), false);
  assert.equal(themeScopeMatches('[Vira Carbon][Vira Clay]', 'Vira Clay'), true);
  assert.equal(themeScopeMatches('[Vira Carbon][Vira Clay]', 'Vira Sand'), false);
  assert.equal(themeScopeMatches('[*Carbon]', 'Vira Carbon'), true);
  assert.equal(themeScopeMatches('[Material Night Eighties]', 'Material Night Eighties'), true);
  assert.equal(themeScopeMatches('textMateRules', 'Vira Carbon'), false);
});

test('scopedCustomizations merges global values with the ones scoped to the active theme', () => {
  const setting = {
    'editor.foreground': '#111111',
    'tab.border': '#222222',
    '[Vira*]': { 'editor.foreground': '#333333' },
    '[Monokai]': { 'tab.border': '#444444' },
  };
  assert.deepEqual(scopedCustomizations(setting, 'Vira Sand'), { 'editor.foreground': '#333333', 'tab.border': '#222222' });
  assert.deepEqual(scopedCustomizations(setting, 'Abyss'), { 'editor.foreground': '#111111', 'tab.border': '#222222' });
});

test('assembleRules puts the default colors first, then theme rules, then user rules', () => {
  const rules = assembleRules({
    defaultFg: '#cccccc',
    defaultBg: '#0a0a0a',
    themeRules: [{ scope: 'comment', settings: { foreground: '#444444ff', fontStyle: 'italic' } }, { settings: { foreground: '#ffffff' } }],
    customRules: [{ scope: 'comment', settings: { foreground: '#616161' } }],
  });
  assert.deepEqual(rules[0], { settings: { foreground: '#CCCCCC', background: '#0A0A0A' } });
  assert.deepEqual(rules[1], { scope: 'comment', settings: { foreground: '#444444', fontStyle: 'italic' } });
  assert.deepEqual(rules[2], { scope: 'comment', settings: { foreground: '#616161' } });
  assert.equal(rules.filter((r) => !r.scope).length, 1, 'scope-less theme rules are not passed through');
});
