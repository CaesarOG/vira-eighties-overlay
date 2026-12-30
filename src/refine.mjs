#!/usr/bin/env node
// Generate, verify, learn context rules from what still differs, repeat.
// What is learned is saved in contexts.json, which `npm run generate` reads from then on.
//
//   node src/refine.mjs [--fresh] [more files or folders to learn from...]
//
// The usual corpus (fixtures/ and corpus.txt) is always included. Extra folders widen what the
// overlay has been checked against; what is learned from them stays in contexts.json.
import { writeFileSync } from 'node:fs';
import { relative } from 'node:path';
import { corpusFiles, defaultCorpus } from './corpus.mjs';
import { learn } from './derive.mjs';
import { generate, loadContexts } from './generate.mjs';
import { CONTEXTS_FILE, ROOT, THEME_SCOPE } from './paths.mjs';
import { TOKEN_SETTING } from './profiles.mjs';
import { DEFAULT_VARIANTS, verify } from './verify.mjs';

const MAX_ROUNDS = 30;
// Retiring a broad rule costs a round or two before the narrower replacements are learned. If no
// new best turns up within this many rounds, it was a bad trade: go back and stop retiring.
const PATIENCE = 3;
const args = process.argv.slice(2);
const fresh = args.includes('--fresh'); // forget what was learned before
const extra = args.filter((a) => !a.startsWith('--'));
const paths = extra.length ? [...defaultCorpus(ROOT), ...extra] : [];
// Every Vira theme has the same selectors and the overlay sets color and font style on all of
// them, so one theme is enough while learning. All four are checked at the end.
const LEARN_ON = [DEFAULT_VARIANTS[0]];
const num = (n) => n.toLocaleString('en-US');
const bySelector = (a, b) => (a.selector < b.selector ? -1 : a.selector > b.selector ? 1 : 0);

function save({ contexts, retired }) {
  const body = { rules: [...contexts].sort(bySelector), retired: [...retired].sort() };
  writeFileSync(CONTEXTS_FILE, `${JSON.stringify(body, null, 2)}\n`);
}

let state = fresh ? { contexts: [], retired: [] } : loadContexts();
let best = null;
let sinceBest = 0;
let allowRetire = true;

for (let round = 1; round <= MAX_ROUNDS; round++) {
  const { overlay } = generate({ contexts: state.contexts });
  const out = await verify({ overlay: overlay.settings, variants: LEARN_ON, paths });
  const worst = out.results.reduce((a, b) => (b.mismatched > a.mismatched ? b : a));
  console.log(`round ${round}: ${num(worst.mismatched)} of ${num(worst.chars)} visible characters differ, ${state.contexts.length} context rules`);
  if (!best || worst.mismatched < best.mismatched) {
    best = { mismatched: worst.mismatched, state };
    sinceBest = 0;
  } else {
    sinceBest++;
  }
  if (worst.mismatched === 0 || round === MAX_ROUNDS) break;
  if (allowRetire && sinceBest >= PATIENCE) {
    console.log(`         retiring rules stopped paying off: back to the best state (${num(best.mismatched)}), adding rules only from here`);
    allowRetire = false;
    sinceBest = 0;
    state = best.state;
    save(state);
    continue;
  }

  const next = learn({
    stacks: worst.groups.map((g) => g.stack),
    eightiesRules: out.eighties.rules,
    themeRules: out.vira.themes.find((t) => t.label === worst.label).rules,
    overlayRules: overlay.settings[TOKEN_SETTING][THEME_SCOPE].textMateRules,
    contexts: state.contexts,
    retired: state.retired,
    allowRetire,
  });
  if (next.learned === 0 && next.retiredNow === 0) {
    console.log('Nothing more can be learned from the remaining differences.');
    break;
  }
  console.log(`         ${next.learned} rules learned, ${next.retiredNow} retired as too broad`);
  state = { contexts: next.contexts, retired: next.retired };
  save(state);
}

// Retiring a rule makes things worse for a round before they get better; end on the best state seen.
save(best.state);
const { overlay } = generate({ contexts: best.state.contexts });
console.log(`Kept the best result: ${num(best.mismatched)} differing characters, ${best.state.contexts.length} context rules -> ${relative(ROOT, CONTEXTS_FILE)}`);

const final = await verify({ overlay: overlay.settings, paths });
for (const r of final.results) console.log(`  ${r.label.padEnd(16)} ${num(r.mismatched)} of ${num(r.chars)} visible characters differ`);
if (extra.length) console.log(`Learned from ${final.files} files, ${corpusFiles(extra).length} of them outside the usual corpus.`);
process.exitCode = final.results.some((r) => r.mismatched > 0) ? 1 : 0;
