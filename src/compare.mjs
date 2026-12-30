// Style the same files with a reference rule list and one or more candidates, and report
// every place where a visible character gets a different color or font style.
import { readFileSync } from 'node:fs';

const visibleChars = (text) => text.replace(/\s/g, '').length;
const sameStyle = (a, b) => a.fg === b.fg && a.fs === b.fs;

/**
 * Walk two segment lists for one line and return the ranges where they disagree.
 * Ranges that only cover whitespace are dropped: a color there cannot be seen.
 */
export function diffSegments(ref, cand, line) {
  const out = [];
  let i = 0;
  let j = 0;
  let at = 0;
  while (i < ref.length && j < cand.length) {
    const end = Math.min(ref[i].end, cand[j].end);
    if (end > at && !sameStyle(ref[i], cand[j])) {
      const expected = { fg: ref[i].fg, fs: ref[i].fs };
      const actual = { fg: cand[j].fg, fs: cand[j].fs };
      const last = out.at(-1);
      if (last && last.end === at && sameStyle(last.expected, expected) && sameStyle(last.actual, actual)) {
        last.end = end;
      } else {
        out.push({ start: at, end, chars: 0, expected, actual });
      }
    }
    at = end;
    if (ref[i].end === end) i++;
    if (cand[j].end === end) j++;
  }
  for (const d of out) d.chars = visibleChars(line.slice(d.start, d.end));
  return out.filter((d) => d.chars > 0);
}

/**
 * @param {{ engine: any, referenceRules: object[], candidates: { label: string, rules: object[] }[], files: string[] }} options
 * @returns per candidate: characters compared, characters that differ, and the differences grouped
 * by scope stack + expected + actual, largest first.
 *
 * The reference is tokenized once and kept; candidates are then tokenized one at a time, so only
 * two tokenizers are ever alive. Each holds its compiled grammars in WASM memory, which runs out
 * after about ten.
 */
export async function compareThemes({ engine, referenceRules, candidates, files }) {
  const ref = engine.createStyler(referenceRules);
  try {
    const skipped = [];
    const docs = [];
    for (const file of files) {
      const grammar = await ref.grammarFor(file);
      let text = null;
      if (grammar) {
        try {
          text = readFileSync(file, 'utf8');
        } catch {
          text = null;
        }
      }
      if (text === null) {
        skipped.push(file);
        continue;
      }
      const lines = text.split(/\r\n|\r|\n/);
      const before = []; // tokenizer state before each line, to get scopes for lines that differ
      const styled = [];
      let state = null;
      for (const line of lines) {
        before.push(state);
        const reference = ref.styleLine(grammar, line, state);
        state = reference.state;
        styled.push(reference.segments);
      }
      docs.push({ file, grammar, lines, before, styled, scoped: new Map() });
    }
    const scopesOf = (doc, n) => {
      if (!doc.scoped.has(n)) doc.scoped.set(n, ref.scopesOf(doc.grammar, doc.lines[n], doc.before[n]));
      return doc.scoped.get(n);
    };

    const results = [];
    for (const candidate of candidates) {
      const styler = engine.createStyler(candidate.rules);
      const groups = new Map();
      let chars = 0;
      let mismatched = 0;
      try {
        for (const doc of docs) {
          const grammar = await styler.grammarFor(doc.file);
          let state = null;
          for (let n = 0; n < doc.lines.length; n++) {
            const line = doc.lines[n];
            const styled = styler.styleLine(grammar, line, state);
            state = styled.state;
            if (doc.styled[n].length) chars += visibleChars(line);
            for (const d of diffSegments(doc.styled[n], styled.segments, line)) {
              mismatched += d.chars;
              for (const token of scopesOf(doc, n)) {
                const start = Math.max(token.start, d.start);
                const end = Math.min(token.end, d.end);
                const count = end > start ? visibleChars(line.slice(start, end)) : 0;
                if (count === 0) continue;
                const key = JSON.stringify([token.scopes, d.expected, d.actual]);
                let group = groups.get(key);
                if (!group) {
                  group = { stack: token.scopes, expected: d.expected, actual: d.actual, chars: 0, sample: { file: doc.file, line: n + 1, text: line.slice(start, end) } };
                  groups.set(key, group);
                }
                group.chars += count;
              }
            }
          }
        }
      } finally {
        styler.dispose();
      }
      results.push({ label: candidate.label, chars, mismatched, groups: [...groups.values()].sort((a, b) => b.chars - a.chars) });
    }

    return { files: docs.length, skipped, results };
  } finally {
    ref.dispose();
  }
}
