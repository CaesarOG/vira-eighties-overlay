// Comparing how two rule lists style the same text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { diffSegments, compareThemes } from '../src/compare.mjs';
import { createEngine } from '../src/engine.mjs';
import { assembleRules } from '../src/assemble.mjs';
import { loadEighties } from '../src/sources.mjs';

const seg = (start, end, fg, fs = '') => ({ start, end, fg, fs });

test('identical styling yields no differences', () => {
  const a = [seg(0, 2, '#A'), seg(2, 10, '#B')];
  assert.deepEqual(diffSegments(a, a, 'fn main() '), []);
});

test('a different color is reported with the range and the count of visible characters', () => {
  const ref = [seg(0, 2, '#A'), seg(2, 10, '#B')];
  const cand = [seg(0, 10, '#A')];
  assert.deepEqual(diffSegments(ref, cand, 'fn main() '), [
    { start: 2, end: 10, chars: 6, expected: { fg: '#B', fs: '' }, actual: { fg: '#A', fs: '' } },
  ]);
});

test('a color difference that only covers whitespace is ignored', () => {
  const ref = [seg(0, 2, '#A'), seg(2, 3, '#B'), seg(3, 7, '#A')];
  const cand = [seg(0, 7, '#A')];
  assert.deepEqual(diffSegments(ref, cand, 'fn main'), []);
});

test('a font-style difference is reported even when the colors match', () => {
  const ref = [seg(0, 2, '#A', '')];
  const cand = [seg(0, 2, '#A', 'italic')];
  const [d] = diffSegments(ref, cand, 'fn');
  assert.deepEqual([d.expected.fs, d.actual.fs, d.chars], ['', 'italic', 2]);
});

const fixture = fileURLToPath(new URL('../fixtures/sample.rs', import.meta.url));
const eighties = (customRules = []) =>
  assembleRules({ defaultFg: '#CCCCCC', defaultBg: '#212121', themeRules: loadEighties().rules, customRules });

test('a rule list compared with itself matches on every character of a real file', async () => {
  const engine = await createEngine();
  const out = await compareThemes({ engine, referenceRules: eighties(), candidates: [{ label: 'same', rules: eighties() }], files: [fixture] });
  assert.equal(out.results[0].mismatched, 0);
  assert.ok(out.results[0].chars > 1000, `only compared ${out.results[0].chars} characters`);
});

test('one changed rule shows up as differences grouped by scope stack, with expected and actual', async () => {
  const engine = await createEngine();
  const changed = eighties([{ scope: 'keyword', settings: { foreground: '#ff0000' } }]);
  const out = await compareThemes({ engine, referenceRules: eighties(), candidates: [{ label: 'changed', rules: changed }], files: [fixture] });
  const [result] = out.results;
  assert.ok(result.mismatched > 0);
  assert.ok(result.groups.length > 0);
  for (const g of result.groups) {
    assert.equal(g.expected.fg, '#C792EA');
    assert.equal(g.actual.fg, '#FF0000');
    assert.ok(g.stack.some((s) => s.startsWith('keyword')), g.stack.join(' '));
    assert.ok(g.sample.text.length > 0 && g.sample.line > 0);
  }
  assert.equal(result.groups.reduce((n, g) => n + g.chars, 0), result.mismatched);
});

test('files without a grammar are listed as skipped, not compared', async () => {
  const engine = await createEngine();
  const out = await compareThemes({ engine, referenceRules: eighties(), candidates: [{ label: 'same', rules: eighties() }], files: ['/nope/file.unknownext'] });
  assert.deepEqual(out.skipped, ['/nope/file.unknownext']);
  assert.equal(out.results[0].chars, 0);
});

test('a comparison releases every tokenizer it created, so it can be repeated in one process', async () => {
  const engine = await createEngine();
  const before = engine.liveScanners();
  await compareThemes({ engine, referenceRules: eighties(), candidates: [{ label: 'same', rules: eighties() }], files: [fixture] });
  assert.equal(engine.liveScanners(), before);
});

test('however many themes are compared, at most two tokenizers are alive at once', async () => {
  const engine = await createEngine();
  let alive = 0;
  let most = 0;
  const counting = {
    ...engine,
    createStyler(rules) {
      const styler = engine.createStyler(rules);
      most = Math.max(most, ++alive);
      return { ...styler, dispose: () => { alive--; styler.dispose(); } };
    },
  };
  const candidates = ['a', 'b', 'c', 'd', 'e'].map((label) => ({ label, rules: eighties([{ scope: 'keyword', settings: { foreground: '#FF0000' } }]) }));
  const out = await compareThemes({ engine: counting, referenceRules: eighties(), candidates, files: [fixture] });
  assert.equal(most, 2);
  assert.equal(alive, 0);
  assert.deepEqual(out.results.map((r) => r.label), ['a', 'b', 'c', 'd', 'e']);
  assert.ok(out.results.every((r) => r.mismatched > 0 && r.mismatched === out.results[0].mismatched));
});
