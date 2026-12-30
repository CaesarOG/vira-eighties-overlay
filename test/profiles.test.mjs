// Which rules each side of the comparison gets, and which files are compared.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { referenceRules, candidateRules } from '../src/profiles.mjs';
import { corpusFiles } from '../src/corpus.mjs';

const eighties = { rules: [{ scope: 'keyword', settings: { foreground: '#c792ea' } }], colors: { 'editor.foreground': '#c0c5ce70', 'editor.background': '#212121' } };
const carbon = { label: 'Vira Carbon', rules: [{ scope: 'keyword', settings: { foreground: '#111111' } }], colors: { 'editor.foreground': '#D9D9D9', 'editor.background': '#0A0A0A' } };
const overlay = { 'editor.tokenColorCustomizations': { '[Vira*]': { textMateRules: [{ scope: 'keyword', settings: { foreground: '#c792ea' } }] } } };

test('the reference is Eighties with the theme\'s own default text color', () => {
  const rules = referenceRules({ eighties, settings: {} });
  assert.equal(rules[0].settings.foreground, '#C0C5CE70');
  assert.equal(rules[1].settings.foreground, '#C792EA');
});

test('a user override of editor.foreground becomes the default text color on both sides', () => {
  const settings = { 'workbench.colorCustomizations': { 'editor.foreground': '#cccccc' } };
  assert.equal(referenceRules({ eighties, settings })[0].settings.foreground, '#CCCCCC');
  assert.equal(candidateRules({ theme: carbon, settings, overlay })[0].settings.foreground, '#CCCCCC');
});

test('the candidate is the Vira theme followed by the overlay rules scoped to it', () => {
  const rules = candidateRules({ theme: carbon, settings: {}, overlay }).filter((r) => r.scope === 'keyword');
  assert.deepEqual(rules.map((r) => r.settings.foreground), ['#111111', '#C792EA']);
});

test('without an overlay the candidate is the Vira theme as shipped', () => {
  const rules = candidateRules({ theme: carbon, settings: {}, overlay: null }).filter((r) => r.scope === 'keyword');
  assert.deepEqual(rules.map((r) => r.settings.foreground), ['#111111']);
});

test('overlay rules scoped to another theme are not applied', () => {
  const other = { 'editor.tokenColorCustomizations': { '[Monokai]': { textMateRules: [{ scope: 'keyword', settings: { foreground: '#ffffff' } }] } } };
  const rules = candidateRules({ theme: carbon, settings: {}, overlay: other }).filter((r) => r.scope === 'keyword');
  assert.equal(rules.length, 1);
});

test('corpusFiles walks directories, skipping dependency, build and hidden folders and oversized files', () => {
  const root = mkdtempSync(join(tmpdir(), 'veo-corpus-'));
  for (const dir of ['src', 'node_modules/x', 'target/debug', '.git']) mkdirSync(join(root, dir), { recursive: true });
  writeFileSync(join(root, 'src', 'a.rs'), 'fn a() {}');
  writeFileSync(join(root, 'src', 'big.rs'), 'x'.repeat(600_000));
  writeFileSync(join(root, 'node_modules', 'x', 'b.rs'), 'fn b() {}');
  writeFileSync(join(root, 'target', 'debug', 'c.rs'), 'fn c() {}');
  writeFileSync(join(root, '.git', 'd.rs'), 'fn d() {}');
  writeFileSync(join(root, 'top.rs'), 'fn top() {}');
  assert.deepEqual(corpusFiles([root]), [join(root, 'src', 'a.rs'), join(root, 'top.rs')]);
});

test('corpusFiles leaves out binary files and notebooks, which the editor never shows as plain text', () => {
  const root = mkdtempSync(join(tmpdir(), 'veo-corpus-'));
  writeFileSync(join(root, 'compiled'), Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x00, 0x01, 0x02]));
  writeFileSync(join(root, 'notes.ipynb'), '{"cells": []}');
  writeFileSync(join(root, 'ok.go'), 'package main');
  assert.deepEqual(corpusFiles([root]), [join(root, 'ok.go')]);
});

test('corpusFiles accepts single files and ignores paths that do not exist', () => {
  const root = mkdtempSync(join(tmpdir(), 'veo-corpus-'));
  writeFileSync(join(root, 'one.py'), 'x = 1');
  assert.deepEqual(corpusFiles([join(root, 'one.py'), join(root, 'missing')]), [join(root, 'one.py')]);
});
