// Learns a context rule from one scope stack that still differs from Eighties.
//
// The usual cause: Vira colors a scope (say `punctuation`) that Eighties leaves uncolored, so the
// overlay had to pin it to a fixed color. Inside a container Eighties does color (a function call,
// a class body), the token should have inherited the container's color instead. The fix is a rule
// "container token" carrying that color. If another context rule would still outrank it, the rule
// is made more specific, step by step, until a simulation says it wins for this stack.
//
// Rules are ranked by how long their container names are, not by which container is nearest, so
// a learned rule can turn out too broad: it also fires for a stack where a nearer container
// should have won, and no new rule can outrank it. Such a rule is retired, and the stacks it
// was learned for get a narrower one on the next pass.
import { normalizeColor } from './assemble.mjs';
import { buildTrie, parseRules, resolve, selectorOf } from './trie.mjs';

const norm = (color) => (color === null ? null : (normalizeColor(color) ?? null));
const sameStyle = (a, b) => norm(a.fg) === norm(b.fg) && (a.fs || '') === (b.fs || '');

/** Innermost index below `end` whose rule sets `prop`, or -1. */
function innermost(steps, prop, end = steps.length) {
  for (let i = end - 1; i >= 0; i--) {
    if (steps[i] && steps[i][prop] !== null) return i;
  }
  return -1;
}

/**
 * @param {{ stack: string[], eightiesRules: object[], combinedRules: object[], taken?: Set<string> }} input
 *   stack: scope stack, outermost first. combinedRules: the Vira theme's rules followed by the overlay's.
 *   taken: selectors that are already defined and must not be reused.
 * @returns {{ selector: string, foreground: string, fontStyle?: string } | null}
 */
export function deriveContext({ stack, eightiesRules, combinedRules, taken = new Set() }) {
  const found = diagnose({ stack, eightiesRules, combinedRules });
  if (!found) return null;
  const { eTrie, want, got, at, wrongFs } = found;

  // What Eighties shows once it has processed that scope: this is what the new rule must say.
  const there = resolve(eTrie, stack.slice(0, at + 1));
  if (there.fg === null) return null; // Eighties has no color to inherit here; nothing we can pin
  const style = { foreground: norm(there.fg) };
  if (there.fs) style.fontStyle = there.fs;
  else if (wrongFs) style.fontStyle = '';

  // The containers the style comes from: named generically (as the Eighties selector) and in full.
  let generic;
  let full;
  const ownRule = there.steps[at];
  if (ownRule && ownRule.fg !== null) {
    // Eighties has a rule right here that something else outranks: reuse that rule's parents.
    generic = [...(ownRule.parents ?? [])].reverse();
    full = generic;
  } else {
    const from = new Set([innermost(there.steps, 'fg', at)]);
    if (there.fs) from.add(innermost(there.steps, 'fs', at));
    const indices = [...from].filter((i) => i >= 0).sort((a, b) => a - b);
    generic = indices.map((i) => selectorOf(there.steps[i].def, there.steps[i].parents));
    full = indices.map((i) => stack[i]);
  }
  const scopeGeneric = got.steps[at].def;
  const scopeFull = stack[at];

  const candidates = [
    [...generic, scopeGeneric],
    [...full, scopeGeneric],
    [...generic, scopeFull],
    [...full, scopeFull],
    [...stack.slice(0, at), scopeFull], // every enclosing scope: as specific as a rule can be
  ].map((parts) => parts.join(' '));

  for (const selector of new Set(candidates)) {
    if (taken.has(selector)) continue;
    const trial = buildTrie(parseRules([...combinedRules, { scope: selector, settings: style }]));
    if (sameStyle(want, resolve(trial, stack))) return { selector, ...style };
  }
  return null;
}

/** Where a stack goes wrong: the innermost scope whose rule sets a property that ends up wrong. */
function diagnose({ stack, eightiesRules, combinedRules }) {
  const eTrie = buildTrie(parseRules(eightiesRules));
  const want = resolve(eTrie, stack);
  const got = resolve(buildTrie(parseRules(combinedRules)), stack);
  if (sameStyle(want, got)) return null;
  const wrongFg = norm(want.fg) !== norm(got.fg);
  const wrongFs = (want.fs || '') !== (got.fs || '');
  const at = Math.max(wrongFg ? innermost(got.steps, 'fg') : -1, wrongFs ? innermost(got.steps, 'fs') : -1);
  return at < 0 ? null : { eTrie, want, got, at, wrongFs };
}

/**
 * The selector of the rule that gives a stack its wrong style, or null if the stack is fine.
 * @param {{ stack: string[], eightiesRules: object[], combinedRules: object[] }} input
 */
export function blockerOf({ stack, eightiesRules, combinedRules }) {
  const found = diagnose({ stack, eightiesRules, combinedRules });
  if (!found) return null;
  const rule = found.got.steps[found.at];
  return selectorOf(rule.def, rule.parents);
}

const asRule = (c) => ({
  scope: [c.selector],
  settings: { foreground: c.foreground, ...(c.fontStyle !== undefined && { fontStyle: c.fontStyle }) },
});

/**
 * One learning pass over the scope stacks that still differ from Eighties.
 * @param {{ stacks: string[][], eightiesRules: object[], themeRules: object[], overlayRules: object[],
 *   contexts: { selector: string, foreground: string, fontStyle?: string }[], retired: string[] }} input
 *   themeRules: one Vira theme's rules. overlayRules: the generated overlay, which already contains
 *   `contexts`. retired: selectors that proved too broad before and must not come back.
 *   allowRetire: false only adds rules; a stack blocked by an earlier rule is then left as it is.
 * @returns the new contexts and retired lists, and how many rules were added and retired
 */
export function learn({ stacks, eightiesRules, themeRules, overlayRules, contexts, retired, allowRetire = true }) {
  const kept = new Map(contexts.map((c) => [c.selector, c]));
  const gone = new Set(retired);
  let overlay = overlayRules.map((r) => ({ scope: [r.scope].flat(), settings: r.settings }));
  const taken = new Set([...overlay.flatMap((r) => r.scope), ...gone]);
  let learned = 0;
  let retiredNow = 0;

  for (const stack of stacks) {
    for (;;) {
      const input = { stack, eightiesRules, combinedRules: [...themeRules, ...overlay], taken };
      const context = deriveContext(input);
      if (context) {
        kept.set(context.selector, context);
        taken.add(context.selector);
        overlay.push(asRule(context));
        learned++;
        break;
      }
      if (!allowRetire) break;
      const blocker = blockerOf(input);
      // Fine already, or blocked by a rule that is not a learned one and so not ours to drop.
      if (blocker === null || !kept.has(blocker)) break;
      kept.delete(blocker);
      gone.add(blocker); // stays in `taken`, so it cannot be learned again
      overlay = overlay.map((r) => ({ ...r, scope: r.scope.filter((s) => s !== blocker) })).filter((r) => r.scope.length);
      retiredNow++;
    }
  }
  return { contexts: [...kept.values()], retired: [...gone], learned, retiredNow };
}
