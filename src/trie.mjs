// A port of the theme-matching half of vscode-textmate (src/theme.ts): how a list of
// TextMate rules is turned into a trie and how a scope stack is resolved against it.
// The generator uses it to ask "what would this theme do for this selector?".
// The verifier does NOT use it; it runs the real engine, so this port is checked end to end.

/**
 * @typedef {{ scope: string, parents: string[] | null, index: number, fs: string | null, fg: string | null }} Parsed
 * `parents` is innermost-first, as in vscode-textmate ("a b x" -> scope "x", parents ["b", "a"]).
 */

/** @returns {Parsed[]} */
export function parseRules(rules) {
  const out = [];
  rules.forEach((rule, index) => {
    const settings = rule?.settings;
    if (!settings) return;
    let scopes;
    if (typeof rule.scope === 'string') scopes = rule.scope.replace(/^,+/, '').replace(/,+$/, '').split(',');
    else if (Array.isArray(rule.scope)) scopes = rule.scope;
    else scopes = [''];
    const fs = typeof settings.fontStyle === 'string' ? settings.fontStyle.trim().split(/\s+/).filter(Boolean).join(' ') : null;
    const fg = typeof settings.foreground === 'string' ? settings.foreground : null;
    for (const raw of scopes) {
      const segments = String(raw).trim().split(/\s+/).filter(Boolean);
      const scope = segments.pop() ?? '';
      out.push({ scope, parents: segments.length ? segments.reverse() : null, index, fs, fg });
    }
  });
  return out;
}

const sameParents = (a, b) => (a === null || b === null ? a === b : a.length === b.length && a.every((s, i) => s === b[i]));

function compareParents(a, b) {
  if (a === null && b === null) return 0;
  if (a === null) return -1;
  if (b === null) return 1;
  if (a.length !== b.length) return a.length - b.length;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

class Rule {
  constructor(depth, parents, fs, fg, def) {
    this.depth = depth; // depth of the deepest scope that defined this rule
    this.parents = parents;
    this.fs = fs; // null = not set, '' = explicitly no style
    this.fg = fg; // null = not set
    this.def = def; // full scope name of the deepest definition
  }
  clone() {
    return new Rule(this.depth, this.parents, this.fs, this.fg, this.def);
  }
  accept(depth, fs, fg, def) {
    if (depth >= this.depth) {
      this.depth = depth;
      this.def = def;
    }
    if (fs !== null) this.fs = fs;
    if (fg !== null) this.fg = fg;
  }
}

class Node {
  constructor(main, withParents) {
    this.main = main;
    this.withParents = withParents;
    this.children = new Map();
  }

  insert(depth, rest, full, parents, fs, fg) {
    if (rest === '') {
      if (parents === null) {
        this.main.accept(depth, fs, fg, full);
        return;
      }
      const existing = this.withParents.find((r) => sameParents(r.parents, parents));
      if (existing) {
        existing.accept(depth, fs, fg, full);
        return;
      }
      // A new parent-scoped rule starts from whatever the plain rule here already says.
      this.withParents.push(new Rule(depth, parents, fs ?? this.main.fs, fg ?? this.main.fg, full));
      return;
    }
    const dot = rest.indexOf('.');
    const head = dot === -1 ? rest : rest.slice(0, dot);
    const tail = dot === -1 ? '' : rest.slice(dot + 1);
    let child = this.children.get(head);
    if (!child) {
      // A new child starts as a copy of its parent: this is how a deeper scope inherits.
      child = new Node(this.main.clone(), this.withParents.map((r) => r.clone()));
      this.children.set(head, child);
    }
    child.insert(depth + 1, tail, full, parents, fs, fg);
  }

  match(scope) {
    if (scope !== '') {
      const dot = scope.indexOf('.');
      const head = dot === -1 ? scope : scope.slice(0, dot);
      const child = this.children.get(head);
      if (child) return child.match(dot === -1 ? '' : scope.slice(dot + 1));
    }
    return [...this.withParents, this.main].sort(bySpecificity);
  }
}

function bySpecificity(a, b) {
  if (a.depth !== b.depth) return b.depth - a.depth;
  const ap = a.parents ?? [];
  const bp = b.parents ?? [];
  let i = 0;
  let j = 0;
  for (;;) {
    if (ap[i] === '>') i++;
    if (bp[j] === '>') j++;
    if (i >= ap.length || j >= bp.length) break;
    const diff = bp[j].length - ap[i].length;
    if (diff !== 0) return diff;
    i++;
    j++;
  }
  return bp.length - ap.length;
}

export function buildTrie(parsed) {
  const sorted = [...parsed].sort((a, b) => {
    if (a.scope !== b.scope) return a.scope < b.scope ? -1 : 1;
    return compareParents(a.parents, b.parents) || a.index - b.index;
  });
  const root = new Node(new Rule(0, null, null, null, ''), []);
  for (const r of sorted) {
    if (r.scope === '') continue; // scope-less rules are the theme defaults, handled by the caller
    root.insert(0, r.scope, r.scope, r.parents, r.fs, r.fg);
  }
  return root;
}

/** The rules a theme considers for a scope name, most specific first. */
export function matchRules(root, scopeName) {
  return root.match(scopeName);
}

const scopeMatches = (name, pattern) => name === pattern || (name.startsWith(pattern) && name[pattern.length] === '.');

/**
 * @param {string[]} ancestors scopes enclosing the token, outermost first
 * @param {string[] | null} parents a rule's parent scopes, innermost first
 */
export function parentsOk(ancestors, parents) {
  if (!parents || parents.length === 0) return true;
  let at = ancestors.length - 1;
  for (let i = 0; i < parents.length; i++) {
    let pattern = parents[i];
    let direct = false;
    if (pattern === '>') {
      if (i === parents.length - 1) return false;
      pattern = parents[++i];
      direct = true;
    }
    while (at >= 0) {
      if (scopeMatches(ancestors[at], pattern)) break;
      if (direct) return false;
      at--;
    }
    if (at < 0) return false;
    at--;
  }
  return true;
}

/**
 * Resolve a full scope stack (outermost first) the way the tokenizer does: every scope on the
 * stack contributes the properties its best rule sets; inner scopes override outer ones.
 * `steps[i]` is the rule that fired for `stack[i]` (or null).
 */
export function resolve(root, stack) {
  let fg = null;
  let fs = null;
  const steps = [];
  for (let i = 0; i < stack.length; i++) {
    const ancestors = stack.slice(0, i);
    const rule = root.match(stack[i]).find((r) => parentsOk(ancestors, r.parents)) ?? null;
    steps.push(rule);
    if (!rule) continue;
    if (rule.fg !== null) fg = rule.fg;
    if (rule.fs !== null) fs = rule.fs;
  }
  return { fg, fs, steps };
}

export const selectorOf = (scope, parents) => [...(parents ?? [])].reverse().concat(scope).join(' ');
