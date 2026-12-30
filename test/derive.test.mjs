// Learning a context rule from one mismatching scope stack.
// eightiesRules: the look we want. combinedRules: Vira's rules followed by the current overlay.
import test from 'node:test';
import assert from 'node:assert/strict';
import { blockerOf, deriveContext, learn } from '../src/derive.mjs';
import { buildTrie, parseRules, resolve } from '../src/trie.mjs';

const BASE = '#CDD3DE', GREEN = '#C3E88D', BLUE = '#89DDFF', WHITE = '#FFFFFF', YELLOW = '#FFCB6B', X = '#111111';
const rule = (scope, foreground, fontStyle) => ({ scope, settings: { ...(foreground && { foreground }), ...(fontStyle !== undefined && { fontStyle }) } });
const asRule = (c) => rule(c.selector, c.foreground, c.fontStyle);
const colorOf = (rules, stack) => resolve(buildTrie(parseRules(rules)), stack);

test('a token that should inherit its container\'s color gets a "container token" rule', () => {
  const eighties = [rule('source', BASE), rule('meta.call', BLUE)];
  const combined = [rule('punctuation', X), rule('source', BASE), rule('meta.call', BLUE), rule('punctuation', BASE)];
  const stack = ['source.x', 'meta.call.x', 'punctuation.dot.x'];
  const context = deriveContext({ stack, eightiesRules: eighties, combinedRules: combined });
  assert.deepEqual(context, { selector: 'meta.call punctuation', foreground: BLUE });
  assert.equal(colorOf([...combined, asRule(context)], stack).fg, BLUE);
});

test('a parent-scoped Eighties rule is named in full as the container', () => {
  const eighties = [rule('source', BASE), rule('source.py meta.args', BLUE)];
  const combined = [rule('punctuation', X), ...eighties, rule('punctuation', BASE)];
  const stack = ['source.py', 'meta.args.py', 'punctuation.comma.py'];
  assert.deepEqual(deriveContext({ stack, eightiesRules: eighties, combinedRules: combined }), {
    selector: 'source.py meta.args punctuation',
    foreground: BLUE,
  });
});

test('when a competing context rule would still win, the new rule is made specific enough to beat it', () => {
  const eighties = [rule('source', BASE), rule('string', GREEN), rule('meta.class', WHITE)];
  const combined = [
    rule('punctuation', X),
    ...eighties,
    rule('punctuation', BASE),
    rule('meta.class punctuation', WHITE), // the longer container name outranks "string"
    rule('string punctuation', GREEN),
  ];
  const stack = ['source.x', 'meta.class.x', 'string.q.x', 'punctuation.dot.x'];
  assert.equal(colorOf(combined, stack).fg, WHITE, 'precondition: the nearest container does not win today');
  const context = deriveContext({ stack, eightiesRules: eighties, combinedRules: combined });
  assert.equal(colorOf([...combined, asRule(context)], stack).fg, GREEN);
  assert.notEqual(context.selector, 'string punctuation');
});

test('a selector that is already in use is skipped in favour of a more specific one', () => {
  const eighties = [rule('source', BASE), rule('meta.call', BLUE)];
  const combined = [rule('punctuation', X), ...eighties, rule('punctuation', BASE)];
  const stack = ['source.x', 'meta.call.x', 'punctuation.dot.x'];
  const context = deriveContext({ stack, eightiesRules: eighties, combinedRules: combined, taken: new Set(['meta.call punctuation']) });
  assert.notEqual(context.selector, 'meta.call punctuation');
  assert.equal(colorOf([...combined, asRule(context)], stack).fg, BLUE);
});

test('an inherited font style is carried by the learned rule', () => {
  const eighties = [rule('text', BASE), rule('markup.bold', YELLOW, 'bold')];
  const combined = [rule('markup.inline.raw', X, 'italic'), ...eighties, rule('markup.inline.raw', BASE, '')];
  const stack = ['text.md', 'markup.bold.md', 'markup.inline.raw.md'];
  assert.deepEqual(deriveContext({ stack, eightiesRules: eighties, combinedRules: combined }), {
    selector: 'markup.bold markup.inline.raw',
    foreground: YELLOW,
    fontStyle: 'bold',
  });
});

test('a stack that already resolves like Eighties needs no rule', () => {
  const eighties = [rule('source', BASE), rule('keyword', BLUE)];
  assert.equal(deriveContext({ stack: ['source.x', 'keyword.x'], eightiesRules: eighties, combinedRules: eighties }), null);
});

