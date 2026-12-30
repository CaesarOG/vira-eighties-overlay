// The generator: which selectors get pinned, and to what.
// "E" is the theme whose look we want (Eighties), "V" the theme being overridden (Vira).
import test from 'node:test';
import assert from 'node:assert/strict';
import { pinSelectors, groupRules } from '../src/overlay.mjs';
import { buildTrie, parseRules, resolve } from '../src/trie.mjs';

const BASE = '#CDD3DE', PURPLE = '#C792EA', GREY = '#444444', GREEN = '#C3E88D', BLUE = '#89DDFF', TEAL = '#80CBC4';
const X = '#111111', Y = '#222222';
const rule = (scope, foreground, fontStyle) => ({ scope, settings: { ...(foreground && { foreground }), ...(fontStyle !== undefined && { fontStyle }) } });
const pins = (e, ...viraThemes) => pinSelectors({ eightiesRules: e, viraThemes: viraThemes.map((rules, i) => ({ label: `V${i}`, rules })) }).pins;

const E = [rule('text, source', BASE), rule('keyword', PURPLE), rule('comment', GREY), rule('string', GREEN)];

test('an Eighties rule is carried over with its color, and no font style when Vira sets none', () => {
  assert.deepEqual(pins(E, []).get('keyword'), { foreground: PURPLE });
});

test('a Vira italic on the same selector is cancelled with an explicit empty font style', () => {
  assert.deepEqual(pins(E, [rule('comment', X, 'italic')]).get('comment'), { foreground: GREY, fontStyle: '' });
});

test('a Vira rule on a deeper scope is neutralised with the color Eighties gives that scope', () => {
  assert.deepEqual(pins(E, [rule('keyword.control', X, 'italic')]).get('keyword.control'), { foreground: PURPLE, fontStyle: '' });
});

test('a deeper Vira rule that only sets a font style is cancelled without touching the color', () => {
  assert.deepEqual(pins(E, [rule('keyword.control', undefined, 'italic')]).get('keyword.control'), { fontStyle: '' });
});

test('a scope Vira colors but Eighties leaves alone is pinned to the Eighties base text color', () => {
  assert.deepEqual(pins(E, [rule('punctuation', X)]).get('punctuation'), { foreground: BASE });
});

test('such a scope also gets string and comment context rules, so it still inherits inside them', () => {
  const p = pins(E, [rule('punctuation', X)]);
  assert.deepEqual(p.get('string punctuation'), { foreground: GREEN });
  assert.deepEqual(p.get('comment punctuation'), { foreground: GREY });
});

test('a scope neither theme colors differently is left alone', () => {
  const p = pins(E, [rule('keyword', X)]);
  assert.equal(p.has('punctuation'), false);
  assert.equal(p.has('string keyword'), false, 'context rules are only for scopes Eighties leaves uncolored');
});

test('an Eighties parent-scoped rule is re-emitted at a deeper scope that Vira styles', () => {
  const e = [...E, rule('variable.parameter', BLUE), rule('meta.call variable.parameter', TEAL)];
  const p = pins(e, [rule('variable.parameter.special', X)]);
  assert.deepEqual(p.get('variable.parameter.special'), { foreground: BLUE });
  assert.deepEqual(p.get('meta.call variable.parameter.special'), { foreground: TEAL });
});

test('a Vira parent-scoped rule is pinned to what Eighties shows in that context', () => {
  const p = pins(E, [rule('string keyword.other', X)]);
  assert.deepEqual(p.get('string keyword.other'), { foreground: PURPLE });
});

test('selectors from every Vira theme are covered, not only the first', () => {
  const p = pins(E, [rule('keyword.control', X)], [rule('keyword.other', Y, 'bold')]);
  assert.deepEqual(p.get('keyword.control'), { foreground: PURPLE });
  assert.deepEqual(p.get('keyword.other'), { foreground: PURPLE, fontStyle: '' });
});

test('Eighties entries VS Code ignores are dropped: the literal "none" scope and background-only rules', () => {
  const e = [...E, rule('none', X), { scope: 'meta.separator.x', settings: { background: '#1e3445' } }];
  const p = pins(e, []);
  assert.equal(p.has('none'), false);
  assert.equal(p.has('meta.separator.x'), false);
});

test('colors are written the way VS Code normalises them', () => {
  assert.deepEqual(pins([rule('keyword', '#c792eaff')], []).get('keyword'), { foreground: '#C792EA' });
});

test('extra context rules are added, but never replace a pinned selector', () => {
  const out = pinSelectors({
    eightiesRules: E,
    viraThemes: [{ label: 'V', rules: [rule('punctuation', X)] }],
    contexts: [
      { selector: 'meta.call punctuation', foreground: BLUE },
      { selector: 'punctuation', foreground: X },
    ],
  });
  assert.deepEqual(out.pins.get('meta.call punctuation'), { foreground: BLUE });
  assert.deepEqual(out.pins.get('punctuation'), { foreground: BASE });
  assert.deepEqual(out.ignoredContexts, ['punctuation']);
});

test('Vira plus the pins resolves exactly like Eighties on stacks where no approximation is involved', () => {
  const e = [...E, rule('variable.parameter', BLUE), rule('meta.call variable.parameter', TEAL), rule('entity.name.function', BLUE)];
  const v = [
    rule('comment', X, 'italic'),
    rule('keyword.control', Y, 'italic'),
    rule('variable.parameter.special', X),
    rule('punctuation', Y),
    rule('entity.name', X),
    rule('string', Y),
  ];
  const overlay = groupRules(pins(e, v));
  const eighties = buildTrie(parseRules(e));
  const combined = buildTrie(parseRules([...v, ...overlay]));
  const stacks = [
    ['source.x', 'keyword.control.flow.x'],
    ['source.x', 'keyword.other.x'],
    ['source.x', 'comment.line.x'],
    ['source.x', 'comment.line.x', 'punctuation.definition.comment.x'],
    ['source.x', 'string.quoted.x', 'punctuation.definition.string.x'],
    ['source.x', 'punctuation.semi.x'],
    ['source.x', 'meta.call.x', 'variable.parameter.special.x'],
    ['source.x', 'variable.parameter.special.x'],
    ['source.x', 'meta.fn.x', 'entity.name.function.x'],
    ['source.x', 'entity.name.type.x'],
    ['source.x', 'string.quoted.x'],
  ];
  for (const stack of stacks) {
    const want = resolve(eighties, stack);
    const got = resolve(combined, stack);
    assert.equal(got.fg, want.fg, `color of ${stack.join(' ')}`);
    assert.equal(got.fs || '', want.fs || '', `font style of ${stack.join(' ')}`);
  }
});

test('groupRules merges selectors with identical settings into one rule, in a stable order', () => {
  const rules = groupRules(new Map([
    ['keyword', { foreground: PURPLE }],
    ['comment', { foreground: GREY, fontStyle: '' }],
    ['storage', { foreground: PURPLE }],
  ]));
  assert.deepEqual(rules, [
    { scope: ['comment'], settings: { foreground: GREY, fontStyle: '' } },
    { scope: ['keyword', 'storage'], settings: { foreground: PURPLE } },
  ]);
});
