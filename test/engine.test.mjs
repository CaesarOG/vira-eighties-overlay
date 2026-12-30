// The verifier's view of the real tokenizer: grammar lookup, tokenizing, and decoding the
// packed token metadata back into a color and a font style.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine } from '../src/engine.mjs';
import { assembleRules } from '../src/assemble.mjs';
import { loadEighties } from '../src/sources.mjs';

const eighties = (customRules = []) =>
  assembleRules({ defaultFg: '#CCCCCC', defaultBg: '#212121', themeRules: loadEighties().rules, customRules });

const at = (segments, column) => segments.find((s) => s.start <= column && column < s.end);

test('a Rust line is colored with the theme\'s keyword and function colors', async () => {
  const engine = await createEngine();
  const styler = engine.createStyler(eighties());
  const grammar = await styler.grammarFor('main.rs');
  const { segments } = styler.styleLine(grammar, 'fn main() {}', null);
  assert.equal(at(segments, 0).fg, '#C792EA', 'fn');
  assert.equal(at(segments, 3).fg, '#89DDFF', 'main');
  assert.equal(at(segments, 0).fs, '');
});

test('a font style set by a user rule is decoded, and the color underneath is kept', async () => {
  const engine = await createEngine();
  const styler = engine.createStyler(eighties([{ scope: 'keyword', settings: { fontStyle: 'italic underline' } }]));
  const grammar = await styler.grammarFor('main.rs');
  const { segments } = styler.styleLine(grammar, 'fn main() {}', null);
  assert.equal(at(segments, 0).fs, 'italic underline');
  assert.equal(at(segments, 0).fg, '#C792EA');
  assert.equal(at(segments, 3).fs, '', 'main is not a keyword');
});

test('tokenizer state carries across lines, so a block comment stays a comment', async () => {
  const engine = await createEngine();
  const styler = engine.createStyler(eighties());
  const grammar = await styler.grammarFor('main.rs');
  const first = styler.styleLine(grammar, '/* open', null);
  const second = styler.styleLine(grammar, 'fn still_comment', first.state);
  assert.equal(at(second.segments, 0).fg, '#444444');
});

test('scopesAt returns the full scope stack for a column', async () => {
  const engine = await createEngine();
  const styler = engine.createStyler(eighties());
  const grammar = await styler.grammarFor('main.rs');
  const stacks = styler.scopesOf(grammar, 'fn main() {}', null);
  const fn = stacks.find((t) => t.start === 0);
  assert.equal(fn.scopes[0], 'source.rust');
  assert.match(fn.scopes.at(-1), /^keyword\./);
});

test('when an extension registers several grammars for one language, the last one is used (C++)', async () => {
  const engine = await createEngine();
  const styler = engine.createStyler(eighties());
  const grammar = await styler.grammarFor('main.cpp');
  assert.equal(styler.scopesOf(grammar, 'int main() {}', null)[0].scopes[0], 'source.cpp');
});

test('a file with no known grammar yields no grammar instead of throwing', async () => {
  const engine = await createEngine();
  const styler = engine.createStyler(eighties());
  assert.equal(await styler.grammarFor('notes.unknownext'), null);
});

test('disposing a styler frees the regex scanners it compiled', async () => {
  const engine = await createEngine();
  const before = engine.liveScanners();
  const styler = engine.createStyler(eighties());
  const grammar = await styler.grammarFor('main.rs');
  styler.styleLine(grammar, 'fn main() { let s = "x"; }', null);
  assert.ok(engine.liveScanners() > before, 'tokenizing should have compiled scanners');
  styler.dispose();
  assert.equal(engine.liveScanners(), before);
});