test('no rule is invented when Eighties itself has no color to inherit', () => {
  const eighties = [rule('keyword', BLUE)];
  const combined = [rule('punctuation', X), ...eighties];
  assert.equal(deriveContext({ stack: ['other.x', 'punctuation.dot.x'], eightiesRules: eighties, combinedRules: combined }), null);
});

// A call nested in another call's arguments, next to a subscript in the same arguments: both
// tokens have the same scope, and Eighties colors each from its nearest colored container.
const INDIGO = '#7986CB';
const nesting = {
  eighties: [rule('source', BASE), rule('meta.call', BLUE), rule('source.py meta.call.arguments', INDIGO)],
  theme: [rule('punctuation', X)],
  pins: [rule('source', BASE), rule('meta.call', BLUE), rule('source.py meta.call.arguments', INDIGO), rule('punctuation', BASE)],
  subscriptInArguments: ['source.py', 'meta.call.py', 'meta.call.arguments.py', 'meta.item.py', 'punctuation.open.py'],
  callInArguments: ['source.py', 'meta.call.py', 'meta.call.arguments.py', 'meta.call.py', 'punctuation.open.py'],
  plainCall: ['source.py', 'meta.call.py', 'punctuation.open.py'],
};

test('when no new rule can win, the rule standing in the way is named', () => {
  const tooBroad = rule('source.py meta.call.arguments.py punctuation.open.py', INDIGO);
  const combined = [...nesting.theme, ...nesting.pins, rule('meta.call punctuation.open.py', BLUE), tooBroad];
  const input = { stack: nesting.callInArguments, eightiesRules: nesting.eighties, combinedRules: combined };
  assert.equal(deriveContext(input), null);
  assert.equal(blockerOf(input), 'source.py meta.call.arguments.py punctuation.open.py');
});

test('nothing stands in the way of a stack that already matches', () => {
  const combined = [...nesting.theme, ...nesting.pins, rule('meta.call punctuation', BLUE)];
  assert.equal(blockerOf({ stack: nesting.plainCall, eightiesRules: nesting.eighties, combinedRules: combined }), null);
});

test('a learned rule that proves too broad is retired and replaced, until every stack matches', () => {
  const stacks = [nesting.subscriptInArguments, nesting.callInArguments, nesting.plainCall];
  const same = (a, b) => a.fg === b.fg && (a.fs || '') === (b.fs || '');
  let contexts = [];
  let retired = [];
  let wrong = stacks;
  for (let round = 0; round < 12 && wrong.length; round++) {
    const overlayRules = [...nesting.pins, ...contexts.map(asRule)];
    wrong = stacks.filter((stack) => !same(colorOf(nesting.eighties, stack), colorOf([...nesting.theme, ...overlayRules], stack)));
    if (!wrong.length) break;
    ({ contexts, retired } = learn({ stacks: wrong, eightiesRules: nesting.eighties, themeRules: nesting.theme, overlayRules, contexts, retired }));
  }
  assert.deepEqual(wrong, [], 'every stack should end up colored like Eighties');
  assert.ok(retired.length > 0, 'the conflict can only be solved by giving up a broad rule');
  assert.deepEqual(contexts.filter((c) => retired.includes(c.selector)), [], 'a retired selector is never learned again');
});

test('learning reports how many rules it added and retired', () => {
  const overlayRules = nesting.pins;
  const out = learn({ stacks: [nesting.plainCall], eightiesRules: nesting.eighties, themeRules: nesting.theme, overlayRules, contexts: [], retired: [] });
  assert.equal(out.learned, 1);
  assert.equal(out.retiredNow, 0);
  assert.deepEqual(out.contexts, [{ selector: 'meta.call punctuation', foreground: BLUE }]);
});

test('with retiring switched off, a blocked stack is left as it is and no rule is dropped', () => {
  const call = { selector: 'meta.call punctuation.open.py', foreground: BLUE };
  const tooBroad = { selector: 'source.py meta.call.arguments.py punctuation.open.py', foreground: INDIGO };
  const out = learn({
    stacks: [nesting.callInArguments],
    eightiesRules: nesting.eighties,
    themeRules: nesting.theme,
    overlayRules: [...nesting.pins, asRule(call), asRule(tooBroad)],
    contexts: [call, tooBroad],
    retired: [],
    allowRetire: false,
  });
  assert.deepEqual(out.contexts, [call, tooBroad]);
  assert.deepEqual(out.retired, []);
  assert.equal(out.retiredNow, 0);
  assert.equal(out.learned, 0);
});
