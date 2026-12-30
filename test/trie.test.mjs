// Behaviours of TextMate theme matching (as implemented by vscode-textmate) that the
// generator depends on. Each test names the rule of the engine it pins down.
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRules, buildTrie, matchRules, parentsOk, resolve } from '../src/trie.mjs';

const A = '#AAAAAA', B = '#BBBBBB', C = '#CCCCCC';
const theme = (...rules) => buildTrie(parseRules(rules.map(([scope, settings]) => ({ scope, settings }))));

test('a rule on a deeper scope wins over a rule on its prefix', () => {
  const t = theme(['keyword', { foreground: A }], ['keyword.control', { foreground: B }]);
  assert.equal(resolve(t, ['source.x', 'keyword.control.rust']).fg, B);
  assert.equal(resolve(t, ['source.x', 'keyword.other.rust']).fg, A);
});

test('a later rule with the same selector overrides only the properties it sets', () => {
  const t = theme(['comment', { foreground: A, fontStyle: 'italic' }], ['comment', { foreground: B }]);
  const r = resolve(t, ['source.x', 'comment.line']);
  assert.equal(r.fg, B);
  assert.equal(r.fs, 'italic');
});

test('fontStyle "" is an explicit "no style" and replaces an earlier italic', () => {
  const t = theme(['comment', { foreground: A, fontStyle: 'italic' }], ['comment', { fontStyle: '' }]);
  assert.equal(resolve(t, ['source.x', 'comment.line']).fs, '');
});

test('at the same scope, a rule with parent scopes wins over the plain rule when the parents match', () => {
  const t = theme(['entity.name.function', { foreground: A }], ['meta.call entity.name.function', { foreground: B }]);
  assert.equal(resolve(t, ['source.x', 'meta.call.rust', 'entity.name.function.rust']).fg, B);
  assert.equal(resolve(t, ['source.x', 'entity.name.function.rust']).fg, A);
});

test('a plain rule on a deeper scope wins over a parent-scoped rule on a shallower scope', () => {
  const t = theme(['meta.call variable.function', { foreground: B }], ['variable.function.special', { foreground: C }]);
  assert.equal(resolve(t, ['source.x', 'meta.call', 'variable.function.special']).fg, C);
});

test('properties a scope does not set are inherited from the nearest enclosing scope', () => {
  const t = theme(['string', { foreground: A }], ['markup.bold', { fontStyle: 'bold' }]);
  const nested = resolve(t, ['text.x', 'markup.bold.md', 'string.q']);
  assert.equal(nested.fg, A);
  assert.equal(nested.fs, 'bold');
  assert.equal(resolve(t, ['source.x', 'string.q', 'punctuation.q']).fg, A);
});

test('nothing set anywhere on the stack resolves to null (the editor default)', () => {
  const t = theme(['string', { foreground: A }]);
  const r = resolve(t, ['source.x', 'keyword.x']);
  assert.equal(r.fg, null);
  assert.equal(r.fs, null);
});

test('between two matching parent-scoped rules, the longer parent scope name wins', () => {
  const t = theme(['comment thing.y', { foreground: A }], ['string thing.y', { foreground: B }]);
  assert.equal(resolve(t, ['source.x', 'string.q', 'comment.b', 'thing.y']).fg, A);
});

test('a scope string with commas defines one selector per part', () => {
  const t = theme(['string, constant.other.symbol ,\n keyword', { foreground: A }]);
  for (const s of ['string.q', 'constant.other.symbol.rb', 'keyword.x']) {
    assert.equal(resolve(t, ['source.x', s]).fg, A, s);
  }
});

test('matchRules reports where the winning rule was defined', () => {
  const t = theme(['keyword', { foreground: A }], ['keyword.control', { foreground: B }]);
  assert.equal(matchRules(t, 'keyword.control.rust')[0].def, 'keyword.control');
  assert.equal(matchRules(t, 'keyword.other.rust')[0].def, 'keyword');
});

test('parent scopes must appear in order, outermost first', () => {
  // parents are stored innermost-first: "a b x" -> ['b', 'a']
  assert.equal(parentsOk(['a.1', 'b.1'], ['b', 'a']), true);
  assert.equal(parentsOk(['b.1', 'a.1'], ['b', 'a']), false);
  assert.equal(parentsOk(['a.1', 'zzz', 'b.1', 'zzz'], ['b', 'a']), true);
  assert.equal(parentsOk(['ab.1'], ['a']), false);
});
