// Reads the two theme extensions as installed on this machine. These tests need both installed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadEighties, loadVira, loadUserSettings } from '../src/sources.mjs';

test('Material Night Eighties loads as scoped TextMate rules plus its editor colors', () => {
  const eighties = loadEighties();
  assert.equal(eighties.label, 'Material Night Eighties');
  assert.ok(eighties.rules.length > 50, `only ${eighties.rules.length} rules`);
  assert.ok(eighties.rules.every((r) => r.scope), 'the scope-less global entry is not a rule');
  const keywords = eighties.rules.find((r) => r.scope === 'keyword');
  assert.equal(keywords.settings.foreground.toLowerCase(), '#c792eaff');
  assert.equal(eighties.colors['editor.background'], '#212121');
});

test('Vira exposes every variant with its token rules and workbench colors', () => {
  const vira = loadVira();
  const labels = vira.themes.map((t) => t.label);
  for (const wanted of ['Vira Carbon', 'Vira Graphene', 'Vira Clay', 'Vira Sand']) {
    assert.ok(labels.includes(wanted), `${wanted} missing from ${labels.join(', ')}`);
  }
  for (const t of vira.themes) {
    assert.ok(t.rules.length > 0, `${t.label} has no token rules`);
    assert.match(t.colors['editor.background'], /^#[0-9a-fA-F]{6,8}$/);
  }
});

test('user settings parse even though the file contains comments and trailing commas', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'veo-')), 'settings.json');
  writeFileSync(file, '{\n  // a comment\n  "editor.fontSize": 14,\n  "x": { "y": true, },\n}\n');
  assert.deepEqual(loadUserSettings(file), { 'editor.fontSize': 14, x: { y: true } });
});
